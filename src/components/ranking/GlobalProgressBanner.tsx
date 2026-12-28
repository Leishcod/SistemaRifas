import React from 'react';

interface Props {
  totalSoldAll: number;
  totalAmountAll: number;
  globalProgress: number;
}

export const GlobalProgressBanner: React.FC<Props> = ({
  totalSoldAll,
  totalAmountAll,
  globalProgress,
}) => {
  return (
    <div className="glass-panel p-6 sm:p-8 rounded-2xl border border-cyan-500/25 relative overflow-hidden">
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="font-heading font-extrabold text-2xl sm:text-3xl text-white">
            Ranking General de Ventas
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
            Códigos y CEIIS participando en la recaudación. Meta referencial: 150 rifas por código.
          </p>
        </div>

        <div className="flex items-center gap-3 sm:gap-6 bg-[#030617]/70 p-3 sm:p-4 rounded-xl border border-white/5 w-fit">
          <div>
            <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 block font-semibold">
              Total Rifas
            </span>
            <div className="text-lg sm:text-2xl font-heading font-black text-white whitespace-nowrap">
              {totalSoldAll}
            </div>
          </div>
          <div className="w-px h-8 sm:h-10 bg-white/10"></div>
          <div>
            <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 block font-semibold">
              Recaudado
            </span>
            <div className="text-lg sm:text-2xl font-heading font-black text-cyan-400 whitespace-nowrap">
              S/. {totalAmountAll.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 space-y-2">
        <div className="flex justify-between text-xs text-slate-300 font-semibold">
          <span>Avance general de la Facultad ({globalProgress}%)</span>
        </div>
        <div className="w-full h-3 rounded-full bg-[#030617] p-0.5 border border-cyan-500/20 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 transition-all duration-700 shadow-[0_0_12px_rgba(0,240,255,0.4)]"
            style={{ width: `${Math.min(100, Math.max(3, globalProgress))}%` }}
          ></div>
        </div>
      </div>
    </div>
  );
};
