// The bench formulas judged as a whole, on the same all-bench population.
// This is backtest-only: no live formula, solver input or saved score changes.
import {
  BENCH_CANDIDATE,
  BENCH_CANDIDATE_REVIEW_ROUND,
  BENCH_COLUMNS,
  BENCH_PARAMETERS,
  BENCH_PLAIN,
  BENCH_REFERENCE,
  type BenchColumn,
} from './benchExperiments';
import {
  getAccuracy,
  getCorrelationRanges,
  getPairs,
  type Group,
  type Pair,
} from './accuracy';
import type { Match, Prediction } from './backtest';
import {
  MIN_RANGE_ROUNDS,
  RESAMPLES,
} from './formulaComparison';
import type { Lineups } from './shirtNumbers';
import type { RoundStatus } from './savedResults';

// The two review periods, and the starter comparison's whole-round resampling.
export const BENCH_COMPARISON_STARTS = [4, BENCH_CANDIDATE_REVIEW_ROUND];
export const BENCH_MIN_RANGE_ROUNDS = MIN_RANGE_ROUNDS;
export const BENCH_RESAMPLES = RESAMPLES;

export const BENCH_ALL: Group = {
  key: 'bench',
  label: 'All bench players',
  role: 'sub',
};

// One change at a time, in the starter comparison's row semantics: each
// builder parameter removed, then each candidate addition made separately.
export const BENCH_CHANGES: {
  label: string;
  column: BenchColumn;
  removal: boolean;
}[] = [
  ...BENCH_PARAMETERS.map((parameter) => ({
    label: `Without: ${parameter.name}`,
    column: columnOf(parameter.without.key),
    removal: true,
  })),
  ...['carries', 'wet', 'referee'].map((key) => ({
    label: `With: ${columnOf(key).label}`,
    column: columnOf(key),
    removal: false,
  })),
];

// The baseline is shown as in the starter one-change table; the whole candidate
// is in the formula table above these rows, not an invented extra change.
export const BENCH_CHANGE_ROWS = [
  { label: BENCH_REFERENCE.label, column: BENCH_REFERENCE, removal: false },
  ...BENCH_CHANGES,
];

export const BENCH_COMPARISON_COLUMNS: BenchColumn[] = [
  BENCH_REFERENCE,
  BENCH_PLAIN,
  BENCH_CANDIDATE,
  ...BENCH_CHANGES.map(({ column }) => column),
];

// A round's predicted and real points of the same bench players, by column.
export type BenchComparisonRound = {
  round: number;
  pairs: Record<string, Pair[]>;
};

// Build every column from the reference's full bench population. A column with
// a different population is left unavailable rather than silently comparing a
// subset; shirt-pick-only columns are not in this list at all.
export const getBenchComparisonRound = (
  round: number,
  predictions: Record<string, Prediction[]>,
): BenchComparisonRound => {
  const reference = predictions[BENCH_REFERENCE.key];
  return {
    round,
    pairs: Object.fromEntries(
      BENCH_COMPARISON_COLUMNS.map((column) => {
        const variant = predictions[column.key];
        return [
          column.key,
          reference &&
          variant &&
          sameBenchPopulation(reference, variant)
            ? getPairs({ reference, variant, group: BENCH_ALL })
            : [],
        ];
      }),
    ),
  };
};

export type BenchFormulaAccuracy = {
  correlation: number | null;
  error: number;
};

export type BenchFormulaComparison = {
  rounds: number[];
  left: BenchFormulaAccuracy;
  right: BenchFormulaAccuracy;
  // left minus right; no range under BENCH_MIN_RANGE_ROUNDS
  gain: number | null;
  ranges: ReturnType<typeof getCorrelationRanges>;
};

// Compare two formulas over identical rounds and players. The pairs are built
// by getBenchComparisonRound, which also rejects different player populations.
export const compareBenchFormulas = (
  all: BenchComparisonRound[],
  leftKey: string,
  rightKey: string,
): BenchFormulaComparison | null => {
  const rounds = all.filter(({ pairs }) => {
    const left = pairs[leftKey];
    const right = pairs[rightKey];
    return !!left?.length && !!right?.length && left.length === right.length;
  });
  if (!rounds.length) return null;
  const byRound = (key: string) => rounds.map(({ pairs }) => pairs[key]!);
  const measure = (key: string): BenchFormulaAccuracy => {
    const accuracy = getAccuracy(byRound(key).flat())!;
    return { correlation: accuracy.correlation, error: accuracy.meanAbsError };
  };
  const left = measure(leftKey);
  const right = measure(rightKey);
  return {
    rounds: rounds.map(({ round }) => round),
    left,
    right,
    gain: subtract(left.correlation, right.correlation),
    ranges:
      rounds.length < BENCH_MIN_RANGE_ROUNDS
        ? null
        : getCorrelationRanges(
            byRound(leftKey),
            byRound(rightKey),
            BENCH_RESAMPLES,
          ),
  };
};

