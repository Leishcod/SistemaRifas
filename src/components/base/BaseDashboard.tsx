import React, { useState, useEffect } from 'react';
import type { SessionUser } from '../../types';
import { getAuthSession, clearAuthSession } from '../../utils/auth';
import { LoginForm } from '../shared/LoginForm';

export const BaseDashboard: React.FC = () => {
  const [authUser, setAuthUser] = useState<SessionUser | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    const session = getAuthSession();
    setAuthUser(session);
    setIsCheckingAuth(false);
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    setAuthUser(null);
  };

  if (isCheckingAuth) {
    return (
      <div className="py-20 text-center">
        <div className="w-8 h-8 mx-auto border-2 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs text-slate-400 mt-3">Verificando credenciales...</p>
      </div>
    );
  }

  // Si no ha iniciado sesión, mostrar login oficial
  if (!authUser) {
    return <LoginForm targetPanel="admin" onLoginSuccess={(user) => setAuthUser(user)} />;
  }

  // Si tiene rol delegado pero entró a /base, denegar acceso
  if (authUser.role === 'delegado') {
    return (
      <div className="py-6 sm:py-10 max-w-md mx-auto">
        <div className="glass-panel p-8 rounded-2xl border border-amber-500/30 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <h3 className="font-heading font-black text-2xl text-white">Acceso Restringido</h3>
          <p className="text-[16px] text-slate-300">
            Hola, <strong className="text-white">{authUser.fullName}</strong>. Esta sección está
            reservada exclusivamente para administradores <strong className="text-cyan-400">CEIIS</strong>.
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <a
              href="/delegados"
              className="py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#000c18] font-bold text-xs transition-all shadow-[0_0_15px_rgba(0,240,255,0.3)] text-center"
            >
              Ir a mi Panel de Delegado
            </a>
            <button
              onClick={handleLogout}
              className="py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-all"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Si tiene rol ninguno
  if (authUser.role !== 'ceiis') {
    return (
      <div className="py-6 sm:py-10 max-w-md mx-auto">
        <div className="glass-panel p-8 rounded-2xl border border-rose-500/30 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"
              />
            </svg>
          </div>
          <h3 className="font-heading font-black text-2xl text-white">Acceso Denegado</h3>
          <p className="text-xs text-slate-300">
            Tu cuenta no cuenta con permisos de administración CEIIS.
          </p>
          <div className="pt-2">
            <button
              onClick={handleLogout}
              className="py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-all"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Rol CEIIS autenticado: vista vacía lista para futuras funciones
  return (
    <div className="space-y-6">
      <div className="glass-panel p-4 sm:p-6 rounded-2xl border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading font-extrabold text-xl sm:text-3xl text-white">
            Base
          </h1>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
          <div className="text-left sm:text-right">
            <p className="text-xs sm:text-sm font-bold text-white">{authUser.fullName}</p>
            <p className="text-[11px] font-bold text-cyan-300 tracking-wider">CEIIS</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 text-rose-300 text-xs font-bold transition-all active:scale-95 shrink-0"
          >
            Cerrar Sesión
          </button>
        </div>
      </div>

      <div className="glass-panel p-10 rounded-2xl border border-cyan-500/20 text-center text-slate-400 text-sm">
        Sesión verificada correctamente.
      </div>
    </div>
  );
};
