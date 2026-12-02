import React, { useState, useEffect } from 'react';
import type { Sale } from '../types';
import { getSales, fetchSalesFromSupabase } from '../utils/storage';
import { VirtualTicketCard } from './VirtualTicketCard';

interface Props {
  initialSaleId?: string;
}

export const TicketViewer: React.FC<Props> = ({ initialSaleId }) => {
  const [sale, setSale] = useState<Sale | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [unassignedTicketNumber, setUnassignedTicketNumber] = useState<number | null>(null);
  const [isVerifiedAccess, setIsVerifiedAccess] = useState(false);

  useEffect(() => {
    // Check initial prop or query string parameter
    let targetId = initialSaleId;
    if (!targetId && typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      targetId = urlParams.get('id') || undefined;
    }

    if (targetId) {
      const q = targetId.toLowerCase();
      const sales = getSales();
      const found = sales.find((s) => s.id.toLowerCase() === q);
      if (found) {
        setSale(found);
        setIsVerifiedAccess(true);
        setHasSearched(true);
      }
      fetchSalesFromSupabase().then((latestSales) => {
        const remoteFound = latestSales.find((s) => s.id.toLowerCase() === q);
        if (remoteFound) {
          setSale(remoteFound);
          setIsVerifiedAccess(true);
          setHasSearched(true);
        }
      });
    }
  }, [initialSaleId]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    setHasSearched(true);
    setSale(null);
    setUnassignedTicketNumber(null);
    setIsVerifiedAccess(false);

    const q = raw.toLowerCase();
    const cleanNum = q.replace(/^n[°º#\s-]*/i, '').trim();
    const isPureNumber = /^\d+$/.test(cleanNum);
    const searchTicketNum = isPureNumber && cleanNum.length < 9 ? parseInt(cleanNum, 10) : null;
    const isPhoneNumber = isPureNumber && cleanNum.length >= 9;

    const findMatch = (salesList: Sale[]): { found?: Sale; verified: boolean } => {
      // 1. Por teléfono completo (9 dígitos o +51 + 9 dígitos) -> Acceso verificado
      if (isPhoneNumber) {
        const normalizedClean =
          cleanNum.startsWith('51') && cleanNum.length === 11 ? cleanNum.slice(2) : cleanNum;
        const activePhoneMatch = salesList.find((s) => {
          if (s.status === 'rejected') return false;
          const sPhone = s.buyerPhone.replace(/\D/g, '');
          return sPhone === cleanNum || sPhone === normalizedClean;
        });
        if (activePhoneMatch) return { found: activePhoneMatch, verified: true };

        const anyPhoneMatch = salesList.find((s) => {
          const sPhone = s.buyerPhone.replace(/\D/g, '');
          return sPhone === cleanNum || sPhone === normalizedClean;
        });
        if (anyPhoneMatch) return { found: anyPhoneMatch, verified: true };
      }

      // 2. Por número de boleto específico -> Vista pública protegida (priorizar ventas activas)
      if (searchTicketNum !== null && !isPhoneNumber) {
        const activeTicketMatch = salesList.find(
          (s) => s.status !== 'rejected' && s.ticketNumbers.includes(searchTicketNum)
        );
        if (activeTicketMatch) return { found: activeTicketMatch, verified: false };

        const rejectedTicketMatch = salesList.find((s) =>
          s.ticketNumbers.includes(searchTicketNum)
        );
        if (rejectedTicketMatch) return { found: rejectedTicketMatch, verified: false };
      }

      return { found: undefined, verified: false };
    };

    let sales = getSales();
    let result = findMatch(sales);

    if (!result.found) {
      const remoteSales = await fetchSalesFromSupabase();
      result = findMatch(remoteSales);
    }

    if (result.found) {
      setSale(result.found);
      setIsVerifiedAccess(result.verified);
    } else if (searchTicketNum !== null && !isPhoneNumber) {
      // Búsqueda de número de rifa no encontrada
      setUnassignedTicketNumber(searchTicketNum);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Search Input for Public Buyer Lookup */}
      <div className="glass-panel p-6 rounded-2xl border border-cyan-500/20 text-center">
        <h2 className="font-heading font-extrabold text-2xl text-white mb-2">
          Consulta tu Boleto
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          Ingresa tu número de celular (9 dígitos) o número de boleto
        </p>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 sm:gap-2 max-w-md mx-auto">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ej. 987654321 o N° de boleto"
            className="w-full sm:flex-1 bg-[#030617] border border-cyan-500/30 rounded-xl px-3.5 py-2.5 sm:py-3 text-white text-xs sm:text-sm focus:outline-none focus:border-cyan-400 placeholder:text-slate-600 font-mono text-center sm:text-left"
          />
          <button
            type="submit"
            className="w-full sm:w-auto px-5 py-2.5 sm:py-3 bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-600 hover:to-cyan-600 border border-cyan-500/30 text-white font-bold text-xs rounded-xl shadow-[0_0_15px_rgba(0,240,255,0.2)] transition-all active:scale-[0.99]"
          >
            Buscar Boleto
          </button>
        </form>
      </div>

      {/* Result Display */}
      {sale ? (
        <div className="animate-fade-in">
          {/* Al consultar en el verificador se protegen los datos y descargas según el método de búsqueda */}
          <VirtualTicketCard
            sale={sale}
            showShareActions={false}
            privacyMode={isVerifiedAccess ? 'masked' : 'public_lookup'}
          />
        </div>
      ) : hasSearched ? (
        unassignedTicketNumber !== null ? (
          <div className="glass-panel p-8 rounded-2xl border border-amber-500/30 text-center space-y-2 animate-fade-in">
            <p className="text-amber-400 font-mono font-black text-3xl sm:text-4xl tracking-wider">
              N°{unassignedTicketNumber}
            </p>
            <div>
              <h3 className="font-heading font-extrabold text-2xl text-white tracking-wide">
                Rifa aún no vendida
              </h3>
              <p className="text-[14px] text-slate-300 mt-1.5 max-w-md mx-auto">
                El boleto  <strong className="text-amber-300 font-mono">N°{unassignedTicketNumber}</strong>  todavía no ha sido vendido ni registrado en el sistema.
              </p>
            </div>
          </div>
        ) : (
          <div className="glass-panel p-8 rounded-2xl border border-rose-500/30 text-center text-xs text-slate-400 space-y-2 animate-fade-in">
            <p className="text-white font-semibold text-sm">No se encontró ningún boleto con los datos ingresados.</p>
            <p>Verifica que el número de teléfono (9 dígitos) o número de boleto esté correcto.</p>
          </div>
        )
      ) : null}
    </div>
  );
};