// A one-change column's accuracy and its correlation minus Team builder's.
// No resampling is done here: the starter one-change table is accuracy only.
export const getBenchChange = (
  all: BenchComparisonRound[],
  key: string,
) => {
  const rounds = all.filter(({ pairs }) => {
    const changed = pairs[key];
    const reference = pairs[BENCH_REFERENCE.key];
    return (
      !!changed?.length &&
      !!reference?.length &&
      changed.length === reference.length
    );
  });
  if (!rounds.length) return null;
  const changed = getAccuracy(
    rounds.flatMap(({ pairs }) => pairs[key]!),
  )!;
  const reference = getAccuracy(
    rounds.flatMap(({ pairs }) => pairs[BENCH_REFERENCE.key]!),
  )!;
  return {
    error: changed.meanAbsError,
    correlation: changed.correlation,
    gain: subtract(changed.correlation, reference.correlation),
    rounds: rounds.length,
  };
};

export const getBenchChangeRows = (all: BenchComparisonRound[]) =>
  BENCH_CHANGE_ROWS.map(({ label, column }) => ({
    label,
    key: column.key,
    value: getBenchChange(all, column.key),
  }));

// All figures for one replay, computed once and kept by the caller. In
// particular, do not call this from a render or from each change row.
export const getBenchFormulaFigures = (
  rounds: { round: number; predictions: Record<string, Prediction[]> }[],
) => {
  const comparison = rounds
    .filter(({ round }) => round >= BENCH_COMPARISON_STARTS[0]!)
    .map(({ round, predictions }) =>
      getBenchComparisonRound(round, predictions),
    );
  return {
    comparison,
    periods: BENCH_COMPARISON_STARTS.map((from) => {
      const period = comparison.filter(({ round }) => round >= from);
      return {
        from,
        builderPlain: compareBenchFormulas(
          period,
          BENCH_REFERENCE.key,
          BENCH_PLAIN.key,
        ),
        candidateBuilder: compareBenchFormulas(
          period,
          BENCH_CANDIDATE.key,
          BENCH_REFERENCE.key,
        ),
      };
    }),
    changes: getBenchChangeRows(comparison),
  };
};

export type BenchFormulaFigures = ReturnType<typeof getBenchFormulaFigures>;

// Name the rounds whose observed inputs are absent. A round with any fixture
// club lacking a lineup is listed; the formulas themselves still use every
// available player, never a shirt-filtered accuracy population.
export const getBenchMissingRounds = (
  rounds: number[],
  statuses: Record<number, RoundStatus>,
  fixtures: Record<number, Match[]>,
  lineups: Lineups,
): { weather: number[]; referees: number[]; lineups: number[] } => {
  const lacking = (input: 'weather' | 'referees') =>
    rounds.filter((round) => statuses[round]?.missing.includes(input));
  return {
    weather: lacking('weather'),
    referees: lacking('referees'),
    lineups: rounds.filter((round) =>
      (fixtures[round] ?? []).some(
        (match) =>
          !lineups[String(round)]?.[match.clubdom] ||
          !lineups[String(round)]?.[match.clubext],
      ),
    ),
  };
};

// --- helpers ---

function columnOf(key: string): BenchColumn {
  const column = BENCH_COLUMNS.find((candidate) => candidate.key === key);
  if (!column) throw new Error(`Unknown bench column: ${key}`);
  return column;
}

const sameBenchPopulation = (a: Prediction[], b: Prediction[]): boolean => {
  const ids = (predictions: Prediction[]) =>
    predictions
      .filter((prediction) => prediction.isTeamsheetSub)
      .map((prediction) => prediction.id)
      .sort((x, y) => x - y);
  const left = ids(a);
  const right = ids(b);
  return (
    left.length === right.length &&
    left.every((id, index) => id === right[index])
  );
};

const subtract = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;
