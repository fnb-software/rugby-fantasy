// Starters who played much in the last four weeks scored a little less than
// projected, and those who played little a little more (2025/26 and to round 11
// of 2026/27, all competitions). Off by default: the builder's "Rest" checkbox,
// and the backtest's experiment "Rest".
export const REST_POINTS = 1; // per match's worth of minutes above the usual
const MATCH_MINUTES = 80;
// the smallest loss worth showing beside a player
export const SHOWN_REST_MALUS = -0.5;
// about what a starter plays in four weeks, so the average score hardly moves
export const USUAL_MINUTES = 120;

// Points to add to a starter's expected score, from his minutes in the 28 days
// before the match (Top 14, Europe and internationals: outside.ts)
export const getRestModifier = (recentMinutes: number): number =>
  (-REST_POINTS * (recentMinutes - USUAL_MINUTES)) / MATCH_MINUTES;
