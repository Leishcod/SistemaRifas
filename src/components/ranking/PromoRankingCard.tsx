import React from 'react';
import type { PromoStats } from '../../types';
import { getCodigoImageUrl } from '../../utils/promoImages';

interface Props {
  item: PromoStats;
  rankIndex: number;
  highlightLeader: boolean;
}

export const PromoRankingCard: React.FC<Props> = ({
  item,
  rankIndex,
  highlightLeader,
}) => {
  const isCeiis = item.promoCode === 'CEIIS';
  const percent = Math.round((item.soldTickets / item.targetTickets) * 100);
  const logoUrl = getCodigoImageUrl(item.promoCode);

  return (
    <div
      className={`glass-panel rounded-2xl p-5 border transition-all relative overflow-hidden group ${
        highlightLeader
          ? 'border-yellow-400/40 bg-gradient-to-b from-yellow-950/20 to-[#080f26]'
          : 'border-cyan-500/20 hover:border-cyan-400/40'
      }`}
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            <div className="relative w-12 h-12 rounded-xl bg-[#030617] border border-cyan-500/30 p-1 flex items-center justify-center shrink-0 shadow-lg group-hover:border-cyan-400 transition-colors">
              <img
                src={logoUrl}
                alt={`Logo ${item.promoCode}`}
                className="w-full h-full object-contain drop-shadow"
              />
              {rankIndex < 3 && (
                <span
                  className={`absolute -bottom-1 -right-1 text-[11px] font-black w-4 h-4 flex items-center justify-center rounded-full font-mono ${
                    rankIndex === 0
                      ? 'bg-yellow-400 text-black shadow-[0_0_8px_rgba(250,204,21,0.7)]'
                      : rankIndex === 1
                        ? 'bg-slate-300 text-black'
                        : 'bg-amber-600 text-white'
                  }`}
                >
                  {rankIndex + 1}
                </span>
              )}
            </div>
          ) : (
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center font-heading font-black text-lg shrink-0 ${
                rankIndex === 0
                  ? 'bg-gradient-to-tr from-yellow-500 to-amber-300 text-[#060621] shadow-[0_0_15px_rgba(250,204,21,0.4)]'
                  : rankIndex === 1
                    ? 'bg-gradient-to-tr from-slate-300 to-slate-100 text-[#060621]'
                    : rankIndex === 2
                      ? 'bg-gradient-to-tr from-amber-700 to-amber-500 text-white'
                      : 'bg-[#030617] border border-cyan-500/30 text-cyan-300'
              }`}
            >
              {rankIndex + 1}
            </div>
          )}

          <div>
            <h3 className="font-heading font-extrabold text-xl text-white group-hover:text-cyan-300 transition-colors">
              {isCeiis ? 'CEIIS' : `Código ${item.promoCode}`}
            </h3>
            <span className="text-xs font-semibold text-slate-400">
              Puesto #{rankIndex + 1}
            </span>
          </div>
        </div>

        <div className="text-right">
          <span className="text-2xl font-heading font-black text-cyan-300 font-mono">
            {item.soldTickets}
          </span>
          {!isCeiis ? (
            <span className="text-xs text-slate-400 block">/ {item.targetTickets}</span>
          ) : (
            <span className="text-xs text-cyan-400/80 block font-medium">rifas</span>
          )}
        </div>
      </div>

      {!isCeiis ? (
        <div className="space-y-1.5 mb-4">
          <div className="flex justify-between text-[11px] font-semibold">
            <span className="text-slate-400">Meta referencial</span>
            <span
              className={`font-mono ${
                percent >= 100 ? 'text-emerald-300 font-bold' : 'text-cyan-300'
              }`}
            >
              {percent}% {percent >= 100 && '🎯'}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#030617] overflow-hidden border border-white/5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                percent >= 100
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_10px_rgba(52,211,153,0.5)]'
                  : percent >= 80
                    ? 'bg-emerald-400'
                    : percent >= 40
                      ? 'bg-cyan-400'
                      : 'bg-blue-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
            ></div>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5 mb-4">
          <div className="flex justify-between text-[11px] font-semibold">
            <span className="text-slate-400">Ventas directas CEIIS</span>
            <span className="text-cyan-300 font-mono">{item.soldTickets} rifas</span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#030617] overflow-hidden border border-white/5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400 transition-all duration-500 shadow-[0_0_10px_rgba(0,240,255,0.3)]"
              style={{ width: item.soldTickets > 0 ? '100%' : '4%' }}
            ></div>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
        <div>
          <span>Recaudado: </span>
          <strong className="text-white font-mono">S/. {item.totalAmount.toFixed(2)}</strong>
        </div>
        <div>
          <span className="text-slate-500">Vendedores: </span>
          <strong className="text-cyan-400 font-mono">{item.sellersCount}</strong>
        </div>
      </div>
    </div>
  );
};
