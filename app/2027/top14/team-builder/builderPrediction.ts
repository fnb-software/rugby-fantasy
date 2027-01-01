import {
  addClubPoints,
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
import { getSlumpModifiers } from './slump';
import { WET_POINTS } from '../matchHints';
import { REFEREE_POINTS } from '../referees';
import {
  BENCH_STARTS_LABEL,
  BENCH_STARTS_SCALE_DISABLED_TOOLTIP,
  BENCH_STARTS_SCALE_LABEL,
  BENCH_STARTS_SCALE_LABELS,
  BENCH_TITLE,
  DEFAULT_SWITCHES,
  FADE_LABEL,
  FADE_LABELS,
  getBenchStartsScale,
  getPriceWeight,
  getStarterFade,
  PRICE_PULL_LABEL,
  PRICE_WEIGHT_DISABLED_TOOLTIP,
  PRICE_WEIGHT_LABEL,
  PRICE_WEIGHT_LABELS,
  REFEREE_LABEL,
  SLUMP_LABEL,
  STARTER_FORMULA,
  STARTER_THIN_LABEL,
  STARTERS_TITLE,
  WET_LABEL,
  toOptions,
  type BenchStartsOverride,
  type FadeOverride,
  type PriceWeightOverride,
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
  // starters' slump, thin records, wet match and high-scoring referee
  slump: boolean;
  starterThin: boolean;
  wet: boolean;
  referee: boolean;
  // the Promising weight used when the starters' pull is enabled
  priceWeightOverride: PriceWeightOverride;
  // the Promising fade of starters' older starts
  fadeOverride: FadeOverride;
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
  slump: DEFAULT_SWITCHES.slump,
  starterThin: DEFAULT_SWITCHES.starterThinRecords,
  wet: DEFAULT_SWITCHES.wet,
  referee: DEFAULT_SWITCHES.referee,
  priceWeightOverride: DEFAULT_SWITCHES.priceWeightOverride,
  fadeOverride: DEFAULT_SWITCHES.fadeOverride,
  benchPrice: DEFAULT_SWITCHES.benchPrice,
  starts: DEFAULT_SWITCHES.benchStarts,
  benchStartsOverride: DEFAULT_SWITCHES.benchStartsOverride,
};

type BooleanOptionKey = {
  [K in keyof BuilderOptions]: BuilderOptions[K] extends boolean ? K : never;
}[keyof BuilderOptions];

type PromisingSelect = {
  key: 'priceWeightOverride' | 'fadeOverride' | 'benchStartsOverride';
  label: string;
  options: { value: string; label: string }[];
  // the checkbox without which the select does nothing, if it has one
  master?: { key: BooleanOptionKey; disabledTooltip: string };
};

// The page's checkboxes, grouped and labelled as the team builder's. A group
// has Promising select metadata only when it has Promising controls.
export const OPTION_GROUPS: {
  title: string;
  options: [BooleanOptionKey, string][];
  promising?: PromisingSelect[];
}[] = [
  {
    title: STARTERS_TITLE,
    options: [
      ['venue', 'Match modifier: home and margin'],
      ['price', PRICE_PULL_LABEL],
      ['slump', SLUMP_LABEL],
      ['starterThin', STARTER_THIN_LABEL],
      ['wet', WET_LABEL],
      ['referee', REFEREE_LABEL],
    ],
    promising: [
      {
        key: 'priceWeightOverride',
        label: PRICE_WEIGHT_LABEL,
        options: toOptions(PRICE_WEIGHT_LABELS),
        master: {
          key: 'price',
          disabledTooltip: PRICE_WEIGHT_DISABLED_TOOLTIP,
        },
      },
      {
        key: 'fadeOverride',
        label: FADE_LABEL,
        options: toOptions(FADE_LABELS),
      },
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
    promising: [
      {
        key: 'benchStartsOverride',
        label: BENCH_STARTS_SCALE_LABEL,
        options: toOptions(BENCH_STARTS_SCALE_LABELS),
        master: {
          key: 'starts',
          disabledTooltip: BENCH_STARTS_SCALE_DISABLED_TOOLTIP,
        },
      },
    ],
  },
];

// A short name for a set of options, e.g.
// "starters: home, price · bench: try cap" ("plain" for none)
export const describeOptions = (o: BuilderOptions): string => {
  const list = (names: (string | false)[]) => names.filter(Boolean).join(', ');
  const starters = list([
    o.venue && 'home',
    o.price &&
      (o.priceWeightOverride === 'default'
        ? 'price'
        : `price weight ${getPriceWeight(o.priceWeightOverride)}`),
    o.fadeOverride === 'slow' && 'fade 0.9',
    o.fadeOverride === 'plateau' && 'fade after last 3',
    o.slump && 'slump',
    o.starterThin && 'thin',
    o.wet && 'wet',
    o.referee && 'referee',
  ]);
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
// without odds. With the defaults, the backtest's "Team builder". A match absent
// from the clubs given counts as dry, or as another referee's.
export const getBuilderPrediction = ({
  players,
  fixtures,
  bookMargins,
  round,
  options = DEFAULT_OPTIONS,
  wetClubs = [],
  refereeClubs = [],
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  bookMargins: Margins | undefined;
  round: number;
  options?: BuilderOptions;
  wetClubs?: string[];
  refereeClubs?: string[];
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
  const predictions = predictRound({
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
      ? {
          models: getPriceModels(players, round),
          weight: getPriceWeight(options.priceWeightOverride),
        }
      : undefined,
    // starters' only: predictRound leaves the bench as it is
    fade: getStarterFade(options.fadeOverride),
    slump: options.slump
      ? getSlumpModifiers(players, round, STARTER_FORMULA.slump)
      : undefined,
    blend: options.benchThin || options.starterThin
      ? {
          starters: options.starterThin,
          bench: options.benchThin,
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
  return addClubPoints({
    predictions: addClubPoints({
      predictions,
      players,
      clubs: options.wet ? wetClubs : [],
      points: WET_POINTS,
      role: 'expectedStarterPoints',
    }),
    players,
    clubs: options.referee ? refereeClubs : [],
    points: REFEREE_POINTS,
    role: 'expectedStarterPoints',
  });
};
