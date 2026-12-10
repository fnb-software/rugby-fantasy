// An idea for the supersub pick: bench players who carry the ball often have
// scored a little more than the builder expected (2025/26 and to round 11 of
// 2026/27). Only the "Bench: carries" column of the supersub picks uses it.
import type { Prediction } from './backtest';

// points for one standard deviation above the round's bench players
const CARRY_POINTS = 1;
// a thin record is pulled toward everyone's rate, counted as this many minutes
const PRIOR_MINUTES = 160;

// The predictions with each bench player's score moved by their carries per 80
// minutes in the games before `round`
export const withBenchCarries = (
  predictions: Prediction[],
  players: any[],
  round: number,
): Prediction[] => {
  const rates = getCarryRates(players, round);
  const bench = predictions.filter((p) => !p.isTeamsheetStarter);
  const values = bench.map((p) => rates.get(p.id) ?? 0);
  const average = values.reduce((sum, v) => sum + v, 0) / (values.length || 1);
  const spread = Math.sqrt(
    values.reduce((sum, v) => sum + (v - average) ** 2, 0) /
      (values.length || 1),
  );
  if (!spread) return predictions;
  return predictions.map((p) =>
    p.isTeamsheetStarter
      ? p
      : {
          ...p,
          expectedSubPoints:
            p.expectedSubPoints +
            (CARRY_POINTS * ((rates.get(p.id) ?? 0) - average)) / spread,
        },
  );
};

// --- helpers ---

const getCarryRates = (players: any[], round: number): Map<number, number> => {
  const records = players.map((p) => {
    const games: any[] = (p.stats?.detail ?? []).filter(
      (g: any) => g.numero < round && g.minutes > 0,
    );
    return {
      id: p.id as number,
      minutes: games.reduce((sum, g) => sum + g.minutes, 0),
      carries: games.reduce((sum, g) => sum + countCarries(g), 0),
    };
  });
  const minutes = records.reduce((sum, r) => sum + r.minutes, 0);
  const usual = minutes
    ? records.reduce((sum, r) => sum + r.carries, 0) / minutes
    : 0;
  return new Map(
    records.map((r) => [
      r.id,
      (80 * (r.carries + PRIOR_MINUTES * usual)) / (r.minutes + PRIOR_MINUTES),
    ]),
  );
};

const countCarries = (game: any): number =>
  game.stats.reduce(
    (sum: number, s: any) =>
      sum + (s.libelle === 'lib_coursesballon' ? Number(s.total) || 0 : 0),
    0,
  );
