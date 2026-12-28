import React from 'react';
import type { TopSellerInfo } from '../../types';

interface Props {
  topSeller: TopSellerInfo;
}

export const TopSellerCard: React.FC<Props> = ({ topSeller }) => {
  const promoList =
    topSeller.promoCodes && topSeller.promoCodes.length > 0
      ? topSeller.promoCodes
      : [topSeller.promoCode];

  return (
    <div className="mb-10 sm:mb-14">
      <div className="glass-panel p-5 sm:p-7 rounded-2xl border border-yellow-400/40 bg-gradient-to-r from-yellow-950/20 via-[#0a1128] to-cyan-950/20 relative overflow-hidden shadow-2xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-yellow-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.9)] shrink-0"></span>
              <span className="text-xs uppercase tracking-widest font-black text-yellow-300">
                Vendedor Número 1
              </span>
            </div>
            <div>
              <h3 className="font-heading font-black text-xl sm:text-2xl text-white">
                {topSeller.sellerName}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 font-mono mt-0.5">
                Cód. {topSeller.sellerStudentCode} |{' '}
                <span className="text-cyan-300 font-bold">
                  {promoList
                    .map((code) => (code === 'CEIIS' ? 'CEIIS' : `Código ${code}`))
                    .join(' • ')}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-[#030617]/80 p-3.5 sm:p-4 rounded-xl border border-yellow-500/20 w-fit shrink-0">
            <div>
              <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 block font-semibold">
                Rifas Registradas
              </span>
              <div className="text-2xl sm:text-3xl font-heading font-black text-yellow-300 font-mono">
                {topSeller.totalTickets}{' '}
                <span className="text-xs font-normal text-slate-400">RIFAS</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2 relative z-10">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
              Boletos registrados:
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
            {topSeller.ticketNumbers.map((num) => (
              <span
                key={num}
                className="px-2 py-0.5 rounded-md bg-[#030617] border border-cyan-500/30 text-cyan-300 font-mono text-xs font-bold shadow-sm"
              >
                N°{num}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
