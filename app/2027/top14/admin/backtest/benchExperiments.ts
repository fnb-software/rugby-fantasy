// The bench (supersub) parameters and ideas of the backtest: what each column
// scores the bench with, and what the bench tables measure. They change bench
// scores only. A new idea goes in IDEAS; once it has proved itself, make it a
// parameter (BENCH_PARAMETERS, and the team builder's defaults).
import {
  getRoleTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
  addClubPoints,
} from './backtest';
import {
  getPairs,
  getRankPairs,
  type Group,
  type Pair,
} from './accuracy';
import { clipMargins } from '../../team-builder/marginCap';
import {
  IDEAS as STARTER_IDEAS,
  type Row,
  type Settings,
  type Side,
} from './experiments';
import { WET_POINTS } from '../../matchHints';
import { REFEREE_POINTS } from '../../referees';
import {
  getBenchChecks,
  getChecklistOrder,
  getTopPick,
  type Pick as BenchPick,
} from './picks';
import { withBenchCarries } from './benchCarries';
import { withBenchSplit } from './benchSplitColumn';
import { WITH_HOOKER, withBenchNumbers } from './benchNumbers';
import type { Lineups } from './shirtNumbers';
import { MAX_BENCH_TRIES, MAX_TRIES } from '../../team-builder/projectPlayer';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import { getPriceModels, PRICE_WEIGHT } from '../../team-builder/priceShrink';
import { getBaselines } from '../../team-builder/shortlist';
import { getPlayersBefore } from '../../team-builder/playersBefore';
import type { StartsScale } from '../../team-builder/benchStarts';

// how bench players are scored, each off unless given
export type BenchSettings = {
  // the most tries a match counted in a bench player's average
  maxTries?: number;
  // pulled toward the bench price
  price?: boolean;
  // thin records mixed with the position's typical score
  thin?: boolean;
  // starts counted in a bench player's average, and how they are scaled
  starts?: StartsScale;
} & SharedSettings;

// the starters' ideas that a bench score can take too, on the bench only
type SharedSettings = Pick<
  Settings,
  | 'fade'
  | 'form'
  | 'marginSd'
  | 'cards'
  | 'marginCap'
  | 'wet'
  | 'referee'
>;

// what an idea does to the scores once worked out
type Adjustment =
  | 'split'
  | 'carries'
  | 'numbers'
  | 'numbersHooker'
  | 'checklist';

export type BenchColumn = {
  key: string;
  label: string;
  settings: BenchSettings;
  adjust?: Adjustment;
  // a whole formula whose previous-season replay explicitly leaves out inputs
  // the season does not have (the candidate's wet and referee effects)
  pastOverall?: boolean;
};

export type BenchRow = Row & {
  // the price pull is already "Plain", so it has no "Plain + it" side
  alone?: Side;
  // an order without points (the checklist): measured by the ranks in a round
  ordinal?: boolean;
  // limits who may be picked and changes no score, so has no accuracy
  picksOnly?: boolean;
};

// the snapshot's players, as the predictions take them
type Players = Parameters<typeof predictRound>[0]['players'];

type Parameter = {
  key: string;
  name: string;
  settings: BenchSettings;
  // the one the others are added to: "Plain" is it alone
  baseline?: boolean;
  // the team builder without it
  without: { key: string; label: string };
};

// The team builder's bench parameters. "Team builder" is built from this list.
export const BENCH_PARAMETERS: Parameter[] = [
  {
    key: 'price',
    name: 'Price pull',
    settings: { price: true },
    baseline: true,
    without: { key: 'noPrice', label: 'No price pull' },
  },
  {
    key: 'tries',
    name: 'Try cap (half a try)',
    settings: { maxTries: MAX_BENCH_TRIES },
    without: { key: 'uncapped', label: 'No try cap' },
  },
  {
    key: 'thin',
    name: 'Blending for thin records',
    settings: { thin: true },
    without: { key: 'noThin', label: 'No thin-record mix' },
  },
  {
    key: 'starts',
    name: 'Bench starts',
    settings: { starts: 'position' },
    without: { key: 'noStarts', label: 'No bench starts' },
  },
];

