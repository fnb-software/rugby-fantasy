import type { Gap } from './accuracy';

// How a figure of the backtest is coloured: 1 good (green), -1 bad (red), 0
// neither

export const getToneClass = (tone: number) =>
  tone > 0
    ? '!bg-emerald-100 text-emerald-900'
    : tone < 0
    ? '!bg-red-100 text-red-900'
    : undefined;

// a side of zero only when the whole 95% range is on it
export const getGapTone = ({ low, high }: Gap, lowerIsBetter = false) => {
  const tone = low > 0 ? 1 : high < 0 ? -1 : 0;
  return lowerIsBetter && tone ? -tone : tone;
};
