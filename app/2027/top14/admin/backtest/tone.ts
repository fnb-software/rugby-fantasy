import type { Gap } from './accuracy';

// How a figure of the backtest is coloured: 1 good (green), -1 bad (red), 0
// neither

export const getToneClass = (tone: number) =>
  tone > 0
    ? '!bg-emerald-100 text-emerald-900'
    : tone < 0
    ? '!bg-red-100 text-red-900'
    : undefined;

// Rounds better and worse have no range: on a removal they are coloured by which
// count is larger alone

// good when the team did better without it in fewer rounds than it did worse
export const getRemovalRoundsTone = ({
  better,
  worse,
}: {
  // rounds better and worse without it
  better: number;
  worse: number;
}) => Math.sign(worse - better);

// the decimals a correlation gap and a points gap show
export const GAP_DIGITS = 2;
export const POINTS_DIGITS = 1;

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
  // the decimals the difference shows
  digits = GAP_DIGITS,
) => {
  if (rounds < MIN_RANGE_ROUNDS) return 0;
  if (Number(difference.toFixed(digits)) === 0) return 0;
  const tone = low > 0 ? 1 : high < 0 ? -1 : 0;
  return lowerIsBetter && tone ? -tone : tone;
};