export type IdeaSection = 'promising' | 'other';

type Idea = {
  key: string;
  label: string;
  // set by hand: "promising" when "It adds: correlation" is green (its whole 95%
  // range above zero, over at least 3 measured rounds and not shown as 0.00:
  // `getGapTone`) on either side, on all bench players or the top 15 of
  // 2026/27, else "other". Last sorted on rounds 4 to 13, against the "Plain" of
  // then, without the price pull, and not sorted again since.
  section: IdeaSection;
  settings?: BenchSettings;
  adjust?: Adjustment;
  ordinal?: boolean;
  picksOnly?: boolean;
};

// an idea also tried on starters, under the same name and settings
const fromStarters = (key: string, section: IdeaSection): Idea => {
  const { label, settings } = STARTER_IDEAS.find((idea) => idea.key === key)!;
  return { key, label, section, settings: settings as SharedSettings };
};

const IDEAS: Idea[] = [
  {
    key: 'oneTry',
    label: 'Try cap of one',
    section: 'other',
    settings: { maxTries: MAX_TRIES },
  },
  {
    key: 'minutes',
    label: 'Starts by minutes',
    section: 'promising',
    settings: { starts: 'minutes' },
  },
  { key: 'split', label: 'Bench split', section: 'promising', adjust: 'split' },
  { key: 'carries', label: 'Carries', section: 'promising', adjust: 'carries' },
  {
    key: 'numbers',
    label: 'Shirts #18-#20',
    section: 'other',
    adjust: 'numbers',
    picksOnly: true,
  },
  {
    key: 'numbersHooker',
    label: 'Shirts #16, #18-#20',
    section: 'other',
    adjust: 'numbersHooker',
    picksOnly: true,
  },
  {
    key: 'checklist',
    label: 'Checklist',
    section: 'other',
    adjust: 'checklist',
    ordinal: true,
  },
  {
    key: 'referee',
    label: `Referee: +${REFEREE_POINTS}`,
    section: 'promising',
    settings: { referee: true },
  },
  fromStarters('fade90', 'other'),
  fromStarters('plateau', 'other'),
  fromStarters('teamPointsSpread', 'other'),
  {
    key: 'wet',
    label: `Wet: ${WET_POINTS}`,
    section: 'other',
    settings: { wet: true },
  },
  fromStarters('cards', 'other'),
  fromStarters('marginCap5', 'other'),
  fromStarters('form50', 'other'),
  fromStarters('form100', 'other'),
];

const combine = (parameters: Parameter[]): BenchSettings =>
  Object.assign({}, ...parameters.map(({ settings }) => settings));

export const BENCH_REFERENCE: BenchColumn = {
  key: 'reference',
  label: 'Team builder',
  settings: combine(BENCH_PARAMETERS),
};

// The backtest-only candidate's parts: the four builder parameters, plus
// carries, wet and referee
const CANDIDATE_PARTS: {
  key: string;
  name: string;
  settings?: BenchSettings;
  adjust?: Adjustment;
}[] = [
  ...BENCH_PARAMETERS,
  { key: 'carries', name: 'Carries', adjust: 'carries' },
  { key: 'wet', name: `Wet: ${WET_POINTS}`, settings: { wet: true } },
  {
    key: 'referee',
    name: `Referee: +${REFEREE_POINTS}`,
    settings: { referee: true },
  },
];

const combineParts = (parts: typeof CANDIDATE_PARTS) => ({
  settings: Object.assign(
    {},
    ...parts.map(({ settings }) => settings),
  ) as BenchSettings,
  adjust: parts.find(({ adjust }) => adjust)?.adjust,
});

// The candidate is not a live formula or a solver input. Last season has no wet
// or referee data, so its overall replay explicitly uses carries only.
export const BENCH_CANDIDATE = {
  key: 'candidate',
  label: 'Candidate',
  ...combineParts(CANDIDATE_PARTS),
  pastOverall: true,
  reviewRound: 12,
} satisfies BenchColumn & { reviewRound: number };

