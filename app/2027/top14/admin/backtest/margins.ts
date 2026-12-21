// How good the predicted margins are, next to sources that need no typing.
// Margins here are from the home side's point of view unless keyed by club.
import type { Margins, Match } from './backtest';

export type Fixtures = Record<number, Match[]>;

// the win that fills a squad with points
export const BIG_WIN = 10;

export type MarginCall = {
  round: number;
  // null when no margin was saved for the fixture
  yours: number | null;
  // the average home margin of every result so far, the same for every fixture;
  // null without any result
  homeAverage: number | null;
  // null when no bookmaker odds are saved for the fixture
  book: number | null;
  // from the line-ups' player prices; null in the first rounds
  price: number | null;
  actual: number;
};

// Every played fixture from round 1, with whichever margins exist for it
export const getMarginCalls = (
  fixtures: Fixtures,
  savedMargins: Record<string, Margins>,
  // round -> home club -> bookmaker margin
  bookMargins: Record<string, Margins> = {},
  priceMargins: Record<string, Margins> = {},
): MarginCall[] => {
  // one figure for all rounds, so round 1 has it too (it knows the later
  // results, which is a slight advantage)
  const homeAverage = getUsualHomeMargin(fixtures, Infinity);
  return Object.entries(fixtures).flatMap(([key, matches]) => {
    const round = Number(key);
    return matches.flatMap((m) => {
      const actual = getMargin(m);
      if (actual === null) return [];
      return [
        {
          round,
          yours: savedMargins[key]?.[m.clubdom] ?? null,
          homeAverage,
          book: bookMargins[key]?.[m.clubdom] ?? null,
          price: priceMargins[key]?.[m.clubdom] ?? null,
          actual,
        },
      ];
    });
  });
};

// Average home margin of the results before `round`; null without any
export const getUsualHomeMargin = (
  fixtures: Fixtures,
  round: number,
): number | null => {
  const results = getResults(fixtures, round);
  return results.length
    ? results.reduce((sum, r) => sum + r.margin, 0) / results.length
    : null;
};

// A draw only counts as right when a draw was predicted
export const summarizeMargins = (
  pairs: { predicted: number; actual: number }[],
) => {
  const average = (value: (p: { predicted: number; actual: number }) => number) =>
    pairs.length
      ? pairs.reduce((sum, p) => sum + value(p), 0) / pairs.length
      : null;
  return {
    matches: pairs.length,
    winnerRight: average((p) =>
      Number(Math.sign(p.predicted) === Math.sign(p.actual)),
    ),
    averageMiss: average((p) => Math.abs(p.predicted - p.actual)),
    // above 0: the home side was rated too high
    bias: average((p) => p.predicted - p.actual),
    predicted: average((p) => p.predicted),
    actual: average((p) => p.actual),
    homeWon: average((p) => Number(p.actual > 0)),
  };
};

// Calls of at least `threshold` points for either side: how often that side
// won, and won by BIG_WIN or more
export const summarizeBigMargins = (
  pairs: { predicted: number; actual: number }[],
  threshold: number,
) => {
  const margins = pairs
    .filter((p) => Math.abs(p.predicted) >= threshold)
    // from the point of view of the side expected to win
    .map((p) => Math.sign(p.predicted) * p.actual);
  return {
    matches: margins.length,
    won: margins.filter((m) => m > 0).length,
    wonBig: margins.filter((m) => m >= BIG_WIN).length,
  };
};

// --- helpers ---

const getMargin = (m: Match): number | null => {
  const margin = parseInt(String(m.but_dom)) - parseInt(String(m.but_ext));
  return m.statut === 'lib_match_a_venir' || Number.isNaN(margin)
    ? null
    : margin;
};

const getResults = (fixtures: Fixtures, beforeRound: number) =>
  Object.entries(fixtures)
    .filter(([round]) => Number(round) < beforeRound)
    .flatMap(([, matches]) =>
      matches.flatMap((m) => {
        const margin = getMargin(m);
        return margin === null
          ? []
          : [{ home: m.clubdom, away: m.clubext, margin }];
      }),
    );
