import type { StartsScale } from './benchStarts';
import { HEAVY_PRICE_WEIGHT, PRICE_WEIGHT } from './priceShrink';
import { PLATEAU_FADE, SLOW_FADE, type Fade } from './projectPlayer';

export type BenchStartsOverride = 'default' | 'minutes';
export type PriceWeightOverride = 'default' | 'heavy';
export type FadeOverride = 'default' | 'slow' | 'plateau';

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
  // how many matches an enabled starters' price pull counts the price as
  priceWeightOverride: 'default' as PriceWeightOverride,
  // starters' older starts weighing less
  fadeOverride: 'default' as FadeOverride,
  benchPrice: true,
  // bench players' thin records mixed with the position's typical score
  benchThinRecords: true,
  benchStarts: true,
  // how an enabled bench-starts adjustment counts earlier starts
  benchStartsOverride: 'default' as BenchStartsOverride,
};

// the headings of the groups of settings
export const STARTERS_TITLE = 'Starters';
export const BENCH_TITLE = 'Bench (teamsheet bench players)';
export const PROMISING_TITLE = 'Promising';

// Shared wording for the Bench starts master and its Promising override.
export const BENCH_STARTS_LABEL = 'Bench starts';
export const BENCH_STARTS_SCALE_LABEL = 'Bench starts scale';
export const BENCH_STARTS_SCALE_LABELS: Record<BenchStartsOverride, string> = {
  default: 'Use default',
  minutes: 'Starts by minutes',
};
export const BENCH_STARTS_SCALE_DISABLED_TOOLTIP =
  'Turn Bench starts on to choose a scale.';
export const BENCH_STARTS_TOOLTIPS: Record<BenchStartsOverride, string> = {
  default:
    'A bench player’s average takes in their starts too, each counted for the typical bench score over the typical start score of the position',
  minutes:
    'A bench player’s average takes in their starts too, each counted for the ratio of their bench minutes over their start minutes',
};

// The master switch wins: a retained override never adjusts while it is off.
export const getBenchStartsScale = ({
  enabled,
  override,
}: {
  enabled: boolean;
  override: BenchStartsOverride;
}): StartsScale | undefined => {
  if (!enabled) return undefined;
  return override === 'minutes' ? 'minutes' : 'position';
};

// The starters' price pull weight and fade, each with its Promising override.
export const PRICE_PULL_LABEL = 'Price pull';
export const PRICE_WEIGHT_LABEL = 'Price pull weight';
export const PRICE_WEIGHT_LABELS: Record<PriceWeightOverride, string> = {
  default: 'Use default',
  heavy: `Weight ${HEAVY_PRICE_WEIGHT}`,
};
export const PRICE_WEIGHT_DISABLED_TOOLTIP =
  'Turn Price pull on to choose a weight.';
export const FADE_LABEL = 'Fade';
export const FADE_LABELS: Record<FadeOverride, string> = {
  default: 'Use default',
  slow: `Fade ${SLOW_FADE}`,
  plateau: 'Last 3 flat, then halving',
};

// a select's options, in the order the labels are written
export const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({
    value,
    label: labels[value],
  }));

export const getPriceWeight = (override: PriceWeightOverride): number =>
  override === 'heavy' ? HEAVY_PRICE_WEIGHT : PRICE_WEIGHT;

export const getStarterFade = (override: FadeOverride): Fade | undefined =>
  ({ default: undefined, slow: SLOW_FADE, plateau: PLATEAU_FADE })[override];

export type BuilderSwitches = typeof DEFAULT_SWITCHES;
