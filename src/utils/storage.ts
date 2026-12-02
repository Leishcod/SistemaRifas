import type { PromoCode, Sale, Student, PromoStats, SaleStatus } from '../types';
import { INITIAL_STUDENTS, PROMO_CODES, TARGET_PER_PROMO, TICKET_PRICE } from '../data/students';
import { supabase } from '../lib/supabase';

const STUDENTS_STORAGE_KEY = 'ceiis_rifas_students_v3';
const SALES_STORAGE_KEY = 'ceiis_rifas_sales_v2';

// ---------------------------------------------------------------------------
// Helpers para mapear datos entre Supabase (snake_case) y TypeScript (camelCase)
// ---------------------------------------------------------------------------
function mapDbToSale(row: any): Sale {
  return {
    id: row.id,
    ticketNumbers: row.ticket_numbers || [],
    buyerName: row.buyer_name,
    buyerPhone: row.buyer_phone,
    sellerStudentCode: row.seller_student_code,
    sellerName: row.seller_name,
    promoCode: row.promo_code as PromoCode,
    ticketsCount: row.tickets_count,
    unitPrice: Number(row.total_amount) / (row.tickets_count || 1),
    totalAmount: Number(row.total_amount),
    voucherImage: row.voucher_url,
    notes: row.notes || undefined,
    status: (row.status || 'pending') as SaleStatus,
    createdAt: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Subida de imagen de Voucher al bucket de Supabase Storage
// ---------------------------------------------------------------------------
function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  if (parts.length < 2) {
    throw new Error('Formato de imagen inválido');
  }
  const mimeMatch = parts[0].match(/data:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function uploadVoucherImage(base64Data: string, fileName?: string): Promise<string> {
  try {
    // Si ya es una URL pública (ej. de supabase), devolverla directo
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }

    // Convertir Base64 dataURL a Blob de forma directa (evita fallos de fetch(data:) en navegadores móviles)
    const blob = dataUrlToBlob(base64Data);
    if (blob.size < 100) {
      throw new Error('El archivo de voucher está vacío o corrupto');
    }

    const ext = blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
    const filePath = `voucher_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('vouchers')
      .upload(filePath, blob, { contentType: blob.type, upsert: true });

    if (uploadError) {
      console.warn('Error subiendo a Supabase Storage, usando dataURL local:', uploadError);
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
// Estudiantes
// ---------------------------------------------------------------------------
export function getStudents(): Student[] {
  if (typeof window === 'undefined') return INITIAL_STUDENTS;
  const stored = localStorage.getItem(STUDENTS_STORAGE_KEY);
  if (!stored) {
    localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(INITIAL_STUDENTS));
    return INITIAL_STUDENTS;
  }
  try {
    return JSON.parse(stored);
  } catch {
    return INITIAL_STUDENTS;
  }
}

export async function fetchStudentsFromSupabase(): Promise<Student[]> {
  try {
    // PostgREST tiene un límite máximo de 1,000 filas por petición; paginamos hasta traer todos
    const pageSize = 1000;
    let from = 0;
    const allRows: any[] = [];

    while (true) {
      const { data, error } = await supabase
        .from('students')
        .select('student_code, full_name, promo_code, role')
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    if (allRows.length > 0) {
      const list: Student[] = allRows.map((d: any) => ({
        studentCode: d.student_code,
        fullName: d.full_name,
        promoCode: d.promo_code as PromoCode,
        role: d.role ? (d.role.toLowerCase() as any) : 'ninguno',
      }));
      if (typeof window !== 'undefined') {
        localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(list));
      }
      return list;
    }
  } catch (err) {
    console.warn('No se pudo conectar a Supabase students, usando cache:', err);
  }
  return getStudents();
}

export async function fetchStudentsByPromoFromSupabase(promoCode: PromoCode): Promise<Student[]> {
  try {
    const pageSize = 1000;
    let from = 0;
    const allRows: any[] = [];

    while (true) {
      const { data, error } = await supabase
        .from('students')
        .select('student_code, full_name, promo_code, role')
        .eq('promo_code', promoCode)
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    if (allRows.length > 0) {
      return allRows.map((d: any) => ({
        studentCode: d.student_code,
        fullName: d.full_name,
        promoCode: d.promo_code as PromoCode,
        role: d.role ? (d.role.toLowerCase() as any) : 'ninguno',
      }));
    }
  } catch (err) {
    console.warn('Error cargando estudiantes del código desde Supabase:', err);
  }
  return getStudents().filter((s) => s.promoCode === promoCode);
}

export async function findStudentByCodeAsync(studentCode: string): Promise<Student | undefined> {
  const code = studentCode.trim().toUpperCase();
  if (!code) return undefined;

  // 1. Buscar en cache local
  const cached = findStudentByCode(code);
  if (cached) return cached;

  // 2. Si no está en cache (o aún no cargó), consultar directamente a Supabase
  try {
    const { data, error } = await supabase
      .from('students')
      .select('student_code, full_name, promo_code, role')
      .eq('student_code', code)
      .maybeSingle();

    if (!error && data) {
      const student: Student = {
        studentCode: data.student_code,
        fullName: data.full_name,
        promoCode: data.promo_code as PromoCode,
        role: data.role ? (data.role.toLowerCase() as any) : 'ninguno',
      };
      // Guardar en cache local
      const current = getStudents();
      if (!current.some((s) => s.studentCode.toUpperCase() === code)) {
        current.push(student);
        if (typeof window !== 'undefined') {
          localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(current));
        }
      }
      return student;
    }
  } catch (err) {
    console.error('Error buscando estudiante en Supabase:', err);
  }

  return undefined;
}

export function findStudentByCode(studentCode: string): Student | undefined {
  const code = studentCode.trim().toUpperCase();
  const students = getStudents();
  return students.find((s) => s.studentCode.toUpperCase() === code);
}

// ---------------------------------------------------------------------------
// Ventas (Sales)
// ---------------------------------------------------------------------------
export function getSales(): Sale[] {
  if (typeof window === 'undefined') return [];
  const stored = localStorage.getItem(SALES_STORAGE_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

export function saveSales(sales: Sale[]) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify(sales));
  }
}

export async function fetchSalesFromSupabase(): Promise<Sale[]> {
  try {
    // Paginar en bloques de 1,000 para no perder ventas si se superan los 1,000 registros
    const pageSize = 1000;
    let from = 0;
    let hadError = false;
    const allRows: any[] = [];

    while (true) {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);

      if (error) {
        hadError = true;
        break;
      }
      if (!data || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    if (!hadError) {
      const mapped = allRows.map(mapDbToSale);
      saveSales(mapped);
      return mapped;
    }
  } catch (err) {
    console.warn('Supabase offline o error de red, usando memoria local:', err);
  }
  return getSales();
}

export function getNextTicketNumbers(count: number): number[] {
  const sales = getSales();
  // Solo se consideran asignados los números de ventas activas (pendientes o verificadas)
  // Las ventas rechazadas liberan sus números de boletos para que puedan reutilizarse
  const activeSales = sales.filter((s) => s.status !== 'rejected');
  const allAssigned = new Set(activeSales.flatMap((s) => s.ticketNumbers));
  const newNumbers: number[] = [];

  let candidate = 1; // Numeración oficial del 1 al n
  while (newNumbers.length < count) {
    if (!allAssigned.has(candidate)) {
      newNumbers.push(candidate);
      allAssigned.add(candidate);
    }
    candidate++;
  }
  return newNumbers;
}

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
  // Asegurar que tengamos las ventas más recientes para no colisionar con números de boletos
  await fetchSalesFromSupabase();

  const ticketNumbers = getNextTicketNumbers(data.ticketsCount);
  const totalAmount = data.ticketsCount * TICKET_PRICE;
  const saleId = `sale-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

  // Subir la imagen a Supabase Storage
  const finalVoucherUrl = await uploadVoucherImage(data.voucherImage, data.voucherFileName);

  const newSale: Sale = {
    id: saleId,
    ticketNumbers,
    buyerName: data.buyerName.trim().toUpperCase(),
    buyerPhone: data.buyerPhone.trim().replace(/\D/g, ''),
    sellerStudentCode: data.sellerStudentCode.trim().toUpperCase(),
    sellerName: data.sellerName.trim().toUpperCase(),
    promoCode: data.promoCode,
    ticketsCount: data.ticketsCount,
    unitPrice: TICKET_PRICE,
    totalAmount,
    voucherImage: finalVoucherUrl,
    voucherFileName: data.voucherFileName,
    notes: data.notes?.trim() || undefined,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  // Guardar en Supabase PostgreSQL
  try {
    const { error } = await supabase.from('sales').insert({
      id: newSale.id,
      buyer_name: newSale.buyerName,
      buyer_phone: newSale.buyerPhone,
      seller_student_code: newSale.sellerStudentCode,
      seller_name: newSale.sellerName,
      promo_code: newSale.promoCode,
      tickets_count: newSale.ticketsCount,
      ticket_numbers: newSale.ticketNumbers,
      total_amount: newSale.totalAmount,
      voucher_url: finalVoucherUrl,
      notes: newSale.notes || null,
      status: 'pending',
      created_at: newSale.createdAt,
    });

    if (error) {
      console.error('Error insertando en Supabase:', error);
    }
  } catch (err) {
    console.error('Fallo de red en insert de Supabase:', err);
  }

  // Guardar en caché local
  const currentSales = getSales();
  currentSales.unshift(newSale);
  saveSales(currentSales);

  return newSale;
}

export async function updateSaleStatusAsync(saleId: string, status: SaleStatus): Promise<boolean> {
  // Actualizar en Supabase
  try {
    await supabase.from('sales').update({ status }).eq('id', saleId);
  } catch (err) {
    console.error('Error actualizando status en Supabase:', err);
  }

  // Actualizar en caché local
  const sales = getSales();
  const index = sales.findIndex((s) => s.id === saleId);
  if (index !== -1) {
    sales[index].status = status;
    saveSales(sales);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Estadísticas para Ranking / Leaderboard
// ---------------------------------------------------------------------------
export function computePromoStats(sales: Sale[]): PromoStats[] {
  // Solo se computan ventas activas (no rechazadas) para metas, dinero y rifas vendidas
  const activeSales = sales.filter((s) => s.status !== 'rejected');

  return PROMO_CODES.map((promo) => {
    const promoSales = activeSales.filter((s) => s.promoCode === promo);
    const soldTickets = promoSales.reduce((acc, s) => acc + s.ticketsCount, 0);
    const totalAmount = promoSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const verifiedTickets = promoSales
      .filter((s) => s.status === 'verified')
      .reduce((acc, s) => acc + s.ticketsCount, 0);
    const pendingTickets = promoSales
      .filter((s) => s.status === 'pending')
      .reduce((acc, s) => acc + s.ticketsCount, 0);

    const sellersCount = new Set(promoSales.map((s) => s.sellerStudentCode)).size;

    return {
      promoCode: promo,
      targetTickets: TARGET_PER_PROMO,
      soldTickets,
      totalAmount,
      verifiedTickets,
      pendingTickets,
      sellersCount,
    };
  });
}

export function getPromoStats(): PromoStats[] {
  return computePromoStats(getSales());
}

// ---------------------------------------------------------------------------
// Generación de Enlace WhatsApp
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
    // Para código UNI o celular, exigir coincidencia exacta completa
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

  // Para nombres (comprador o vendedor), permitir coincidencia parcial sin tildes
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
