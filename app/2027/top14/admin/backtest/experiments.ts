import {
  addClubPoints,
  getRoleTypicalScores,
  getTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { getMeanGap, reverseGap, type Gap } from './accuracy';
import {
  getVenueModifier,
  type VenueModel,
} from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import { STARTER_FORMULA } from '../../team-builder/builderSettings';
import {
  getPriceModels,
  HEAVY_PRICE_WEIGHT,
  PRICE_WEIGHT,
} from '../../team-builder/priceShrink';
import { getBaselines } from '../../team-builder/shortlist';
import { getPlayersBefore } from '../../team-builder/playersBefore';
import {
  MAX_BENCH_TRIES,
  MAX_TRIES,
  PLATEAU_FADE,
  SLOW_FADE,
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
  // solved again (savedResults.ts); 1 if not given. A change of the starters'
  // formula bumps them all (STARTER_FORMULA.revision).
  version?: number;
  // the key its scores are saved under, when they were solved as another column
  savedAs?: string;
  // what the column is there to test, which a season without its data cannot
  about?: Settings;
  // The team builder's parameters and the ideas, each off unless given. They all
  // change starter scores only: every variant scores the bench as the team
  // builder does. What an idea does to the bench is in benchExperiments.ts.
  // the two parts of the match modifier (venueModifier.ts): playing at home or
  // away, and what the margin does to individual points
  home?: boolean;
  marginEffect?: boolean;
  // the most tries a match counted in a starter's average
  maxTries?: number;
  // starters pulled toward their price, counted as `weight` matches
  price?: { weight: number };
  // starters' thin records blended too (thinRecord.ts)
  thin?: boolean;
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

export type Settings = Omit<
  Variant,
  'key' | 'label' | 'version' | 'savedAs' | 'about'
>;

// The team builder's parameters, its starters' formula. "Team builder" is built
// from this list, so a parameter on by default has its own row in the backtest.
export const BUILDER_PARAMETERS: {
  key: string;
  name: string;
  settings: Settings;
  // the one the others are added to: "Plain" is it alone
  baseline?: boolean;
  // "Plain + it", for the others
  alone?: { version?: number };
  // the team builder without it
  without: { key: string; label: string; version?: number };
}[] = [
  {
    key: 'home',
    name: 'Home',
    settings: { home: STARTER_FORMULA.venue },
    without: { key: 'noHome', label: 'No home' },
  },
  {
    key: 'marginEffect',
    name: 'Margin effect on individual points',
    settings: { marginEffect: STARTER_FORMULA.venue },
    without: { key: 'noMarginEffect', label: 'No margin effect' },
  },
  {
    key: 'price',
    name: 'Price pull',
    settings: { price: STARTER_FORMULA.price },
    baseline: true,
    without: { key: 'noPrice', label: 'No price pull', version: 2 },
  },
  {
    key: 'slump75',
    name: 'Slump: 3/4 last 2 starts',
    settings: { slump: STARTER_FORMULA.slump },
    alone: { version: 2 },
    without: { key: 'noSlump', label: 'No slump' },
  },
  {
    key: 'thin',
    name: 'Blending for thin records',
    settings: { thin: STARTER_FORMULA.thin },
    alone: { version: 2 },
    without: { key: 'noThin', label: 'No thin-record blending' },
  },
  {
    key: 'wet',
    name: `Wet: ${WET_POINTS}`,
    settings: { wet: STARTER_FORMULA.wet },
    alone: { version: 3 },
    without: { key: 'noWet', label: 'No wet' },
  },
  {
    key: 'referee',
    name: `Referee: +${REFEREE_POINTS}`,
    settings: { referee: STARTER_FORMULA.referee },
    alone: { version: 3 },
    without: { key: 'noReferee', label: 'No referee' },
  },
];

export type SectionKey = 'builder' | 'promising' | 'other';

// The ideas tried against the team builder. A setting a parameter also has
// (`price`, `slump`) replaces the parameter's. The bench tables take some of
// them too. `section` is set by hand: "promising" for an idea worth testing
// further, else "other". No figure sorts them. Listed in the tables' order.
export const IDEAS: {
  key: string;
  label: string;
  section: Exclude<SectionKey, 'builder'>;
  version?: number;
  // of "Plain + it", where it differs from `version`
  aloneVersion?: number;
  settings: Settings;
}[] = [
  {
    key: 'backUnits',
    label: 'Backs: pack and backline',
    section: 'promising',
    version: 2,
    settings: { backUnits: true },
  },
  {
    key: 'tries',
    label: 'Try cap',
    section: 'promising',
    version: 2,
    settings: { maxTries: MAX_TRIES },
  },
  {
    key: 'rest',
    label: 'Rest: minutes in 28 days',
    section: 'promising',
    version: 2,
    settings: { rest: true },
  },
  {
    key: 'cards',
    label: 'First card forgiven',
    section: 'other',
    version: 3,
    settings: { cards: true },
  },
  {
    key: 'benchGames',
    label: 'Bench games at half',
    section: 'other',
    version: 2,
    settings: { benchGames: 0.5 },
  },
  {
    key: 'slump',
    label: 'Slump: half last 2 starts',
    section: 'other',
    version: 2,
    settings: { slump: true },
  },
  {
    key: 'fade90',
    label: 'Fade 0.9',
    section: 'other',
    version: 3,
    settings: { fade: SLOW_FADE },
  },
  {
    key: 'plateau',
    label: 'Fade: last 3 flat, then halving',
    section: 'other',
    version: 3,
    settings: { fade: PLATEAU_FADE },
  },
  {
    key: 'teamPointsSpread',
    label: 'Win bonus by chance of winning',
    section: 'other',
    version: 3,
    settings: { marginSd: MARGIN_SD },
  },
  {
    key: 'price8',
    label: 'Price pull, weight 8',
    section: 'other',
    version: 2,
    // it replaces the only thing "Plain" has
    aloneVersion: 1,
    settings: { price: { weight: HEAVY_PRICE_WEIGHT } },
  },
  {
    key: 'form50',
    label: 'Form: half last 3',
    section: 'other',
    version: 3,
    settings: { form: { games: 3, weight: 0.5 } },
  },
  {
    key: 'form100',
    label: 'Form: only last 3',
    section: 'other',
    version: 3,
    settings: { form: { games: 3, weight: 1 } },
  },
  {
    key: 'marginCap5',
    label: 'Margins capped at ±5',
    section: 'other',
    version: 3,
    settings: { marginCap: 5 },
  },
];

const combine = (parameters: typeof BUILDER_PARAMETERS): Settings =>
  Object.assign({}, ...parameters.map(({ settings }) => settings));

const BUILDER_SETTINGS = combine(BUILDER_PARAMETERS);
const BASELINE_SETTINGS = combine(BUILDER_PARAMETERS.filter((p) => p.baseline));

export const REFERENCE: Variant = {
  key: 'builder',
  label: 'Team builder',
  ...BUILDER_SETTINGS,
};

// the price pull alone; the bench is still the team builder's
export const PLAIN: Variant = {
  key: 'plain',
  label: "Plain, builder's bench",
  // solved as "No home or margin" when home and margin were the whole formula
  savedAs: 'noVenue',
  ...BASELINE_SETTINGS,
};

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
  // Plain with it; none for what "Plain" is made of
  alone?: Side;
  // the team builder without it (its parameters) or with it (the ideas)
  builder: Side;
};

const aloneSide = (
  key: string,
  name: string,
  settings: Settings,
  saved: { version?: number },
): Side => {
  const variant = {
    key: `plain:${key}`,
    label: `Plain + ${name.toLowerCase()}`,
    ...saved,
    about: settings,
    ...BASELINE_SETTINGS,
    ...settings,
  };
  return { variant, having: variant.key, lacking: PLAIN.key };
};

const getParameterRows = (): Row[] =>
  BUILDER_PARAMETERS.map((parameter) => ({
    name: parameter.name,
    alone: parameter.baseline
      ? undefined
      : aloneSide(
          parameter.key,
          parameter.name,
          parameter.settings,
          parameter.alone ?? {},
        ),
    builder: {
      variant: {
        ...combine(BUILDER_PARAMETERS.filter((p) => p !== parameter)),
        ...parameter.without,
        about: parameter.settings,
      },
      having: REFERENCE.key,
      lacking: parameter.without.key,
      removal: true,
    },
  }));

const getIdeaRows = (section: SectionKey): Row[] =>
  IDEAS.filter((idea) => idea.section === section).map(
    ({ key, label, version, aloneVersion = version, settings }) => ({
      name: label,
      alone: aloneSide(key, label, settings, { version: aloneVersion }),
      builder: {
        variant: {
          key,
          label,
          version,
          about: settings,
          ...BUILDER_SETTINGS,
          ...settings,
        },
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

export const getSides = ({ alone, builder }: Row): Side[] =>
  alone ? [alone, builder] : [builder];

// every column but the two references
export const VARIANTS: Variant[] = ROWS.flatMap(getSides).map(
  ({ variant }) => variant,
);

// The captain picks tables' columns, in their order; one not listed comes last
const CAPTAIN_ORDER = [
  'tries', 'noHome', 'noMarginEffect', 'backUnits', 'noWet', 'noReferee',
  'cards', 'rest', 'marginCap5', 'teamPointsSpread', 'slump', 'noSlump',
  'benchGames', 'noPrice', 'price8', 'fade90', 'plateau', 'form50', 'form100',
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
  .filter(({ key }) => key !== 'noThin')
  .sort((a, b) => captainPlace(a) - captainPlace(b));

// The columns a run solves and compares: the team builder, Plain when a column
// of it with something more is chosen, and the chosen ones
export const getVariants = (chosen: string[]): Variant[] => {
  const picked = VARIANTS.filter(({ key }) => chosen.includes(key));
  const needsPlain = ROWS.some(
    ({ alone }) => alone && picked.includes(alone.variant),
  );
  return [REFERENCE, ...(needsPlain ? [PLAIN] : []), ...picked];
};

// The full backtest's "Plain" and the captain tables': the basic formula with the
// price pull, for starters
export const predictPlain = ({
  players,
  matches,
  round,
  margins,
}: Pick<
  Parameters<typeof predictRound>[0],
  'players' | 'matches' | 'round' | 'margins'
>): Prediction[] =>
  predictRound({
    players,
    matches,
    round,
    margins,
    price: {
      models: getPriceModels(players, round),
      weight: STARTER_FORMULA.price.weight,
    },
  });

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

// The variant's parameters and ideas on starter scores, on the margins given,
// with the bench as the team builder scores it (its try cap, starts, price pull and
// thin-record mix)
export const predictVariant = ({
  players,
  matches,
  round,
  margins,
  venueModel,
  variant: {
    home,
    marginEffect,
    maxTries,
    fade,
    form,
    thin,
    price,
    wet,
    referee,
    cards,
    benchGames,
    backUnits,
    rest,
    marginCap,
    marginSd,
    slump,
  },
  backModel,
  wetClubs = [],
  refereeClubs = [],
  recentMinutes = {},
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  venueModel: VenueModel;
  variant: Variant;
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
  const partsModel = getPartsModel(venueModel, { home, marginEffect });
  const predictions = predictRound({
    benchStarts: { scale: 'position', typical: typical.bench, minutes: baselines },
    players,
    matches,
    round,
    margins: marginCap === undefined ? margins : clipMargins(margins, marginCap),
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
    // on the margins given, whatever the column does to the starters'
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
      weight: THIN_WEIGHT,
      maxCount: THIN_MAX_COUNT,
      minutes: baselines,
      starters: !!thin,
    },
    lineup: backUnits ? backModel : undefined,
    starterAdjustment: partsModel
      ? (p, _minutes, fixture) =>
          getVenueModifier({ model: partsModel, playerId: p.id, ...fixture })
      : undefined,
  });
  const rested = rest ? withRest(predictions, recentMinutes) : predictions;
  // a column's flat points for every starter score at the clubs concerned
  return addClubPoints({
    predictions: addClubPoints({
      predictions: rested,
      players,
      clubs: wet ? wetClubs : [],
      points: WET_POINTS,
      role: 'expectedStarterPoints',
    }),
    players,
    clubs: referee ? refereeClubs : [],
    points: REFEREE_POINTS,
    role: 'expectedStarterPoints',
  });
};

// --- helpers ---

// The match modifier with the parts asked for: both fitted together, as the
// team builder does, or one fitted alone
const getPartsModel = (
  model: VenueModel,
  { home, marginEffect }: Pick<Variant, 'home' | 'marginEffect'>,
): VenueModel | undefined => {
  if (home && marginEffect) return model;
  if (home) return { ...model, home: model.homeAlone, margin: 0 };
  if (marginEffect) return { ...model, home: 0, margin: model.marginAlone };
  return undefined;
};
