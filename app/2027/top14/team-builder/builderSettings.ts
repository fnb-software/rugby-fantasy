// What the team builder's scoring switches are set to on opening it. Starters
// and bench players each have their own where a parameter applies to both.
// Nothing keeps a changed switch: every visit starts from these.
export const DEFAULT_SWITCHES = {
  // home and margin until line-up price has proved itself on later rounds
  matchModifier: 'venue' as 'off' | 'venue' | 'lineup',
  // at most half a try a match counted in a bench average
  benchTryCap: true,
  // averages pulled toward what the price implies
  priceShrink: true,
  benchPrice: true,
  // bench players' thin records mixed with the position's typical score
  benchThinRecords: true,
  benchStarts: true,
};

// the headings of the two groups of settings
export const STARTERS_TITLE = 'Starters';
export const BENCH_TITLE = 'Bench (teamsheet bench players)';

export type BuilderSwitches = typeof DEFAULT_SWITCHES;
