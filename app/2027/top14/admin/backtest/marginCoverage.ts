import type { MarginCall } from './margins';

export type MarginSource = {
  label: string;
  margin: (call: MarginCall) => number | null;
  // You is manual and keeps its own coverage; the others are automatic.
  manual?: boolean;
};

// The manual source is excluded from the shared automatic-source intersection.
export const getMarginCoverage = <T extends MarginCall>(
  calls: T[],
  sources: MarginSource[],
  sameMatches: boolean,
) => {
  const automatic = sources.filter(({ manual }) => !manual);
  const shared = (call: T) =>
    !sameMatches || automatic.every(({ margin }) => margin(call) !== null);
  return {
    shared: calls.filter(shared),
    covered: (source: MarginSource) =>
      calls.filter(
        (call) =>
          source.margin(call) !== null &&
          (source.manual || shared(call)),
      ),
  };
};
