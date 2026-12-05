// Bookmakers' handicaps as predicted margins, from the home side's view.
// Safe to import from client components.

export type FixtureOdds = {
  // middle value of the bookmakers below
  margin: number;
  books: Record<string, number>;
  fetchedAt: string;
};

// keyed by home club
export type RoundOdds = Record<string, FixtureOdds>;

// The margin boxes take whole points. Halves round away from zero, so a home and
// an away favourite are treated alike.
export const toWholeMargin = (margin: number): number =>
  Math.sign(margin) * Math.round(Math.abs(margin)) || 0;

export const formatMargin = (margin: number): string => {
  const rounded = Math.round(margin * 10) / 10;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
};
