// Shared shirt numbers for the information-only second-wave hint and backtest filter.
export const SECOND_WAVE = [18, 19, 20];

export const isSecondWaveShirt = (number: number | undefined): boolean =>
  number !== undefined && SECOND_WAVE.includes(number);
