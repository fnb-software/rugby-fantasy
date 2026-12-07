export type ActualAppearance = {
  // as scored by the game, team points included
  points: number;
  minutes: number;
  started: boolean;
};

// What a player really did in a round: undefined without an appearance in the
// stats, whether the match is still to come or he did not play
export const getActualAppearance = (
  player: { stats?: { detail?: any[] } },
  round: number,
): ActualAppearance | undefined => {
  const detail = player.stats?.detail?.find((r) => r.numero === round);
  if (!detail || !(detail.titulaire || detail.remplacant)) return undefined;
  const points = parseFloat(detail.points);
  if (Number.isNaN(points)) return undefined;
  return {
    points,
    minutes: detail.minutes ?? 0,
    started: !!detail.titulaire,
  };
};
