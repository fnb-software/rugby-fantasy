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
  // the best N of the reference's predictions; everyone when omitted
  top?: number;
  // only players of this position (the game's position id)
  positionId?: number;
  // only players who wore this shirt number (needs `numbers` in getPairs)
  shirt?: number;
};

// The predicted and real points of the group's players. The players are chosen
// from the reference, so every variant is measured on the same ones.
export const getPairs = ({
  reference,
  variant,
  group,
  numbers,
}: {
  reference: Prediction[];
  variant: Prediction[];
  group: Group;
  // shirt number worn this round, by player id
  numbers?: Map<number, number>;
}): Pair[] => {
  const isStarter = group.role === 'starter';
  const predicted = (p: Prediction) =>
    isStarter ? p.expectedStarterPoints : p.expectedSubPoints;
  const chosen = reference
    .filter((p) => (isStarter ? p.isTeamsheetStarter : p.isTeamsheetSub))
    .filter(
      (p) => group.positionId === undefined || p.id_position === group.positionId,
    )
    .filter((p) => group.shirt === undefined || numbers?.get(p.id) === group.shirt)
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
