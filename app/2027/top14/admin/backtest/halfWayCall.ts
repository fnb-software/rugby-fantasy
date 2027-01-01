// The "Half way" source of "Margin accuracy". Apart from margins.ts, which the
// team builder imports and which need not load the experiments.
import { getHalfWayMargins } from './experiments';
import type { MarginCall } from './margins';

// The experiments' blend for one match; null without both margins, where the
// experiments would keep the bookmaker's
export const getHalfWayCall = ({
  book,
  price,
}: Pick<MarginCall, 'book' | 'price'>): number | null =>
  book === null || price === null
    ? null
    : getHalfWayMargins({ home: book }, { home: price }).home;
