import { getAccuracy, type Gap, type Pair } from './accuracy';
import {
  formatDifference,
  GAP_DIGITS,
  getGapTone,
  getToneClass,
} from './tone';

// One cell per column, "error · correlation". In each row the lowest error and
// the highest correlation are highlighted, as shown (ties included), unless every
// column shows the same.
export const AccuracyCells = ({ pairs }: { pairs: Pair[][] }) => {
  const accuracies = pairs.map(getAccuracy);
  const errors = accuracies.map((a) =>
    a ? a.meanAbsError.toFixed(1) : undefined,
  );
  const correlations = accuracies.map((a) =>
    a?.correlation == null ? undefined : a.correlation.toFixed(2),
  );
  const best = (shown: (string | undefined)[], better: 'low' | 'high') => {
    const values = shown.flatMap((s) => (s === undefined ? [] : [parseFloat(s)]));
    if (new Set(values).size < 2) return undefined;
    return better === 'low' ? Math.min(...values) : Math.max(...values);
  };
  const lowestError = best(errors, 'low');
  const highestCorrelation = best(correlations, 'high');
  const highlight = 'rounded bg-emerald-100 px-1 font-semibold text-emerald-900';
  return (
    <>
      {accuracies.map((a, i) => (
        <td key={i}>
          {a ? (
            <>
              <span
                className={
                  errors[i] !== undefined && parseFloat(errors[i]!) === lowestError
                    ? highlight
                    : undefined
                }
              >
                {errors[i]}
              </span>
              {' · '}
              <span
                className={
                  correlations[i] !== undefined &&
                  parseFloat(correlations[i]!) === highestCorrelation
                    ? highlight
                    : undefined
                }
              >
                {correlations[i] ?? '-'}
              </span>
            </>
          ) : (
            '-'
          )}
        </td>
      ))}
    </>
  );
};

// One column's correlation minus the reference's, green or red when the whole
// 95% range is on one side of zero (`getGapTone`)
export const GapCell = ({
  gap,
  lowerIsBetter,
}: {
  gap: Gap | null;
  // below zero is the good side
  lowerIsBetter?: boolean;
}) => {
  // the ends keep their sign at zero: it says on which side of zero they are
  const sign = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(GAP_DIGITS)}`;
  return (
    <td
      className={gap ? getToneClass(getGapTone(gap, lowerIsBetter)) : undefined}
    >
      {gap ? (
        <>
          <span className="block">
            {formatDifference(gap.difference, GAP_DIGITS)}
          </span>{' '}
          <span className="block text-xs opacity-60">
            [{sign(gap.low)}, {sign(gap.high)}]
          </span>
        </>
      ) : (
        '-'
      )}
    </td>
  );
};
