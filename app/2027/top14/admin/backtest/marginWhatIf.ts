// What the team builder would have scored with better margins: those of a margin
// source (the bookmakers' by default) moved toward the real results. Hindsight,
// so only a measure of what margin accuracy is worth.
import type { Margins, Match } from './backtest';

// Real margins by club, or null while a match of the round has no result
export const getResultMargins = (matches: Match[]): Margins | null => {
  const margins: Margins = {};
  for (const m of matches) {
    const home = parseInt(String(m.but_dom));
    const away = parseInt(String(m.but_ext));
    if (Number.isNaN(home) || Number.isNaN(away)) return null;
    margins[m.clubdom] = home - away;
    margins[m.clubext] = away - home;
  }
  return matches.length ? margins : null;
};

// share 0 is the source's margin, 1 the real one
export const moveMargins = (
  margins: Margins,
  results: Margins,
  share: number,
): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => [
      club,
      margin + share * ((results[club] ?? margin) - margin),
    ]),
  );

// Average gap per match, in points
export const getMarginGap = (
  matches: Match[],
  a: Margins,
  b: Margins,
): number | undefined => {
  const gaps = matches.map((m) => Math.abs(a[m.clubdom] - b[m.clubdom]));
  return gaps.length
    ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length
    : undefined;
};
