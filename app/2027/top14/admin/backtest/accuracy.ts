import type { Prediction } from './backtest';

export type Pair = { predicted: number; actual: number };

export type Accuracy = {
  count: number;
  // average of |predicted - actual|, in points
  meanAbsError: number;
  // Pearson correlation: does the prediction rank players the way results did?
  correlation: number | null;
};

// Which players of a round to measure, and with which of their two predictions
export type Group = {
  key: string;
  label: string;
  role: 'starter' | 'sub';
  // the best N by each variant's own predictions, the players it would pick;
  // everyone when omitted (then the same players for every variant)
  top?: number;
  // only players of this position (the game's position id)
  positionId?: number;
  // only players who wore this shirt number (needs `numbers` in getPairs)
  shirt?: number;
  // only outliers in a slump before the round (needs `slumping` in getPairs)
  slump?: boolean;
};

// The predicted and real points of the group's players. Without `top` they are
// the reference's, so every variant is measured on the same ones. With `top`
// each variant is measured on its own best: choosing them from the reference
// would favour the variants that rank the way it does and handicap it, since its
// own errors are what put those players at the top.
export const getPairs = ({
  reference,
  variant,
  group,
  numbers,
  slumping,
}: {
  reference: Prediction[];
  variant: Prediction[];
  group: Group;
  // shirt number worn this round, by player id
  numbers?: Map<number, number>;
  // ids of the players in a slump this round (slump.ts)
  slumping?: { has: (id: number) => boolean };
}): Pair[] => {
  const isStarter = group.role === 'starter';
  const predicted = (p: Prediction) =>
    isStarter ? p.expectedStarterPoints : p.expectedSubPoints;
  const chosen = (group.top === undefined ? reference : variant)
    .filter((p) => (isStarter ? p.isTeamsheetStarter : p.isTeamsheetSub))
    .filter(
      (p) => group.positionId === undefined || p.id_position === group.positionId,
    )
    .filter((p) => group.shirt === undefined || numbers?.get(p.id) === group.shirt)
    .filter((p) => !group.slump || slumping?.has(p.id))
    .sort((a, b) => predicted(b) - predicted(a))
    .slice(0, group.top ?? Infinity);
  const byId = new Map(variant.map((p) => [p.id, p]));
  return chosen.flatMap((p) => {
    const same = byId.get(p.id);
    return same ? [{ predicted: predicted(same), actual: same.actual }] : [];
  });
};

export const getAccuracy = (pairs: Pair[]): Accuracy | null => {
  const n = pairs.length;
  if (!n) return null;
  const meanPredicted = pairs.reduce((s, p) => s + p.predicted, 0) / n;
  const meanActual = pairs.reduce((s, p) => s + p.actual, 0) / n;
  let covariance = 0;
  let varPredicted = 0;
  let varActual = 0;
  let absError = 0;
  for (const { predicted, actual } of pairs) {
    covariance += (predicted - meanPredicted) * (actual - meanActual);
    varPredicted += (predicted - meanPredicted) ** 2;
    varActual += (actual - meanActual) ** 2;
    absError += Math.abs(predicted - actual);
  }
  return {
    count: n,
    meanAbsError: absError / n,
    correlation:
      varPredicted && varActual
        ? covariance / Math.sqrt(varPredicted * varActual)
        : null,
  };
};

export type Range = { low: number; high: number };

// How two columns differ, in correlation or in points a round
export type Gap = {
  // one minus the other, over every round together
  difference: number;
  // 95% range from resampling whole rounds
  low: number;
  high: number;
  // rounds it was measured on
  rounds: number;
};

// How much better `a` ranks players than `b`, and how far that could be luck.
// `a` and `b` list each round's pairs, in the same round order.
export const getCorrelationGap = (
  a: Pair[][],
  b: Pair[][],
  resamples = 500,
): Gap | null => {
  const ranges = getCorrelationRanges(a, b, resamples);
  if (!ranges) return null;
  const { difference, low, high, rounds } = ranges;
  return { difference, low, high, rounds };
};

// The same with its 99% range too, from the same resamples. It needs far more of
// them than the 95% one to be steady.
export const getCorrelationRanges = (
  a: Pair[][],
  b: Pair[][],
  resamples: number,
): (Gap & { wide: Range }) | null => {
  const correlation = (rounds: Pair[][], picks: number[]) =>
    getAccuracy(picks.flatMap((i) => rounds[i]))?.correlation;
  const all = a.map((_, i) => i);
  const base = [correlation(a, all), correlation(b, all)];
  if (base[0] == null || base[1] == null) return null;
  const range = getResampledRange(
    all.length,
    (picks) => {
      const x = correlation(a, picks);
      const y = correlation(b, picks);
      return x != null && y != null ? x - y : null;
    },
    resamples,
  );
  return (
    range && {
      difference: base[0] - base[1],
      ...range,
      rounds: all.filter((i) => a[i].length || b[i]?.length).length,
    }
  );
};

// The average of one difference a round, such as in points, and how far it
// could be luck
export const getMeanGap = (
  differences: number[],
  resamples = 500,
): Gap | null => {
  const average = (picks: number[]) =>
    picks.reduce((sum, i) => sum + differences[i], 0) / picks.length;
  const rounds = differences.length;
  if (!rounds) return null;
  const range = getResampledRange(rounds, average, resamples);
  return (
    range && {
      difference: average(differences.map((_, i) => i)),
      low: range.low,
      high: range.high,
      rounds,
    }
  );
};

// The same gap the other way round: `b` minus `a`
export const reverseGap = ({ difference, low, high, rounds }: Gap): Gap => ({
  rounds,
  difference: -difference,
  low: -high,
  high: -low,
});

// A round's predictions replaced by their rank, from 0 (lowest) to 1, ties
// sharing theirs: what an order without points, like the checklist's, can be
// measured by
export const getRankPairs = (pairs: Pair[]): Pair[] => {
  const sorted = pairs.map((p) => p.predicted).sort((a, b) => a - b);
  const last = Math.max(sorted.length - 1, 1);
  return pairs.map(({ predicted, actual }) => ({
    predicted:
      (sorted.indexOf(predicted) + sorted.lastIndexOf(predicted)) / 2 / last,
    actual,
  }));
};

// Average real points of the `n` a round's predictions put first
export const getTopActual = (pairs: Pair[], n: number): number | null => {
  const top = [...pairs].sort((a, b) => b.predicted - a.predicted).slice(0, n);
  return top.length
    ? top.reduce((sum, p) => sum + p.actual, 0) / top.length
    : null;
};

// --- helpers ---

// The 95% and (`wide`) 99% ranges of a figure over rounds, from resampling them
// with replacement, since a round is the unit that repeats. Null when too few
// resamples give one.
const getResampledRange = (
  count: number,
  figure: (picks: number[]) => number | null,
  resamples: number,
): (Range & { wide: Range }) | null => {
  // a fixed generator, so the same data gives the same range
  let seed = 12345;
  const random = () =>
    (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const values: number[] = [];
  for (let i = 0; i < resamples; i++) {
    const picks = Array.from({ length: count }, () =>
      Math.floor(random() * count),
    );
    const value = figure(picks);
    if (value != null) values.push(value);
  }
  if (values.length < resamples / 2) return null;
  values.sort((p, q) => p - q);
  const at = (share: number) => values[Math.floor(share * (values.length - 1))];
  return {
    low: at(0.025),
    high: at(0.975),
    wide: { low: at(0.005), high: at(0.995) },
  };
};
