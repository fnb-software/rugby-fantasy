// The team builder picks round N from what happened before it: the snapshot may
// already hold the round being picked (or later ones), partly played or not.
export const getPlayersBefore = <
  T extends { stats?: { detail?: { numero: number }[] } },
>(
  players: T[],
  round: number,
): T[] =>
  players.map((p) =>
    p.stats?.detail?.some((r) => r.numero >= round)
      ? {
          ...p,
          stats: {
            ...p.stats,
            detail: p.stats.detail.filter((r) => r.numero < round),
          },
        }
      : p,
  );
