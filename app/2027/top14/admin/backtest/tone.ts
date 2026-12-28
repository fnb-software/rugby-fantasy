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

// a side of zero only when the whole 95% range is on it
export const getGapTone = ({ low, high }: Gap, lowerIsBetter = false) => {
  const tone = low > 0 ? 1 : high < 0 ? -1 : 0;
  return lowerIsBetter && tone ? -tone : tone;
};
