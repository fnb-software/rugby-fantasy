// The bench formulas judged as a whole, on all bench players, as the starters'
// are (formulaComparison.ts). Backtest only: no live formula, solver input or
// saved score changes.
import {
  BENCH_CANDIDATE,
  BENCH_CANDIDATE_REMOVALS,
  BENCH_COLUMNS,
  BENCH_GROUPS,
  BENCH_PARAMETERS,
  BENCH_PLAIN,
  BENCH_REFERENCE,
} from './benchExperiments';
import { getPairs } from './accuracy';
import type { Match, Prediction } from './backtest';
import {
  compareAccuracy,
  getChange,
  type ComparisonRound,
} from './formulaComparison';
import { getUnavailable } from './lastSeason';
import type { Lineups } from './shirtNumbers';

// this season's two periods; last season has the first only
export const BENCH_COMPARISON_STARTS = [4, BENCH_CANDIDATE.reviewRound];

// One change at a time, by the formula changed: "Team builder" without each of
// its parameters or with each of the candidate's additions, and the candidate
// without each of its parts. `tests` is what a change is about, which a season
// may have no data for.
export const BENCH_CHANGE_GROUPS = [
  {
    reference: BENCH_REFERENCE,
    changes: [
      ...BENCH_PARAMETERS.map(({ name, without }) => ({
        label: `Without: ${name}`,
        column: columnOf(without.key),
        tests: {},
      })),
      ...['carries', 'wet', 'referee'].map((key) => {
        const column = columnOf(key);
        return {
          label: `With: ${column.label}`,
          column,
          tests: column.settings,
        };
      }),
    ],
  },
  {
    reference: BENCH_CANDIDATE,
    changes: BENCH_CANDIDATE_REMOVALS.map(({ name, column, removed }) => ({
      label: `Without: ${name}`,
      column,
      tests: removed,
    })),
  },
];

const COMPARED = [
  BENCH_PLAIN,
  ...BENCH_CHANGE_GROUPS.flatMap(({ reference, changes }) => [
    reference,
    ...changes.map(({ column }) => column),
  ]),
];

// A round's bench players, the same ones for every column the season has
export const getBenchComparisonRound = (
  round: number,
  predictions: Record<string, Prediction[]>,
): ComparisonRound => ({
  round,
  pairs: Object.fromEntries(
    COMPARED.flatMap(({ key }) => {
      const variant = predictions[key];
      if (!variant) return [];
      const reference = predictions[BENCH_REFERENCE.key]!;
      return [
        [key, getPairs({ reference, variant, group: BENCH_GROUPS[0]! })],
      ];
    }),
  ),
});

// All figures of one replay: resampled, so not for every render
export const getBenchFormulaFigures = (
  rounds: { round: number; predictions: Record<string, Prediction[]> }[],
  past = false,
) => {
  const starts = past
    ? BENCH_COMPARISON_STARTS.slice(0, 1)
    : BENCH_COMPARISON_STARTS;
  const comparison = rounds
    .filter(({ round }) => round >= starts[0]!)
    .map(({ round, predictions }) =>
      getBenchComparisonRound(round, predictions),
    );
  return {
    rounds: comparison.map(({ round }) => round),
    periods: starts.map((from) => {
      const period = comparison.filter(({ round }) => round >= from);
      return {
        from,
        builderPlain: compareAccuracy(
          period,
          BENCH_REFERENCE.key,
          BENCH_PLAIN.key,
        ),
        candidateBuilder: compareAccuracy(
          period,
          BENCH_CANDIDATE.key,
          BENCH_REFERENCE.key,
        ),
      };
    }),
    changes: BENCH_CHANGE_GROUPS.map(({ reference, changes }) => ({
      reference: reference.label,
      rows: [
        { label: reference.label, column: reference, tests: {} },
        ...changes,
      ].map(({ label, column, tests }) => ({
        label,
        key: column.key,
        reference: column === reference,
        value: getChange(comparison, column.key, reference.key),
        reason: past ? getUnavailable(tests) : undefined,
      })),
    })),
  };
};

export type BenchFormulaFigures = ReturnType<typeof getBenchFormulaFigures>;

// The rounds with a fixture club that has no saved lineup
export const getMissingLineupRounds = (
  rounds: number[],
  fixtures: Record<number, Match[]>,
  lineups: Lineups,
): number[] =>
  rounds.filter((round) =>
    (fixtures[round] ?? []).some(
      (match) =>
        !lineups[String(round)]?.[match.clubdom] ||
        !lineups[String(round)]?.[match.clubext],
    ),
  );

// --- helpers ---

function columnOf(key: string) {
  const column = BENCH_COLUMNS.find((candidate) => candidate.key === key);
  if (!column) throw new Error(`Unknown bench column: ${key}`);
  return column;
}
