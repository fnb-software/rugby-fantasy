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

// why a match has no margin
export type OddsGap =
  | 'noHandicap'
  | 'afterDeadline'
  | 'oneSided'
  | 'roundStarted';
export type MissingOdds = { match: string; reason: OddsGap };

// OddsPapi defines no full-time rugby handicap beyond this, so a margin at it
// means this much or more. Raise it if OddsPapi adds higher handicaps.
export const MARGIN_LIMIT = 24.5;

// The margin boxes take whole points. Halves round away from zero, so a home and
// an away favourite are treated alike.
export const toWholeMargin = (margin: number): number =>
  Math.sign(margin) * Math.round(Math.abs(margin)) || 0;

export const formatMargin = (margin: number): string => {
  const rounded = Math.round(margin * 10) / 10;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
};

export const formatBookmakerMargin = (margin: number): string =>
  Math.abs(margin) === MARGIN_LIMIT
    ? `${formatMargin(margin)} or\u00a0more` // wraps as one on a fixture card
    : formatMargin(margin);
