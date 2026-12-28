import {
  getRoleTypicalScores,
  getTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { getMeanGap, reverseGap, type Gap } from './accuracy';
import { getVenueModel, getVenueModifier } from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import { getPriceModels, PRICE_WEIGHT } from '../../team-builder/priceShrink';
import { getBaselines } from '../../team-builder/shortlist';
import { getPlayersBefore } from '../../team-builder/playersBefore';
import {
  MAX_BENCH_TRIES,
  MAX_TRIES,
  type Fade,
  type Form,
} from '../../team-builder/projectPlayer';
import { WET_POINTS } from '../../matchHints';
import { MARGIN_SD } from '../../team-builder/teamPoints';
import { REFEREE_POINTS } from '../../referees';
import { withRest } from './rest';
import { getSlumpModifiers } from '../../team-builder/slump';
import type { LineupModel } from '../../team-builder/lineupStrength';

// The backtest's parameters and ideas: the three parameter tables, the
// experiments' solver and accuracy tables, and the captain picks. A new idea
// goes in IDEAS. Once it has proved itself, make it a team builder parameter
// (BUILDER_PARAMETERS, and the team builder's defaults) and drop it from IDEAS.
export type Variant = {
  key: string;
  label: string;
  // bump it when this column's formula changes, so that its saved scores are
  // solved again (savedResults.ts); 1 if not given
  version?: number;
  // The team builder's parameters and the ideas, each off unless given. They all
  // change starter scores only: every variant scores the bench as the team
  // builder does. What an idea does to the bench is in benchExperiments.ts.
  // home and margin modifier
  venue?: boolean;
  // the most tries a match counted in a starter's average
  maxTries?: number;
  // starters pulled toward their price, counted as `weight` matches
  price?: { weight: number };
  // thin records: how many earlier appearances still blend, and the weight
  thin?: { maxCount: number; weight: number };
  // The ideas
  fade?: Fade;
  form?: Form;
  // rain over the match, applied as points (WET_POINTS)
  wet?: boolean;
  // points added in a high-scoring referee's match (referees.ts)
  referee?: boolean;
  // the first card of the season forgiven (cardRelief.ts)
  cards?: boolean;
  // bench games counted in a starter's average, each as this much of a game
  benchGames?: number;
  // line-up strength for starters, instead of home and margin where a match
  // has line-up prices
  lineup?: boolean;
  // the bookmaker margins moved half way to the line-up price margins, where a
  // match has both
  halfToPrice?: boolean;
  // backs by what both units are worth (unitStrength.ts), instead of home and
  // margin
  backUnits?: boolean;
  // starters moved by their recent minutes in all competitions (rest.ts)
  rest?: boolean;
  // every club's margin held within this many points either way, so a big
  // favourite counts no more than a modest one (clipMargins)
  marginCap?: number;
  // team points averaged over this spread of the result (teamPoints.ts)
  marginSd?: number;
  // outliers in a slump moved toward their last starts (slump.ts)
  // `true` for the rule's own ratio and weight
  slump?: boolean | { ratio?: number; weight?: number };
};

export type Settings = Omit<Variant, 'key' | 'label' | 'version'>;

// The team builder's parameters. "Team builder" is built from this list, so a
// parameter on by default has its own row in the backtest.
export const BUILDER_PARAMETERS: {
  key: string;
  name: string;
  settings: Settings;
  // the team builder without it
  without: { key: string; label: string; version?: number };
}[] = [
  {
    key: 'venue',
    name: 'Home and margin',
    settings: { venue: true },
    without: { key: 'noVenue', label: 'No home or margin' },
  },
  {
    key: 'price',
    name: 'Price pull',
    settings: { price: { weight: PRICE_WEIGHT } },
    without: { key: 'noPrice', label: 'No price pull' },
  },
];

// The latest three results weigh almost the same, then each older one halves:
// 1, .98, .95, .48, .24, .12 (the sixth back counts a ninth of the latest)
const PLATEAU_FADE: Fade = (ago) =>
  ago < 3 ? 1 - 0.025 * ago : 0.95 * 0.5 ** (ago - 2);

export type SectionKey = 'builder' | 'promising' | 'other';

// The ideas tried against the team builder. A setting a parameter also has
// (`price`) replaces the parameter's. The bench tables take some of them too.
// `section` is set by hand: "promising" when "It adds: correlation" is green
// (its whole 95% range above zero, over at least 3 measured rounds and not shown
// as 0.00: `getGapTone`) on either side, on all starters, the top 30 or the top
// 60 of 2026/27, else "other". Last sorted on rounds 4 to 13.
// Blending for thin records is in "other" by choice, though green as "Plain +
// it" on all starters: it was switched off for adding almost nothing to the rest.
// Version 2: these also moved bench scores, and now change starters' only.
export const IDEAS: {
  key: string;
  label: string;
  section: Exclude<SectionKey, 'builder'>;
  version?: number;
  settings: Settings;
}[] = [
  {
    key: 'lineup',
    label: 'Line-up price',
    section: 'promising',
    settings: { lineup: true },
  },
  {
    key: 'tries',
    label: 'Try cap',
    section: 'other',
    settings: { maxTries: MAX_TRIES },
  },
  {
    key: 'thin',
    label: 'Blending for thin records',
    section: 'other',
    settings: { thin: { maxCount: THIN_MAX_COUNT, weight: THIN_WEIGHT } },
  },
  {
    key: 'teamPointsSpread',
    label: 'Win bonus by chance of winning',
    section: 'other',
    version: 2,
    settings: { marginSd: MARGIN_SD },
  },
  {
    key: 'rest',
    label: 'Rest: minutes in 28 days',
    section: 'other',
    settings: { rest: true },
  },
  {
    key: 'slump',
    label: 'Slump: half last 2 starts',
    section: 'other',
    settings: { slump: true },
  },
  {
    key: 'slump75',
    label: 'Slump: 3/4 last 2 starts',
    section: 'other',
    settings: { slump: { weight: 0.75 } },
  },
  {
    key: 'wet',
    label: `Wet: ${WET_POINTS}`,
    section: 'other',
    version: 2,
    settings: { wet: true },
  },
  {
    key: 'halfToPrice',
    label: 'Margins half way to line-up price',
    section: 'promising',
    version: 2,
    settings: { halfToPrice: true },
  },
  {
    key: 'cards',
    label: 'First card forgiven',
    section: 'other',
    version: 2,
    settings: { cards: true },
  },
  {
    key: 'referee',
    label: `Referee: +${REFEREE_POINTS}`,
    section: 'promising',
    version: 2,
    settings: { referee: true },
  },
  {
    key: 'marginCap5',
    label: 'Margins capped at ±5',
    section: 'other',
    version: 2,
    settings: { marginCap: 5 },
  },
  {
    key: 'backUnits',
    label: 'Backs: pack and backline',
    section: 'promising',
    settings: { backUnits: true },
  },
  {
    key: 'benchGames',
    label: 'Bench games at half',
    section: 'other',
    settings: { benchGames: 0.5 },
  },
  {
    key: 'price8',
    label: 'Price pull, weight 8',
    section: 'promising',
    settings: { price: { weight: 8 } },
  },
  {
    key: 'fade90',
    label: 'Fade 0.9',
    section: 'promising',
    version: 2,
    settings: { fade: 0.9 },
  },
  {
    key: 'plateau',
    label: 'Fade: last 3 flat, then halving',
    section: 'promising',
    version: 2,
    settings: { fade: PLATEAU_FADE },
  },
  {
    key: 'form50',
    label: 'Form: half last 3',
    section: 'other',
    version: 2,
    settings: { form: { games: 3, weight: 0.5 } },
  },
  {
    key: 'form100',
    label: 'Form: only last 3',
    section: 'other',
    version: 2,
    settings: { form: { games: 3, weight: 1 } },
  },
];

const combine = (parameters: typeof BUILDER_PARAMETERS): Settings =>
  Object.assign({}, ...parameters.map(({ settings }) => settings));

const BUILDER_SETTINGS = combine(BUILDER_PARAMETERS);

export const REFERENCE: Variant = {
  key: 'reference',
  label: 'Team builder',
  ...BUILDER_SETTINGS,
};

// none of the team builder's parameters; the bench is still the team builder's
export const PLAIN: Variant = { key: 'plain', label: "Plain, builder's bench" };

// one parameter or idea seen from one side: the column measured and solved, and
// the two whose difference is what the parameter or idea adds
export type Side = {
  variant: Variant;
  having: string;
  lacking: string;
  // shown the other way round, as what removing it does: without minus with
  removal?: boolean;
};

export type Row = {
  name: string;
  // Plain with it alone
  alone: Side;
  // the team builder without it (its parameters) or with it (the ideas)
  builder: Side;
};

const aloneSide = (
  key: string,
  name: string,
  settings: Settings,
  version?: number,
): Side => {
  const variant = {
    key: `plain:${key}`,
    label: `Plain + ${name.toLowerCase()}`,
    version,
    ...settings,
  };
  return { variant, having: variant.key, lacking: PLAIN.key };
};

const getParameterRows = (): Row[] =>
  BUILDER_PARAMETERS.map((parameter) => ({
    name: parameter.name,
    alone: aloneSide(parameter.key, parameter.name, parameter.settings),
    builder: {
      variant: {
        ...combine(BUILDER_PARAMETERS.filter((p) => p !== parameter)),
        ...parameter.without,
      },
      having: REFERENCE.key,
      lacking: parameter.without.key,
      removal: true,
    },
  }));

const getIdeaRows = (section: SectionKey): Row[] =>
  IDEAS.filter((idea) => idea.section === section).map(
    ({ key, label, version, settings }) => ({
      name: label,
      alone: aloneSide(key, label, settings, version),
      builder: {
        variant: { key, label, version, ...BUILDER_SETTINGS, ...settings },
        having: key,
        lacking: REFERENCE.key,
      },
    }),
  );

export const SECTIONS: { key: SectionKey; title: string; rows: Row[] }[] = [
  {
    key: 'builder',
    title: 'Starters: team builder parameters',
    rows: getParameterRows(),
  },
  {
    key: 'promising',
    title: 'Starters: promising parameters',
    rows: getIdeaRows('promising'),
  },
  {
    key: 'other',
    title: 'Starters: other parameters',
    rows: getIdeaRows('other'),
  },
];

const ROWS = SECTIONS.flatMap((section) => section.rows);

// every column but the two references
export const VARIANTS: Variant[] = ROWS.flatMap(({ alone, builder }) => [
  alone.variant,
  builder.variant,
]);

// The captain picks tables' columns, in their order; one not listed comes last
const CAPTAIN_ORDER = [
  'tries', 'lineup', 'halfToPrice', 'noVenue', 'backUnits', 'wet',
  'referee', 'cards', 'rest', 'marginCap5', 'teamPointsSpread', 'slump',
  'slump75', 'benchGames', 'noPrice', 'price8', 'fade90', 'plateau', 'form50',
  'form100',
];
const captainPlace = ({ key }: Variant) => {
  const place = CAPTAIN_ORDER.indexOf(key);
  return place < 0 ? CAPTAIN_ORDER.length : place;
};

// The captain picks tables: each the team builder with one change. Thin records
// are left out, too few appearances to make a captain.
export const CAPTAIN_VARIANTS: Variant[] = ROWS.map(
  ({ builder }) => builder.variant,
)
  .filter(({ key }) => key !== 'thin')
  .sort((a, b) => captainPlace(a) - captainPlace(b));

// The columns a run solves and compares: the team builder, Plain when a column
// of it alone is chosen, and the chosen ones
export const getVariants = (chosen: string[]): Variant[] => {
  const picked = VARIANTS.filter(({ key }) => chosen.includes(key));
  const needsPlain = ROWS.some(({ alone }) => picked.includes(alone.variant));
  return [REFERENCE, ...(needsPlain ? [PLAIN] : []), ...picked];
};

// Ticked to start: everything against the team builder, and both sides of its
// parameters
export const DEFAULT_CHOICE: string[] = SECTIONS.flatMap(({ key, rows }) =>
  rows.flatMap(({ alone, builder }) =>
    key === 'builder'
      ? [alone.variant.key, builder.variant.key]
      : [builder.variant.key],
  ),
);

// The difference in points a round between two columns' scores, with its
// range, and the rounds that did better and worse (the others scored the same)
export type ScoreGain = { points: Gap; better: number; worse: number };

// What a parameter or idea adds to solved teams: points a round with it minus
// without it, over the rounds that have both
export const getScoreGain = (
  results: { scores: Record<string, number> }[],
  { having, lacking }: Side,
): ScoreGain | null => {
  const gaps = results.flatMap(({ scores }) =>
    scores[having] === undefined || scores[lacking] === undefined
      ? []
      : // the same points added up in another order can differ by 1e-13
        [Math.round((scores[having] - scores[lacking]) * 100) / 100],
  );
  const points = getMeanGap(gaps);
  return (
    points && {
      points,
      better: gaps.filter((gap) => gap > 0).length,
      worse: gaps.filter((gap) => gap < 0).length,
    }
  );
};

// What removing a parameter does to solved teams: the same seen the other way,
// points a round without it minus with it, and the rounds better and worse
// without it
export const getRemovalGain = (
  results: { scores: Record<string, number> }[],
  side: Side,
): ScoreGain | null => {
  const kept = getScoreGain(results, side);
  return (
    kept && {
      points: reverseGap(kept.points),
      better: kept.worse,
      worse: kept.better,
    }
  );
};

// Margins held within [-cap, cap]: the size of a big favourite's margin is the
// least reliable part of it, and the squads built on it fell together on an upset
export const clipMargins = (margins: Margins, cap: number): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => [
      club,
      Math.max(-cap, Math.min(cap, margin)),
    ]),
  );

