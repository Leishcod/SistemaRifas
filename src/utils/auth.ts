import type { SessionUser } from '../types';
import { supabase } from '../lib/supabase';

const AUTH_STORAGE_KEY = 'ceiis_rifas_session';

export function getAuthSession(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    // Exigir sessionToken emitido por servidor; invalidar sesiones heredadas sin token
    if (!parsed || !parsed.sessionToken || !parsed.studentCode || !parsed.role) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return parsed as SessionUser;
  } catch {
    return null;
  }
}

export function setAuthSession(user: SessionUser): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  }
}

export function clearAuthSession(): void {
  if (typeof window !== 'undefined') {
    const current = getAuthSession();
    if (current?.sessionToken) {
      supabase.rpc('logout_session', { p_session_token: current.sessionToken }).then(() => {}, () => {});
    }
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem('ceiis_rifas_auth_sales_v1');
  }
}

export async function loginUser(
  identifier: string,
  rawPassword: string
): Promise<{ success: boolean; user?: SessionUser; error?: string }> {
  const cleanId = identifier.trim().toUpperCase();
  const cleanPass = rawPassword.trim();

  if (!cleanId || !cleanPass) {
    return { success: false, error: 'Por favor ingresa tu código UNI y contraseña.' };
  }

  try {
    const { data, error } = await supabase.rpc('verify_student_login', {
      p_student_code: cleanId,
      p_password: cleanPass,
    });

    if (error) {
      console.error('Error en verify_student_login:', error);
      return {
        success: false,
        error: 'No se pudo conectar con el servidor de autenticación. Intenta nuevamente.',
      };
    }

    if (data && data.length > 0) {
      const result = data[0];
      if (result.success && result.session_token) {
        const sessionUser: SessionUser = {
          studentCode: result.student_code,
          fullName: result.full_name,
          promoCode: result.promo_code,
          role: result.role,
          sessionToken: result.session_token,
        };
        setAuthSession(sessionUser);
        return { success: true, user: sessionUser };
      }

      return {
        success: false,
        error: result.error_message || 'Credenciales incorrectas.',
      };
    }

    return { success: false, error: 'Respuesta inválida del servidor.' };
  } catch (err) {
    console.error('Error consultando autenticación:', err);
    return {
      success: false,
      error: 'Error de red al verificar credenciales. Inténtalo nuevamente.',
    };
  }
}
