import type { PromoCode, Sale, Student, PromoStats, SaleStatus, TopSellerInfo } from '../types';
import { INITIAL_STUDENTS, PROMO_CODES, TARGET_PER_PROMO } from '../data/students';
import { supabase } from '../lib/supabase';

const AUTH_SALES_SESSION_KEY = 'ceiis_rifas_auth_sales_v1';
const LEGACY_STUDENTS_KEY = 'ceiis_rifas_students_v3';
const LEGACY_SALES_KEY = 'ceiis_rifas_sales_v2';

// Caché en memoria únicamente para búsquedas puntuales de esta pestaña
const lookedUpStudentsCache = new Map<string, Student>();

// ---------------------------------------------------------------------------
// Helpers de mapeo entre PostgreSQL (snake_case) y TypeScript (camelCase)
// ---------------------------------------------------------------------------
function mapDbToSale(row: any): Sale {
  const count = Number(row.tickets_count) || (row.ticket_numbers?.length || 1);
  return {
    id: row.id || '',
    ticketNumbers: row.ticket_numbers || [],
    buyerName: row.buyer_name || '',
    buyerPhone: row.buyer_phone || '',
    sellerStudentCode: row.seller_student_code || '',
    sellerName: row.seller_name || '',
    promoCode: row.promo_code as PromoCode,
    ticketsCount: count,
    unitPrice: Number(row.total_amount) / count,
    totalAmount: Number(row.total_amount),
    voucherImage: row.voucher_url || '',
    notes: row.notes || undefined,
    status: (row.status || 'pending') as SaleStatus,
    createdAt: row.created_at,
  };
}

export function cleanupLegacyStorage(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LEGACY_STUDENTS_KEY);
  localStorage.removeItem(LEGACY_SALES_KEY);
}

// ---------------------------------------------------------------------------
// Subida de imagen de Voucher al bucket de Supabase Storage
// ---------------------------------------------------------------------------
function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  if (parts.length < 2) {
    throw new Error('Formato de imagen inválido');
  }
  const mimeMatch = parts[0].match(/data:(image\/(?:png|jpeg|jpg|webp));/i);
  if (!mimeMatch) {
    throw new Error('Solo se permiten imágenes PNG, JPG o WEBP.');
  }
  const mime = mimeMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeMatch[1].toLowerCase();
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function uploadVoucherImage(base64Data: string, _fileName?: string): Promise<string> {
  if (base64Data.startsWith('https://')) {
    return base64Data;
  }

  const blob = dataUrlToBlob(base64Data);
  if (blob.size < 100) {
    throw new Error('El archivo de voucher está vacío o corrupto');
  }

  const rawExt = blob.type.split('/')[1]?.toLowerCase() || 'jpg';
  const ext = ['png', 'jpeg', 'jpg', 'webp'].includes(rawExt) ? rawExt : 'jpg';
  const randSuffix = Math.random().toString(36).substring(2, 7).replace(/[^a-z0-9]/g, '').padEnd(5, '0');
  const filePath = `voucher_${Date.now()}_${randSuffix}.${ext}`;

  try {
    const { error: uploadError } = await supabase.storage
      .from('vouchers')
      .upload(filePath, blob, { contentType: blob.type, upsert: false });

    if (uploadError) {
      console.warn('Error subiendo a Supabase Storage, usando dataURL validado:', uploadError);
      return base64Data;
    }

    const { data: publicData } = supabase.storage.from('vouchers').getPublicUrl(filePath);
    return publicData.publicUrl;
  } catch (err) {
    console.error('Error procesando imagen para Supabase:', err);
    return base64Data;
  }
}