// The candidate without each of its parts. Last season can replay it where the
// part left out is one it has: the other effects are absent there anyway.
export const BENCH_CANDIDATE_REMOVALS = CANDIDATE_PARTS.map((part) => ({
  name: part.name,
  // what is left out
  removed: part.settings ?? {},
  column: {
    key: `candidate:${part.key}`,
    label: `Candidate without ${part.name.toLowerCase()}`,
    ...combineParts(CANDIDATE_PARTS.filter((other) => other !== part)),
    pastOverall: !part.settings?.wet && !part.settings?.referee,
  } satisfies BenchColumn,
}));

// the bench price pull alone, as for the starters' Plain
export const BENCH_PLAIN: BenchColumn = {
  key: 'plain',
  label: 'Plain',
  settings: { price: true },
};

type Built = { row: BenchRow; columns: BenchColumn[] };

const toSide = (
  { key, label }: BenchColumn,
  having: string,
  lacking: string,
  removal?: boolean,
): Side => ({ variant: { key, label }, having, lacking, removal });

const aloneColumn = (
  key: string,
  name: string,
  settings: BenchSettings,
  adjust?: Adjustment,
): BenchColumn => ({
  key: `plain:${key}`,
  label: `Plain + ${name.toLowerCase()}`,
  // every "Plain + it" column starts with the price pull in "Plain"
  settings: { ...BENCH_PLAIN.settings, ...settings },
  adjust,
});

const PARAMETER_ROWS: Built[] = BENCH_PARAMETERS.map((parameter) => {
  const alone = parameter.baseline
    ? undefined
    : aloneColumn(parameter.key, parameter.name, parameter.settings);
  const without: BenchColumn = {
    ...parameter.without,
    settings: combine(BENCH_PARAMETERS.filter((p) => p !== parameter)),
  };
  return {
    row: {
      name: parameter.name,
      alone: alone && toSide(alone, alone.key, BENCH_PLAIN.key),
      builder: toSide(without, BENCH_REFERENCE.key, without.key, true),
    },
    columns: [...(alone ? [alone] : []), without],
  };
});

const getIdeaRows = (section: IdeaSection): Built[] =>
  IDEAS.filter((idea) => idea.section === section).map((idea) => {
    const { key, label, settings, adjust, ordinal, picksOnly } = idea;
    const alone = aloneColumn(key, label, settings ?? {}, adjust);
    const added: BenchColumn = {
      key,
      label,
      settings: { ...BENCH_REFERENCE.settings, ...settings },
      adjust,
    };
    return {
      row: {
        name: label,
        alone: toSide(alone, alone.key, BENCH_PLAIN.key),
        builder: toSide(added, added.key, BENCH_REFERENCE.key),
        ordinal,
        picksOnly,
      },
      columns: [alone, added],
    };
  });

const BUILT: { key: 'builder' | IdeaSection; title: string; built: Built[] }[] =
  [
    {
      key: 'builder',
      title: 'Bench: team builder parameters',
      built: PARAMETER_ROWS,
    },
    {
      key: 'promising',
      title: 'Bench: promising parameters',
      built: getIdeaRows('promising'),
    },
    {
      key: 'other',
      title: 'Bench: other parameters',
      built: getIdeaRows('other'),
    },
  ];

export const BENCH_SECTIONS = BUILT.map(({ key, title, built }) => ({
  key,
  title,
  rows: built.map(({ row }) => row),
}));

export const BENCH_COLUMNS: BenchColumn[] = [
  BENCH_PLAIN,
  BENCH_REFERENCE,
  BENCH_CANDIDATE,
  ...BENCH_CANDIDATE_REMOVALS.map(({ column }) => column),
  ...BUILT.flatMap(({ built }) => built.flatMap(({ columns }) => columns)),
];

