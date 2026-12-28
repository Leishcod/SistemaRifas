import React, { useState, useEffect } from 'react';
import type { PromoStats, TopSellerInfo } from '../../types';
import { buildEmptyPromoStats, fetchLeaderboardDataAsync } from '../../utils/storage';
import { TOTAL_EXPECTED_TICKETS } from '../../data/students';
import { TopSellerCard } from './TopSellerCard';
import { GlobalProgressBanner } from './GlobalProgressBanner';
import { PromoRankingCard } from './PromoRankingCard';

export const Leaderboard: React.FC = () => {
  const [stats, setStats] = useState<PromoStats[]>([]);
  const [selectedPromoFilter] = useState<string>('all');
  const [topSeller, setTopSeller] = useState<TopSellerInfo | null>(null);

  useEffect(() => {
    const syncLeaderboard = () => {
      fetchLeaderboardDataAsync().then((res) => {
        if (!res) return;
        setStats(res.promoStats);
        setTopSeller(res.topSeller);
      });
    };

    setStats(buildEmptyPromoStats());
    syncLeaderboard();

    // Refresh continuo cada 5s para sincronizar en tiempo real
    const interval = setInterval(syncLeaderboard, 5000);
    return () => clearInterval(interval);
  }, []);

  const filteredStats =
    selectedPromoFilter === 'all'
      ? stats
      : stats.filter((s) => s.promoCode === selectedPromoFilter);

  const totalSoldAll = stats.reduce((acc, s) => acc + s.soldTickets, 0);
  const totalAmountAll = stats.reduce((acc, s) => acc + s.totalAmount, 0);
  const globalProgress = Math.round((totalSoldAll / TOTAL_EXPECTED_TICKETS) * 100);

  return (
    <div className="w-full">
      {topSeller && <TopSellerCard topSeller={topSeller} />}

      <div className="space-y-6">
        <GlobalProgressBanner
          totalSoldAll={totalSoldAll}
          totalAmountAll={totalAmountAll}
          globalProgress={globalProgress}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStats.map((item, index) => (
            <PromoRankingCard
              key={item.promoCode}
              item={item}
              rankIndex={index}
              highlightLeader={index === 0 && selectedPromoFilter === 'all'}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