// ---------------------------------------------------------------------------
// Estudiantes (exclusivamente vía RPCs seguras, sin exposición masiva)
// ---------------------------------------------------------------------------
export async function findStudentByCodeAsync(studentCode: string): Promise<Student | undefined> {
  cleanupLegacyStorage();
  const code = studentCode.trim().toUpperCase();
  if (!code || code.length < 8) return undefined;

  const cached = lookedUpStudentsCache.get(code);
  if (cached) return cached;

  try {
    const { data, error } = await supabase.rpc('find_student_public', {
      p_code: code,
    });

    if (!error && data && data.length > 0) {
      const row = data[0];
      const student: Student = {
        studentCode: row.student_code,
        fullName: row.full_name,
        promoCode: row.promo_code as PromoCode,
        role: row.role ? (row.role.toLowerCase() as any) : 'ninguno',
      };
      lookedUpStudentsCache.set(code, student);
      return student;
    }
    if (!error) {
      return undefined;
    }
  } catch (err) {
    console.warn('Error consultando find_student_public:', err);
  }

  // Fallback solo si no hubo conexión al servidor
  return INITIAL_STUDENTS.find((s) => s.studentCode.toUpperCase() === code);
}

export async function fetchStudentsByPromoFromSupabase(
  promoCode: PromoCode,
  sessionToken: string
): Promise<{ students: Student[]; unauthorized: boolean }> {
  if (!sessionToken) {
    return { students: [], unauthorized: true };
  }

  try {
    const { data, error } = await supabase.rpc('get_promo_students', {
      p_session_token: sessionToken,
      p_promo_code: promoCode,
    });

    if (error) {
      if (error.message?.includes('UNAUTHORIZED')) {
        return { students: [], unauthorized: true };
      }
      console.warn('Error cargando estudiantes del código:', error);
      return { students: [], unauthorized: false };
    }

    const list: Student[] = (data || []).map((d: any) => ({
      studentCode: d.student_code,
      fullName: d.full_name,
      promoCode: d.promo_code as PromoCode,
      role: d.role ? (d.role.toLowerCase() as any) : 'ninguno',
    }));
    return { students: list, unauthorized: false };
  } catch (err) {
    console.warn('Error de red cargando padrón del código:', err);
    return { students: [], unauthorized: false };
  }
}

