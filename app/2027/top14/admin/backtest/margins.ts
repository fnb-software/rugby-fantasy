// How good the predicted margins are, next to two sources that need no typing.
// Margins here are from the home side's point of view unless keyed by club.
import type { Margins, Match } from './backtest';

export type Fixtures = Record<number, Match[]>;

// a club's rating is mixed with this many matches of "average team"
const RATING_PRIOR_MATCHES = 3;
const FIT_ITERATIONS = 100;

export type MarginCall = {
  round: number;
  yours: number;
  rating: number;
  homeAverage: number;
  // null when no bookmaker odds are saved for the fixture
  book: number | null;
  // from the line-ups' player prices; null in the first rounds
  price: number | null;
  actual: number;
};

// Every played fixture that has a saved margin, from the first round with some
// history. The other sources only see earlier rounds.
export const getMarginCalls = (
  fixtures: Fixtures,
  savedMargins: Record<string, Margins>,
  // round -> home club -> bookmaker margin
  bookMargins: Record<string, Margins> = {},
  priceMargins: Record<string, Margins> = {},
): MarginCall[] =>
  Object.entries(fixtures).flatMap(([key, matches]) => {
    const round = Number(key);
    const saved = savedMargins[key];
    const history = getResults(fixtures, round);
    if (!saved || !history.length) return [];
    const rating = getRatingMargins(fixtures, round);
    const homeAverage = getUsualHomeMargin(fixtures, round)!;
    return matches.flatMap((m) => {
      const actual = getMargin(m);
      const yours = saved[m.clubdom];
      if (actual === null || yours === undefined) return [];
      return [
        {
          round,
          yours,
          rating: rating[m.clubdom] ?? homeAverage,
          homeAverage,
          book: bookMargins[key]?.[m.clubdom] ?? null,
          price: priceMargins[key]?.[m.clubdom] ?? null,
          actual,
        },
      ];
    });
  });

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

// Each club's margin in `round` from team strengths fitted on earlier results:
// margin = home advantage + home rating - away rating
export const getRatingMargins = (
  fixtures: Fixtures,
  round: number,
): Margins => {
  const results = getResults(fixtures, round);
  const ratings: Record<string, number> = {};
  const rating = (club: string) => ratings[club] ?? 0;
  let homeAdvantage = 0;
  for (let i = 0; i < FIT_ITERATIONS && results.length; i++) {
    homeAdvantage =
      results.reduce(
        (sum, r) => sum + r.margin - rating(r.home) + rating(r.away),
        0,
      ) / results.length;
    const totals: Record<string, { sum: number; count: number }> = {};
    const add = (club: string, value: number) => {
      const t = (totals[club] ??= { sum: 0, count: 0 });
      t.sum += value;
      t.count += 1;
    };
    for (const r of results) {
      add(r.home, r.margin - homeAdvantage + rating(r.away));
      add(r.away, homeAdvantage + rating(r.home) - r.margin);
    }
    for (const [club, t] of Object.entries(totals)) {
      ratings[club] = t.sum / (t.count + RATING_PRIOR_MATCHES);
    }
  }
  return Object.fromEntries(
    (fixtures[round] ?? []).flatMap((m) => {
      const margin = homeAdvantage + rating(m.clubdom) - rating(m.clubext);
      return [
        [m.clubdom, margin],
        [m.clubext, -margin],
      ];
    }),
  );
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
