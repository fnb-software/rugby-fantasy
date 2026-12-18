// Anytime try scorer odds, copied by hand from a bookmaker's match page. Saved
// to be compared with what happened later: no score uses them.
import { matchesFullName, matchesName } from '../statsUtil';

export type TryScorer = { name: string; odds: number };
export type MatchTryOdds = { savedAt: string; players: TryScorer[] };

type Match = { clubdom: string; clubext: string; date_match: string };
type Player = { nom: string; nomcomplet: string; club: string };

// below this share of names found in the two squads, the paste is another match
const MIN_FOUND = 0.5;

// A name is the line just before a price. Whatever else the page copies along
// (headings) is skipped. "Étape 50%", which the page puts under every price, is
// dropped first: left in, it would read as the name before the next price.
export const parseTryScorers = (text: string): TryScorer[] => {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !STEP.test(line));
  const players = new Map<string, number>();
  lines.forEach((line, i) => {
    const price = lines[i + 1];
    if (!price || !PRICE.test(price) || PRICE.test(line)) return;
    // the first price wins, should a second market be pasted along
    if (!players.has(line)) {
      players.set(line, parseFloat(price.replace(',', '.')));
    }
  });
  return [...players].map(([name, odds]) => ({ name, odds }));
};

// The list as sent by the editor, names trimmed and each kept once. Null when
// any row is not a name with a price.
export const readTryScorers = (value: unknown): TryScorer[] | null => {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ROWS) {
    return null;
  }
  const players = new Map<string, number>();
  for (const row of value) {
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    const odds = row?.odds;
    const valid = typeof odds === 'number' && odds >= 1 && odds < 1000;
    if (!name || name.length > MAX_NAME || !valid) return null;
    if (!players.has(name)) players.set(name, odds);
  }
  return [...players].map(([name, odds]) => ({ name, odds }));
};

// The round's match whose two squads hold most of the names, with the names
// found in neither. Null when the paste fits no match of the round.
export const findMatch = <T extends Match>(
  scorers: TryScorer[],
  matches: T[],
  players: Player[],
): { match: T; unknown: string[] } | null => {
  let best: { match: T; unknown: string[] } | null = null;
  for (const match of matches) {
    const squad = players.filter(
      (p) => p.club === match.clubdom || p.club === match.clubext,
    );
    const unknown = scorers
      .filter((s) => !squad.some((p) => matchesFullName(p, s.name)))
      .map((s) => s.name);
    if (!best || unknown.length < best.unknown.length) {
      best = { match, unknown };
    }
  }
  if (!best || !scorers.length) return null;
  const found = scorers.length - best.unknown.length;
  return found / scorers.length >= MIN_FOUND ? best : null;
};

// The odds of a teamsheet name, among those of the player's match. `squad` is his
// club's players in the stats: the sheet's "M. Lucu" is found there first, to be
// compared with the bookmaker's whole name. Nothing when two could be meant.
export const getPlayerTryOdds = (
  sheetName: string,
  squad: { nom: string; nomcomplet: string }[],
  scorers: TryScorer[],
): number | undefined => {
  if (!sheetName.trim()) return undefined;
  const known = squad.filter((p) => matchesName(p, sheetName));
  const found = scorers.filter((s) =>
    known.length
      ? known.some((p) => matchesFullName(p, s.name))
      : matchesName({ nom: s.name, nomcomplet: s.name }, sheetName),
  );
  return found.length === 1 ? found[0]!.odds : undefined;
};

// --- helpers ---

const STEP = /^\S*tape\s*\d+\s*%$/i;
const MAX_ROWS = 200;
const MAX_NAME = 80;
const PRICE = /^\d{1,3}([.,]\d{1,2})?$/;
