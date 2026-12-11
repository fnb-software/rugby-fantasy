// A bench player's record as a replacement: how often he scored big off the
// bench. Information only. In 2025/26 and rounds 2-11 of 2026/27 such players
// scored well (about 12-14 points against 8) but no more than the builder
// expected, so no score uses it.
export const BIG_GAME_POINTS = 25;
// bench games needed, and the share of them at BIG_GAME_POINTS or more
export const MIN_BENCH_GAMES = 2;
export const MIN_BIG_SHARE = 0.25;

export type BenchRecord = { games: number; big: number };

// His games as a replacement before `beforeRound`
export const getBenchRecord = (
  detail: { numero: number; minutes: number; titulaire: boolean; points: string }[],
  beforeRound: number,
): BenchRecord => {
  const games = detail.filter(
    (g) => g.numero < beforeRound && !g.titulaire && g.minutes > 0,
  );
  return {
    games: games.length,
    big: games.filter((g) => parseFloat(g.points) >= BIG_GAME_POINTS).length,
  };
};

export const isBigOffTheBench = ({ games, big }: BenchRecord): boolean =>
  games >= MIN_BENCH_GAMES && big / games >= MIN_BIG_SHARE;