export async function fetchAdminStudentsAsync(
  sessionToken: string
): Promise<{ students: Student[]; unauthorized: boolean }> {
  if (!sessionToken) {
    return { students: [], unauthorized: true };
  }

  try {
    const pageSize = 1000;
    let from = 0;
    const allRows: any[] = [];

    while (true) {
      const { data, error } = await supabase
        .rpc('get_admin_students', {
          p_session_token: sessionToken,
        })
        .range(from, from + pageSize - 1);

      if (error) {
        if (error.message?.includes('UNAUTHORIZED')) {
          return { students: [], unauthorized: true };
        }
        console.warn('Error cargando padrón completo para admin:', error);
        return { students: [], unauthorized: false };
      }

      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const list: Student[] = allRows.map((d: any) => ({
      studentCode: d.student_code,
      fullName: d.full_name,
      promoCode: d.promo_code as PromoCode,
      role: d.role ? (d.role.toLowerCase() as any) : 'ninguno',
    }));
    return { students: list, unauthorized: false };
  } catch (err) {
    console.warn('Error de red cargando padrón completo:', err);
    return { students: [], unauthorized: false };
  }
}

// ---------------------------------------------------------------------------
// Ranking y Progreso Público (calculado en servidor, sin exponer lista de ventas)
// ---------------------------------------------------------------------------
function buildEmptyPromoStats(): PromoStats[] {
  return PROMO_CODES.map((promo) => ({
    promoCode: promo,
    targetTickets: TARGET_PER_PROMO,
    soldTickets: 0,
    totalAmount: 0,
    verifiedTickets: 0,
    pendingTickets: 0,
    sellersCount: 0,
  }));
}

export async function fetchLeaderboardDataAsync(): Promise<{
  promoStats: PromoStats[];
  topSeller: TopSellerInfo | null;
} | null> {
  cleanupLegacyStorage();
  try {
    const { data, error } = await supabase.rpc('get_leaderboard_data');
    if (error || !data) return null;

    const rawStats: any[] = Array.isArray(data.promo_stats) ? data.promo_stats : [];
    const statsMap = new Map<string, any>();
    for (const row of rawStats) {
      statsMap.set(row.promo_code, row);
    }

    const promoStats: PromoStats[] = PROMO_CODES.map((promo) => {
      const row = statsMap.get(promo);
      return {
        promoCode: promo,
        targetTickets: TARGET_PER_PROMO,
        soldTickets: Number(row?.sold_tickets) || 0,
        totalAmount: Number(row?.total_amount) || 0,
        verifiedTickets: Number(row?.verified_tickets) || 0,
        pendingTickets: Number(row?.pending_tickets) || 0,
        sellersCount: Number(row?.sellers_count) || 0,
      };
    }).sort((a, b) => b.soldTickets - a.soldTickets);

    const rawTop = data.top_seller;
    const topSeller: TopSellerInfo | null = rawTop
      ? {
          sellerStudentCode: rawTop.seller_student_code || '',
          sellerName: rawTop.seller_name || '',
          promoCode: rawTop.promo_code || '',
          promoCodes: Array.isArray(rawTop.promo_codes) ? rawTop.promo_codes : undefined,
          totalTickets: Number(rawTop.total_tickets) || 0,
          ticketNumbers: Array.isArray(rawTop.ticket_numbers) ? rawTop.ticket_numbers : [],
        }
      : null;

    return { promoStats, topSeller };
  } catch (err) {
    console.warn('Error obteniendo ranking agregado:', err);
    return null;
  }
}

export async function fetchSellerTicketCountAsync(sellerCode: string): Promise<number> {
  const code = sellerCode.trim().toUpperCase();
  if (code.length < 8) return 0;
  try {
    const { data, error } = await supabase.rpc('get_seller_ticket_count', {
      p_seller_code: code,
    });
    if (!error && typeof data === 'number') {
      return data;
    }
  } catch (err) {
    console.warn('Error obteniendo conteo de vendedor:', err);
  }
  return 0;
}

export async function lookupPublicTicketAsync(
  queryType: 'id' | 'phone' | 'ticket',
  queryValue: string
): Promise<Sale | null> {
  try {
    const { data, error } = await supabase.rpc('lookup_public_ticket', {
      p_query_type: queryType,
      p_query_value: queryValue,
    });

    if (!error && Array.isArray(data) && data.length > 0) {
      return mapDbToSale(data[0]);
    }
  } catch (err) {
    console.warn('Error consultando boleto en servidor:', err);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ventas Autorizadas (Panel CEIIS y Panel Delegados con sessionToken)
// ---------------------------------------------------------------------------
export function getCachedAuthorizedSales(): Sale[] {
  if (typeof window === 'undefined') return [];
  const stored = sessionStorage.getItem(AUTH_SALES_SESSION_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

export function saveCachedAuthorizedSales(sales: Sale[]): void {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(AUTH_SALES_SESSION_KEY, JSON.stringify(sales));
  }
}

export async function fetchAuthorizedSalesAsync(
  sessionToken: string
): Promise<{ sales: Sale[]; unauthorized: boolean }> {
  cleanupLegacyStorage();
  if (!sessionToken) {
    return { sales: [], unauthorized: true };
  }

  try {
    const { data, error } = await supabase.rpc('get_authorized_sales', {
      p_session_token: sessionToken,
    });

    if (error) {
      if (error.message?.includes('UNAUTHORIZED')) {
        return { sales: [], unauthorized: true };
      }
      console.warn('Error cargando ventas autorizadas:', error);
      return { sales: getCachedAuthorizedSales(), unauthorized: false };
    }

    const mapped = (data || []).map(mapDbToSale);
    saveCachedAuthorizedSales(mapped);
    return { sales: mapped, unauthorized: false };
  } catch (err) {
    console.warn('Error de red cargando ventas autorizadas:', err);
    return { sales: getCachedAuthorizedSales(), unauthorized: false };
  }
}

// ---------------------------------------------------------------------------
// Creación y Actualización Atómica de Ventas (vía RPCs validadas)
// ---------------------------------------------------------------------------
export async function createSaleAsync(data: {
  buyerName: string;
  buyerPhone: string;
  sellerStudentCode: string;
  sellerName: string;
  promoCode: PromoCode;
  ticketsCount: number;
  voucherImage: string;
  voucherFileName?: string;
  notes?: string;
}): Promise<Sale> {
  const finalVoucherUrl = await uploadVoucherImage(data.voucherImage, data.voucherFileName);

  const { data: rpcData, error } = await supabase.rpc('create_sale_safe', {
    p_buyer_name: data.buyerName.trim(),
    p_buyer_phone: data.buyerPhone.trim(),
    p_seller_student_code: data.sellerStudentCode.trim().toUpperCase(),
    p_promo_code: data.promoCode,
    p_tickets_count: data.ticketsCount,
    p_voucher_url: finalVoucherUrl,
    p_notes: data.notes?.trim() || null,
  });

  if (error || !rpcData || rpcData.length === 0) {
    const msg = error?.message || '';
    if (msg.includes('VENTAS_CERRADAS')) {
      throw new Error('El registro de ventas se encuentra cerrado temporalmente por el CEIIS.');
    }
    if (msg.includes('VENDEDOR_NO_ENCONTRADO')) {
      throw new Error('Tu código UNI no está registrado como vendedor autorizado.');
    }
    if (msg.includes('PROMO_NO_COINCIDE')) {
      throw new Error('El código de promoción seleccionado no corresponde a tu usuario.');
    }
    if (msg.includes('VOUCHER_INVALIDO')) {
      throw new Error('El comprobante de pago no es una imagen válida (PNG, JPG o WEBP).');
    }
    if (msg.includes('NO_HAY_BOLETOS_DISPONIBLES')) {
      throw new Error('No hay suficientes boletos disponibles en este momento.');
    }
    if (msg.includes('CANTIDAD_INVALIDA')) {
      throw new Error('Solo puedes asignar entre 1 y 30 boletos por registro.');
    }
    if (msg.includes('TELEFONO_INVALIDO')) {
      throw new Error('El celular del comprador debe ser un número real de 9 dígitos que empiece con 9.');
    }
    if (msg.includes('COMPRADOR_INVALIDO')) {
      throw new Error('Ingresa Nombres y Apellidos válidos del comprador (sin símbolos especiales).');
    }
    if (msg.includes('CONTENIDO_INVALIDO')) {
      throw new Error('La nota contiene caracteres no permitidos.');
    }
    if (msg.includes('DEMASIADO_RAPIDO')) {
      throw new Error('Espera unos segundos antes de registrar otra venta con el mismo código.');
    }
    if (msg.includes('LIMITE_PENDIENTES')) {
      throw new Error('Este código alcanzó el límite temporal de ventas pendientes por verificar.');
    }
    throw new Error('No se pudo registrar la venta en el servidor. Inténtalo nuevamente.');
  }

  return mapDbToSale(rpcData[0]);
}

export async function updateSaleStatusAsync(
  saleId: string,
  status: SaleStatus,
  sessionToken: string
): Promise<{ ok: boolean; unauthorized?: boolean; error?: string }> {
  if (!sessionToken) {
    return { ok: false, unauthorized: true };
  }

  try {
    const { data, error } = await supabase.rpc('update_sale_status_safe', {
      p_session_token: sessionToken,
      p_sale_id: saleId,
      p_new_status: status,
    });

    if (error) {
      if (error.message?.includes('UNAUTHORIZED')) {
        return { ok: false, unauthorized: true };
      }
      if (error.message?.includes('BOLETOS_YA_REASIGNADOS')) {
        return {
          ok: false,
          error: 'No se puede reactivar esta venta porque sus números de boleto ya fueron asignados a otro comprador.',
        };
      }
      return { ok: false, error: 'Error actualizando el estado en Supabase.' };
    }

    if (data) {
      const cached = getCachedAuthorizedSales();
      const idx = cached.findIndex((s) => s.id === saleId);
      if (idx !== -1) {
        cached[idx].status = status;
        saveCachedAuthorizedSales(cached);
      }
    }

    return { ok: Boolean(data) };
  } catch (err) {
    console.error('Error actualizando status en Supabase:', err);
    return { ok: false, error: 'Error de red al actualizar estado.' };
  }
}

// ---------------------------------------------------------------------------
// Estado Global de Apertura / Cierre de Ventas
// ---------------------------------------------------------------------------
export async function fetchSalesStatusAsync(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('get_sales_status');
    if (!error && typeof data === 'boolean') {
      return data;
    }
  } catch (err) {
    console.warn('Error consultando estado de ventas:', err);
  }
  return true;
}

export async function setSalesStatusAsync(
  open: boolean,
  sessionToken: string
): Promise<{ ok: boolean; salesOpen?: boolean; unauthorized?: boolean; error?: string }> {
  if (!sessionToken) {
    return { ok: false, unauthorized: true };
  }

  try {
    const { data, error } = await supabase.rpc('set_sales_status', {
      p_session_token: sessionToken,
      p_open: open,
    });

    if (error) {
      if (error.message?.includes('UNAUTHORIZED')) {
        return { ok: false, unauthorized: true };
      }
      return { ok: false, error: 'No se pudo actualizar el estado de las ventas.' };
    }

    return { ok: true, salesOpen: Boolean(data) };
  } catch (err) {
    console.error('Error cambiando estado de ventas:', err);
    return { ok: false, error: 'Error de red al cambiar estado de ventas.' };
  }
}

export { buildEmptyPromoStats };

// ---------------------------------------------------------------------------
// Búsqueda y Generación de Enlace WhatsApp
// ---------------------------------------------------------------------------
export function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesSaleSearch(sale: Sale, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const hasDigits = /\d/.test(trimmed);
  if (hasDigits) {
    const cleanTerm = trimmed.toUpperCase();
    const cleanDigits = trimmed.replace(/\D/g, '');
    const sellerCode = sale.sellerStudentCode.trim().toUpperCase();
    const buyerDigits = sale.buyerPhone.replace(/\D/g, '');

    const matchSellerCode = sellerCode === cleanTerm;
    const matchBuyerPhone =
      cleanDigits.length >= 9 &&
      (buyerDigits === cleanDigits ||
        (cleanDigits.startsWith('51') && cleanDigits.slice(2) === buyerDigits));

    return matchSellerCode || matchBuyerPhone;
  }

  const normQuery = normalizeText(trimmed);
  return (
    normalizeText(sale.buyerName).includes(normQuery) ||
    normalizeText(sale.sellerName).includes(normQuery)
  );
}

export function generateWhatsAppLink(sale: Sale, originUrl?: string): string {
  const phone = sale.buyerPhone.startsWith('51') ? sale.buyerPhone : `51${sale.buyerPhone}`;
  const ticketsList = sale.ticketNumbers.join(', ');
  const host = originUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const ticketViewUrl = `${host}/consultar?id=${sale.id}`;

  const message = `*¡HOLA ${sale.buyerName.toUpperCase()}!*\n` +
    `Muchas gracias por colaborar con la *GRAN RIFA FIIS 2026* organizada por el *CEIIS*\n\n` +
    `Tus boletos son:\n` +
    `${ticketsList}\n\n` +
    `*Comprador(a):* ${sale.buyerName}\n` +
    `*Vendedor(a):* ${sale.sellerName} (${sale.promoCode === 'CEIIS' ? 'CEIIS' : `Código ${sale.promoCode}`})\n` +
    `Puedes visualizar tu(s) boleto(s) aquí:\n` +
    `${ticketViewUrl}\n\n` +
    `La fecha de sorteo es el 6 de diciembre en live de Instagram de CEIIS y nos comunicaremos con los ganadores por WhatsApp.\n` +
    `¡Mucha suerte en el sorteo!`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
