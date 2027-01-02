// The starters' formula judged as a whole: "Team builder" against "Plain", the
// price pull alone, since each modifier is too small to prove on its own. Shown
// only: a review changes STARTER_FORMULA by hand.
import { STARTER_FORMULA } from "../../team-builder/builderSettings";
import { mean, type Prediction } from "./backtest";
import {
  getAccuracy,
  getCorrelationRanges,
  getMeanGap,
  getPairs,
  type Group,
  type Pair,
} from "./accuracy";
import { PLAIN, REFERENCE, SECTIONS, type Variant } from "./experiments";
import type { Input, RoundStatus } from "./savedResults";

// this season's first round compared, and the first of the review rounds
export const COMPARISON_STARTS = [4, STARTER_FORMULA.reviewRound];
// with fewer rounds there is no range
export const MIN_RANGE_ROUNDS = 5;
// enough for a 99% range that holds still
export const RESAMPLES = 5000;

export const STARTERS: Group = {
  key: "starters",
  label: "All starters",
  role: "starter",
};

// One change at a time: "Team builder" without each modifier of its formula, and
// with each idea it leaves out
export const CHANGES: { label: string; variant: Variant }[] = SECTIONS.flatMap(
  ({ rows }) =>
    rows.map(({ name, builder: { variant, removal } }) => ({
      label: `${removal ? "Without" : "With"}: ${name}`,
      variant,
    })),
);

export const COLUMNS: Variant[] = [
  REFERENCE,
  PLAIN,
  ...CHANGES.map(({ variant }) => variant),
];

// a round's predicted and real points of all starters, by column
export type ComparisonRound = { round: number; pairs: Record<string, Pair[]> };

// The same starters for every column, those of "Team builder"
export const getComparisonRound = (
  round: number,
  predict: (variant: Variant) => Prediction[],
): ComparisonRound => {
  const reference = predict(REFERENCE);
  return {
    round,
    pairs: Object.fromEntries(
      COLUMNS.map((variant) => [
        variant.key,
        getPairs({
          reference,
          variant: variant === REFERENCE ? reference : predict(variant),
          group: STARTERS,
        }),
      ]),
    ),
  };
};

export type Comparison = {
  // those with a starter to measure
  rounds: number[];
  left: { correlation: number | null; error: number };
  right: { correlation: number | null; error: number };
  // left minus right; no range under MIN_RANGE_ROUNDS
  gain: number | null;
  ranges: ReturnType<typeof getCorrelationRanges>;
};

// "Team builder" against "Plain" unless two other columns are named. Null
// without a round.
export const compareAccuracy = (
  all: ComparisonRound[],
  leftKey = REFERENCE.key,
  rightKey = PLAIN.key,
): Comparison | null => {
  const rounds = all.filter(({ pairs }) => pairs[leftKey]?.length);
  if (!rounds.length) return null;
  const byRound = (key: string) => rounds.map(({ pairs }) => pairs[key] ?? []);
  const measure = (key: string) => {
    const { correlation, meanAbsError } = getAccuracy(byRound(key).flat())!;
    return { correlation, error: meanAbsError };
  };
  const left = measure(leftKey);
  const right = measure(rightKey);
  return {
    rounds: rounds.map(({ round }) => round),
    left,
    right,
    gain: subtract(left.correlation, right.correlation),
    ranges:
      rounds.length < MIN_RANGE_ROUNDS
        ? null
        : getCorrelationRanges(
            byRound(leftKey),
            byRound(rightKey),
            RESAMPLES,
          ),
  };
};

// A change's accuracy over every round together, and its correlation minus that
// of the formula it changes, "Team builder" unless named. Null when the rounds
// do not have the column.
export const getChange = (
  all: ComparisonRound[],
  key: string,
  referenceKey = REFERENCE.key,
) => {
  const rounds = all.filter(
    ({ pairs }) => pairs[referenceKey]?.length && pairs[key],
  );
  const pooled = (column: string) =>
    getAccuracy(rounds.flatMap(({ pairs }) => pairs[column]!));
  const changed = pooled(key);
  return (
    changed && {
      error: changed.meanAbsError,
      correlation: changed.correlation,
      gain: subtract(
        changed.correlation,
        pooled(referenceKey)?.correlation ?? null,
      ),
    }
  );
};

// a round's saved team scores; undefined where not solved
export type RoundPoints = {
  round: number;
  builder: number | undefined;
  plain: number | undefined;
};

// Points a round over the rounds solved for both, so that they compare like with
// like; null when there is none
export const comparePoints = (rounds: RoundPoints[]) => {
  const solved = rounds.flatMap(({ builder, plain }) =>
    builder === undefined || plain === undefined ? [] : [{ builder, plain }],
  );
  const measure = (values: number[]) =>
    values.length
      ? {
          average: mean(values)!,
          withoutBest: mean([...values].sort((a, b) => b - a).slice(1)),
        }
      : null;
  const unsolved = (column: "builder" | "plain") =>
    rounds.filter((r) => r[column] === undefined).map(({ round }) => round);
  // the same points added up in another order can differ by 1e-13
  const differences = solved.map(
    ({ builder, plain }) => Math.round((builder - plain) * 100) / 100,
  );
  return {
    // rounds solved for both
    solved: solved.length,
    builder: measure(solved.map(({ builder }) => builder)),
    plain: measure(solved.map(({ plain }) => plain)),
    difference: measure(differences),
    // round by round, for `getPointsRange`
    differences,
    unsolved: { builder: unsolved("builder"), plain: unsolved("plain") },
  };
};

// The range of the difference in points: resampled, so not for every render
export const getPointsRange = (differences: number[]) =>
  differences.length < MIN_RANGE_ROUNDS
    ? null
    : getMeanGap(differences, RESAMPLES);

// The rounds whose saved weather or referees are not all there
export const getMissingRounds = (
  rounds: number[],
  statuses: Record<number, RoundStatus>,
): Record<Input, number[]> => {
  const lacking = (input: Input) =>
    rounds.filter((round) => statuses[round]?.missing.includes(input));
  return { weather: lacking("weather"), referees: lacking("referees") };
};

// --- helpers ---

const subtract = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;
