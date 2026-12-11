import {
  getRoleTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from '../admin/backtest/backtest';
import { getUsualHomeMargin } from '../admin/backtest/margins';
import { MAX_BENCH_TRIES, MAX_TRIES } from './projectPlayer';
import { THIN_MAX_COUNT, THIN_WEIGHT } from './thinRecord';
import { getBaselines } from './shortlist';
import { getPlayersBefore } from './playersBefore';
import { getVenueModel, getVenueModifier } from './venueModifier';
import { getPriceModels, PRICE_WEIGHT } from './priceShrink';
import { getRestModifier } from './restModifier';

// Club -> margin from that club's point of view, from the home margins by home
// club (a fixture without one gets `fallback`). Null with no margins at all.
export const toClubMargins = (
  matches: Match[],
  byHomeClub: Margins | undefined,
  fallback: number,
): Margins | null => {
  if (!byHomeClub || !Object.keys(byHomeClub).length) return null;
  return Object.fromEntries(
    matches.flatMap((m) => {
      const margin = byHomeClub[m.clubdom] ?? fallback;
      return [
        [m.clubdom, margin],
        [m.clubext, -margin],
      ];
    }),
  );
};

// The builder's switches that the page can compare. The defaults are the
// builder's own.
export type BuilderOptions = {
  // home and margin modifier
  venue: boolean;
  // at most one try a match, half for bench scores
  tries: boolean;
  // thin records mixed with the position's typical score
  thin: boolean;
  // starters pulled toward their price
  price: boolean;
  // starts counted for bench players, scaled by position
  starts: boolean;
  // bench players pulled toward their price
  benchPrice: boolean;
  // starters moved by their minutes in the last four weeks
  rest: boolean;
};

export const DEFAULT_OPTIONS: BuilderOptions = {
  venue: true,
  tries: true,
  thin: true,
  price: true,
  starts: true,
  benchPrice: true,
  rest: false,
};

export const OPTION_LABELS: Record<keyof BuilderOptions, string> = {
  venue: 'Home and margin',
  tries: 'Try cap',
  thin: 'Thin records',
  price: 'Starter price',
  starts: 'Bench starts',
  benchPrice: 'Bench price',
  rest: 'Rest',
};

// A short name for a set of options, e.g. "home, 1 try, thin" ("plain" for none)
export const describeOptions = (o: BuilderOptions): string =>
  [
    o.venue && 'home',
    o.tries && 'try cap',
    o.thin && 'thin',
    o.price && 'price',
    o.starts && 'starts',
    o.benchPrice && 'bench price',
    o.rest && 'rest',
  ]
    .filter(Boolean)
    .join(', ') || 'plain';

// What the team builder predicts for a past round with the options (its defaults
// unless given), from the earlier rounds only and the bookmakers' margins. Null
// without odds. With the defaults, the backtest's "Team builder".
export const getBuilderPrediction = ({
  players,
  fixtures,
  bookMargins,
  round,
  options = DEFAULT_OPTIONS,
  recentMinutes = {},
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  bookMargins: Margins | undefined;
  round: number;
  options?: BuilderOptions;
  // by player id, over the four weeks before the round (outside.ts)
  recentMinutes?: Record<number, number>;
}): Prediction[] | null => {
  const matches = fixtures[round] ?? [];
  const margins = toClubMargins(
    matches,
    bookMargins,
    getUsualHomeMargin(fixtures, round) ?? 0,
  );
  if (!margins) return null;
  const venueModel = options.venue
    ? getVenueModel(players, fixtures, round)
    : undefined;
  const maxTries = options.tries ? MAX_TRIES : undefined;
  const benchMaxTries = options.tries ? MAX_BENCH_TRIES : undefined;
  const typical = getRoleTypicalScores(players, round, {
    maxTries,
    benchMaxTries,
  });
  const baselines = getBaselines(getPlayersBefore(players, round));
  return predictRound({
    benchStarts: options.starts
      ? {
          scale: 'position',
          typical: typical.bench,
          minutes: baselines,
        }
      : undefined,
    players,
    matches,
    round,
    margins,
    maxTries,
    benchMaxTries,
    subPrice: options.benchPrice
      ? {
          models: getPriceModels(players, round, {
            maxTries: benchMaxTries,
            role: 'sub',
          }),
          weight: PRICE_WEIGHT,
        }
      : undefined,
    price: options.price
      ? {
          models: getPriceModels(players, round, { maxTries }),
          weight: PRICE_WEIGHT,
        }
      : undefined,
    blend: options.thin
      ? {
          typical: typical.thin,
          weight: THIN_WEIGHT,
          maxCount: THIN_MAX_COUNT,
          minutes: baselines,
        }
      : undefined,
    starterAdjustment:
      venueModel || options.rest
        ? (p, _minutes, fixture) =>
            (venueModel
              ? getVenueModifier({ model: venueModel, playerId: p.id, ...fixture })
              : 0) +
            (options.rest && recentMinutes[p.id] !== undefined
              ? getRestModifier(recentMinutes[p.id]!)
              : 0)
        : undefined,
  });
};
