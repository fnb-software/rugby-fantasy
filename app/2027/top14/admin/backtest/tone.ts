import type { Gap } from './accuracy';

// How a figure of the backtest is coloured: 1 good (green), -1 bad (red), 0
// neither

export const getToneClass = (tone: number) =>
  tone > 0
    ? '!bg-emerald-100 text-emerald-900'
    : tone < 0
    ? '!bg-red-100 text-red-900'
    : undefined;

// What removing a parameter does, without minus with, has no range for points
// and rounds: coloured by sign alone, below zero good for the parameter

// by the figure as shown, so that "0.0" and "-0.0" have no colour
export const getRemovalPointsTone = (shown: string) =>
  -Math.sign(Number(shown)) || 0;

// good when the team did better without it in fewer rounds than it did worse
export const getRemovalRoundsTone = ({
  better,
  worse,
}: {
  // rounds better and worse without it
  better: number;
  worse: number;
}) => Math.sign(worse - better);

// the decimals a correlation gap shows
export const GAP_DIGITS = 2;

// A difference with its sign, none on one that shows as zero
export const formatDifference = (value: number, digits: number) => {
  const shown = value.toFixed(digits);
  if (Number(shown) === 0) return (0).toFixed(digits);
  return value > 0 ? `+${shown}` : shown;
};

// with fewer measured rounds, resampling them gives no range to speak of
const MIN_RANGE_ROUNDS = 3;

// a side of zero only when the whole 95% range is on it, over enough rounds,
// and the difference does not show as zero
export const getGapTone = (
  { difference, low, high, rounds }: Gap,
  lowerIsBetter = false,
) => {
  if (rounds < MIN_RANGE_ROUNDS) return 0;
  if (Number(difference.toFixed(GAP_DIGITS)) === 0) return 0;
  const tone = low > 0 ? 1 : high < 0 ? -1 : 0;
  return lowerIsBetter && tone ? -tone : tone;
};
