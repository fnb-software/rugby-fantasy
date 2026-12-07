import { getAccuracy, type Gap, type Pair } from './accuracy';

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
// 95% range is on one side of zero
export const GapCell = ({ gap }: { gap: Gap | null }) => {
  const sign = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;
  return (
    <td
      className={
        gap && gap.low > 0
          ? '!bg-emerald-100 text-emerald-900'
          : gap && gap.high < 0
          ? '!bg-red-100 text-red-900'
          : undefined
      }
    >
      {gap ? (
        <>
          <span className="block">{sign(gap.difference)}</span>{' '}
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