// Every column's predictions of a round. Only their bench scores mean anything:
// the starter ones are the same in every column.
export const predictBench = ({
  players,
  fixtures,
  round,
  margins,
  lineups,
  wetClubs = [],
  refereeClubs = [],
}: {
  players: Players;
  fixtures: Record<number, Match[]>;
  round: number;
  margins: Margins;
  lineups: Lineups;
  wetClubs?: string[];
  refereeClubs?: string[];
}): Record<string, Prediction[]> => {
  const matches = fixtures[round] ?? [];
  const baselines = getBaselines(getPlayersBefore(players, round));
  const worked = new Map<string, Prediction[]>();
  // `predictRound` takes neither wet nor referee, so columns that only differ by
  // those, or by their adjustment, share its scores
  const predict = (settings: Omit<BenchSettings, 'wet' | 'referee'>) => {
    // a fade may be a function, which JSON would leave out
    const id = JSON.stringify(settings, (_key, value) =>
      typeof value === 'function' ? String(value) : value,
    );
    const known = worked.get(id);
    if (known) return known;
    const { maxTries, price, thin, starts, cards, marginCap } = settings;
    const { fade, form, marginSd } = settings;
    const typical = getRoleTypicalScores(players, round, {
      benchMaxTries: maxTries,
    });
    const scored = predictRound({
      players,
      matches,
      round,
      margins,
      benchMaxTries: maxTries,
      bench: {
        fade,
        form,
        marginSd,
        cardRelief: cards,
        margins:
          marginCap === undefined
            ? margins
            : clipMargins(margins, marginCap),
      },
      subPrice: price
        ? {
            models: getPriceModels(players, round, { maxTries, role: 'sub' }),
            weight: PRICE_WEIGHT,
          }
        : undefined,
      blend: thin
        ? {
            typical: typical.thin,
            weight: THIN_WEIGHT,
            maxCount: THIN_MAX_COUNT,
            minutes: baselines,
            starters: false,
          }
        : undefined,
      benchStarts: starts
        ? { scale: starts, typical: typical.bench, minutes: baselines }
        : undefined,
    });
    worked.set(id, scored);
    return scored;
  };
  const score = ({ wet, referee, ...settings }: BenchSettings) => {
    // Apply each input separately: a column with both wet and referee gets both
    // once, including when the same club is in both lists.
    const withWet = addClubPoints({
      predictions: predict(settings),
      players,
      clubs: wet ? wetClubs : [],
      points: WET_POINTS,
      role: 'expectedSubPoints',
    });
    return addClubPoints({
      predictions: withWet,
      players,
      clubs: referee ? refereeClubs : [],
      points: REFEREE_POINTS,
      role: 'expectedSubPoints',
    });
  };
  const checks = getBenchChecks({ players, matches, round, margins });
  const adjustments: Record<Adjustment, (p: Prediction[]) => Prediction[]> = {
    split: (p) => withBenchSplit(p, players, lineups, round),
    carries: (p) => withBenchCarries(p, players, round),
    numbers: (p) => withBenchNumbers(p, players, lineups, round),
    numbersHooker: (p) =>
      withBenchNumbers(p, players, lineups, round, WITH_HOOKER),
    checklist: (p) => getChecklistOrder(p, checks),
  };
  return Object.fromEntries(
    BENCH_COLUMNS.map(({ key, settings, adjust }) => [
      key,
      adjust ? adjustments[adjust](score(settings)) : score(settings),
    ]),
  );
};

// Candidate removals are prediction-pair inputs only; their picks have no
// table reader. Keep every prediction, but do not sort those columns for picks.
export const getBenchPicks = (
  predictions: Record<string, Prediction[]>,
): Record<string, BenchPick | null> =>
  Object.fromEntries(
    Object.entries(predictions)
      .filter(([key]) => !key.startsWith('candidate:'))
      .map(([key, column]) => [key, getTopPick(column, 'supersub')]),
  );

export const BENCH_GROUPS: Group[] = [
  { key: 'bench', label: 'All bench players', role: 'sub' },
  { key: 'topBench', label: 'Top 15 bench players', role: 'sub', top: 15 },
];

// A column's predicted and real points round by round, on a group. `ranks` turns
// the predictions into each round's order, what an order without points can be
// compared by.
export const getBenchPairs = (
  rounds: Record<string, Prediction[]>[],
  column: string,
  group: Group,
  ranks = false,
): Pair[][] =>
  rounds.map((predictions) => {
    const pairs = getPairs({
      reference: predictions[BENCH_REFERENCE.key]!,
      variant: predictions[column]!,
      group,
    });
    return ranks ? getRankPairs(pairs) : pairs;
  });
