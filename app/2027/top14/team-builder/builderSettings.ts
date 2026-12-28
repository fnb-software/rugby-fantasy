// What the team builder's scoring switches are set to on opening it. Starters
// and bench players each have their own where a parameter applies to both.
export const DEFAULT_SWITCHES = {
  shirtModifier: false,
  // home and margin until line-up price has proved itself on later rounds
  matchModifier: 'venue' as 'off' | 'venue' | 'lineup',
  // at most one try a match counted in a starter's average, half in a bench one.
  // Off for starters: no measurable difference in the backtest
  tryCap: false,
  benchTryCap: true,
  // averages pulled toward what the price implies
  priceShrink: true,
  benchPrice: true,
  // thin records mixed with the position's typical score. Off for starters:
  // without it their correlation barely changed in either season
  thinRecords: false,
  benchThinRecords: true,
  benchStarts: true,
  rest: false,
  wet: false,
  benchWet: false,
  cardRelief: false,
  benchCardRelief: false,
  slump: false,
  winChance: false,
  benchWinChance: false,
};

export type BuilderSwitches = typeof DEFAULT_SWITCHES;
