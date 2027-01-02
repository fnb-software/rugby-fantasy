import { WET_POINTS } from '../matchHints';
import { REFEREE_POINTS } from '../referees';
import type { StartsScale } from './benchStarts';
import { HEAVY_PRICE_WEIGHT, PRICE_WEIGHT } from './priceShrink';
import { PLATEAU_FADE, SLOW_FADE, type Fade } from './projectPlayer';

export type BenchStartsOverride = 'default' | 'minutes';
export type PriceWeightOverride = 'default' | 'heavy';
export type FadeOverride = 'default' | 'slow' | 'plateau';

// The starters' formula: what the team builder does by default, and the
// backtest's "Team builder". A review changes only this.
export const STARTER_FORMULA = {
  // raise it with any change here: the backtest then solves its columns again
  revision: 1,
  // the first round it is judged from and reviewed at
  reviewRound: 12,
  // home and margin modifier (venueModifier.ts)
  venue: true,
  // the starters' own: the bench's is PRICE_WEIGHT
  price: { weight: PRICE_WEIGHT },
  // outliers in a slump moved this far toward their last starts (slump.ts)
  slump: { weight: 0.75 },
  // thin records mixed with the typical score; the bench mixes the same way, so
  // its figures are in thinRecord.ts
  thin: true,
  // WET_POINTS in a wet match
  wet: true,
  // REFEREE_POINTS in a high-scoring referee's match
  referee: true,
};

// What the team builder's scoring switches are set to on opening it. Starters
// and bench players each have their own where a parameter applies to both.
// Nothing keeps a changed switch: every visit starts from these.
export const DEFAULT_SWITCHES = {
  // starters' home and margin modifier (venueModifier.ts), or none
  matchModifier: (STARTER_FORMULA.venue ? 'venue' : 'off') as 'off' | 'venue',
  // the starters' formula beside the price pull and the match modifier
  slump: !!STARTER_FORMULA.slump,
  starterThinRecords: STARTER_FORMULA.thin,
  wet: STARTER_FORMULA.wet,
  referee: STARTER_FORMULA.referee,
  // at most half a try a match counted in a bench average
  benchTryCap: true,
  // averages pulled toward what the price implies
  priceShrink: !!STARTER_FORMULA.price,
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

export const STARTER_THIN_LABEL = 'Blending for thin records';
export const WET_LABEL = `Wet (${WET_POINTS})`;
export const REFEREE_LABEL = `Referee (+${REFEREE_POINTS})`;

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
  override === 'heavy' ? HEAVY_PRICE_WEIGHT : STARTER_FORMULA.price.weight;

export const getStarterFade = (override: FadeOverride): Fade | undefined =>
  ({ default: undefined, slow: SLOW_FADE, plateau: PLATEAU_FADE })[override];

export type BuilderSwitches = typeof DEFAULT_SWITCHES;

// Display wording only: scoring continues to read STARTER_FORMULA.slump.weight.
type Fraction = { numerator: bigint; denominator: bigint };

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TEN = BigInt(10);

const SLUMP_PHRASES: Record<string, [string, string]> = {
  '1/2': ['half', 'half'],
  '3/4': ['three quarters', 'a quarter'],
};

const gcd = (a: bigint, b: bigint): bigint =>
  b === ZERO ? (a < ZERO ? -a : a) : gcd(b, a % b);

const toFraction = (value: number): Fraction => {
  const [coefficient, exponentText = '0'] = value.toString().split('e');
  const [whole, decimal = ''] = coefficient.split('.');
  let numerator = BigInt(`${whole}${decimal}`);
  let denominator = TEN ** BigInt(decimal.length);
  const exponent = BigInt(exponentText);
  if (exponent >= ZERO) numerator *= TEN ** exponent;
  else denominator *= TEN ** -exponent;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
};

const formatFraction = ({ numerator, denominator }: Fraction) =>
  denominator === ONE ? numerator.toString() : `${numerator}/${denominator}`;

export const getSlumpWeightText = (weight: number) => {
  const fraction = toFraction(weight);
  const numeric = formatFraction(fraction);
  const complement = formatFraction({
    numerator: fraction.denominator - fraction.numerator,
    denominator: fraction.denominator,
  });
  const phrases = SLUMP_PHRASES[numeric];
  return {
    fraction: numeric,
    prose: phrases?.[0] ?? numeric,
    complement: phrases?.[1] ?? complement,
  };
};

export const SLUMP_WEIGHT_TEXT = getSlumpWeightText(
  STARTER_FORMULA.slump.weight,
);
export const SLUMP_LABEL = `Slump (${SLUMP_WEIGHT_TEXT.fraction} on the last 2 starts)`;
export const SLUMP_BACKTEST_LABEL = `Slump: ${SLUMP_WEIGHT_TEXT.fraction} last 2 starts`;
