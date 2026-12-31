import {
  getRoleTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from '../admin/backtest/backtest';
import { getUsualHomeMargin } from '../admin/backtest/margins';
import { MAX_BENCH_TRIES } from './projectPlayer';
import { THIN_MAX_COUNT, THIN_WEIGHT } from './thinRecord';
import { getBaselines } from './shortlist';
import { getPlayersBefore } from './playersBefore';
import { getVenueModel, getVenueModifier } from './venueModifier';
import { getPriceModels, PRICE_WEIGHT } from './priceShrink';
import {
  BENCH_STARTS_LABEL,
  BENCH_STARTS_SCALE_DISABLED_TOOLTIP,
  BENCH_STARTS_SCALE_LABEL,
  BENCH_STARTS_SCALE_OPTIONS,
  BENCH_TITLE,
  DEFAULT_SWITCHES,
  getBenchStartsScale,
  STARTERS_TITLE,
  type BenchStartsOverride,
} from './builderSettings';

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
  // at most half a try a match for bench scores
  benchTries: boolean;
  // bench players' thin records mixed with the position's typical score
  benchThin: boolean;
  // averages pulled toward what the price implies
  price: boolean;
  benchPrice: boolean;
  // whether starts are counted for bench players
  starts: boolean;
  // the Promising scale used when starts are enabled
  benchStartsOverride: BenchStartsOverride;
};

export const DEFAULT_OPTIONS: BuilderOptions = {
  venue: DEFAULT_SWITCHES.matchModifier === 'venue',
  benchTries: DEFAULT_SWITCHES.benchTryCap,
  benchThin: DEFAULT_SWITCHES.benchThinRecords,
  price: DEFAULT_SWITCHES.priceShrink,
  benchPrice: DEFAULT_SWITCHES.benchPrice,
  starts: DEFAULT_SWITCHES.benchStarts,
  benchStartsOverride: DEFAULT_SWITCHES.benchStartsOverride,
};

type BooleanOptionKey = {
  [K in keyof BuilderOptions]: BuilderOptions[K] extends boolean ? K : never;
}[keyof BuilderOptions];

type PromisingSelect = {
  key: 'benchStartsOverride';
  label: string;
  options: typeof BENCH_STARTS_SCALE_OPTIONS;
  master: 'starts';
  disabledTooltip: string;
};

// The page's checkboxes, grouped and labelled as the team builder's. A group
// has Promising select metadata only when it has a Promising control.
export const OPTION_GROUPS: {
  title: string;
  options: [BooleanOptionKey, string][];
  promising?: PromisingSelect;
}[] = [
  {
    title: STARTERS_TITLE,
    options: [
      ['venue', 'Match modifier: home and margin'],
      ['price', 'Price pull'],
    ],
  },
  {
    title: BENCH_TITLE,
    options: [
      ['benchPrice', 'Price pull'],
      ['benchTries', 'Try cap (half a try)'],
      ['benchThin', 'Blending for thin records'],
      ['starts', BENCH_STARTS_LABEL],
    ],
    promising: {
      key: 'benchStartsOverride',
      label: BENCH_STARTS_SCALE_LABEL,
      options: BENCH_STARTS_SCALE_OPTIONS,
      master: 'starts',
      disabledTooltip: BENCH_STARTS_SCALE_DISABLED_TOOLTIP,
    },
  },
];

// A short name for a set of options, e.g.
// "starters: home, price · bench: try cap" ("plain" for none)
export const describeOptions = (o: BuilderOptions): string => {
  const list = (names: (string | false)[]) => names.filter(Boolean).join(', ');
  const starters = list([o.venue && 'home', o.price && 'price']);
  const startsScale = getBenchStartsScale({
    enabled: o.starts,
    override: o.benchStartsOverride,
  });
  const bench = list([
    o.benchTries && 'try cap',
    o.benchThin && 'thin',
    o.benchPrice && 'price',
    startsScale === 'position' && 'starts',
    startsScale === 'minutes' && 'starts by minutes',
  ]);
  return (
    [starters && `starters: ${starters}`, bench && `bench: ${bench}`]
      .filter(Boolean)
      .join(' · ') || 'plain'
  );
};

// What the team builder predicts for a past round with the options (its defaults
// unless given), from the earlier rounds only and the bookmakers' margins. Null
// without odds. With the defaults, the backtest's "Team builder".
export const getBuilderPrediction = ({
  players,
  fixtures,
  bookMargins,
  round,
  options = DEFAULT_OPTIONS,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  bookMargins: Margins | undefined;
  round: number;
  options?: BuilderOptions;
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
  // no cap is Infinity: left undefined, predictRound takes the starters'
  const benchMaxTries = options.benchTries ? MAX_BENCH_TRIES : Infinity;
  const typical = getRoleTypicalScores(players, round, { benchMaxTries });
  const baselines = getBaselines(getPlayersBefore(players, round));
  const benchStartsScale = getBenchStartsScale({
    enabled: options.starts,
    override: options.benchStartsOverride,
  });
  return predictRound({
    benchStarts: benchStartsScale
      ? {
          scale: benchStartsScale,
          typical: typical.bench,
          minutes: baselines,
        }
      : undefined,
    players,
    matches,
    round,
    margins,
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
      ? { models: getPriceModels(players, round), weight: PRICE_WEIGHT }
      : undefined,
    blend: options.benchThin
      ? {
          starters: false,
          bench: true,
          typical: typical.thin,
          weight: THIN_WEIGHT,
          maxCount: THIN_MAX_COUNT,
          minutes: baselines,
        }
      : undefined,
    starterAdjustment: venueModel
      ? (p, _minutes, fixture) =>
          getVenueModifier({ model: venueModel, playerId: p.id, ...fixture })
      : undefined,
  });
};