// Each club's bookmaker margin plus half its gap to the line-up price margin
// (same side's view); a club without both keeps what it has
export const getHalfWayMargins = (
  margins: Margins,
  priceMargins: Margins,
): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => {
      const price = priceMargins[club];
      return [club, price === undefined ? margin : margin + (price - margin) / 2];
    }),
  );

// The variant's parameters and ideas on starter scores, on bookmaker margins,
// with the bench as the team builder scores it (its try cap, starts, price pull and
// thin-record mix)
export const predictVariant = ({
  players,
  matches,
  round,
  margins,
  venueModel,
  variant: {
    venue,
    maxTries,
    fade,
    form,
    thin,
    price,
    wet,
    referee,
    cards,
    benchGames,
    lineup,
    halfToPrice,
    backUnits,
    rest,
    marginCap,
    marginSd,
    slump,
  },
  lineupModel,
  backModel,
  wetClubs = [],
  refereeClubs = [],
  recentMinutes = {},
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  venueModel: ReturnType<typeof getVenueModel>;
  variant: Variant;
  // needed by the "Line-up price" column
  lineupModel?: LineupModel;
  // needed by the "Backs: pack and backline" column
  backModel?: LineupModel;
  wetClubs?: string[];
  refereeClubs?: string[];
  // by player id, for the "Rest" column
  recentMinutes?: Record<number, number>;
}): Prediction[] => {
  const benchMaxTries = MAX_BENCH_TRIES;
  const typical = getRoleTypicalScores(players, round, {
    maxTries,
    benchMaxTries,
  });
  const baselines = getBaselines(getPlayersBefore(players, round));
  const usedMargins = halfToPrice
    ? getHalfWayMargins(margins, lineupModel?.next ?? {})
    : margins;
  const predictions = predictRound({
    benchStarts: { scale: 'position', typical: typical.bench, minutes: baselines },
    players,
    matches,
    round,
    margins: marginCap === undefined ? usedMargins : clipMargins(usedMargins, marginCap),
    maxTries,
    benchMaxTries,
    fade,
    form,
    marginSd,
    slump: slump
      ? getSlumpModifiers(players, round, {
          maxTries,
          ...(slump === true ? {} : slump),
        })
      : undefined,
    cardRelief: cards,
    startsWithBench: benchGames
      ? {
          weight: benchGames,
          typical: getTypicalScores(players, round, { maxTries }),
        }
      : undefined,
    // on the bookmakers' margins, whatever the column does to the starters'
    bench: { margins },
    subPrice: {
      models: getPriceModels(players, round, {
        maxTries: benchMaxTries,
        role: 'sub',
      }),
      weight: PRICE_WEIGHT,
    },
    price: price
      ? {
          models: getPriceModels(players, round, { maxTries }),
          weight: price.weight,
        }
      : undefined,
    blend: {
      typical: typical.thin,
      weight: thin?.weight ?? THIN_WEIGHT,
      maxCount: thin?.maxCount ?? THIN_MAX_COUNT,
      minutes: baselines,
      starters: !!thin,
    },
    lineup: lineup ? lineupModel : backUnits ? backModel : undefined,
    starterAdjustment: venue
      ? (p, _minutes, fixture) =>
          getVenueModifier({ model: venueModel, playerId: p.id, ...fixture })
      : undefined,
  });
  const rested = rest ? withRest(predictions, recentMinutes) : predictions;
  // a column's flat points for every starter score at the clubs concerned
  const clubs = wet ? wetClubs : referee ? refereeClubs : [];
  return addClubPoints({
    predictions: rested,
    players,
    clubs,
    points: wet ? WET_POINTS : REFEREE_POINTS,
    role: 'expectedStarterPoints',
  });
};

// One role's score moved for everyone at the clubs listed
export const addClubPoints = ({
  predictions,
  players,
  clubs,
  points,
  role,
}: {
  predictions: Prediction[];
  players: Parameters<typeof predictRound>[0]['players'];
  clubs: string[];
  points: number;
  role: 'expectedStarterPoints' | 'expectedSubPoints';
}): Prediction[] => {
  if (!clubs.length) return predictions;
  const ids = new Set(
    players.filter((p) => clubs.includes(p.club)).map((p) => p.id),
  );
  return predictions.map((p) =>
    ids.has(p.id) ? { ...p, [role]: p[role] + points } : p,
  );
};
