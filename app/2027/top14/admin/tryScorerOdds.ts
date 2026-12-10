// Anytime try scorer odds, copied by hand from a bookmaker's match page. Saved
// to be compared with what happened later: no score uses them.
import { matchesFullName } from '../statsUtil';

export type TryScorer = { name: string; odds: number };
export type MatchTryOdds = { savedAt: string; players: TryScorer[] };

type Match = { clubdom: string; clubext: string; date_match: string };
type Player = { nom: string; nomcomplet: string; club: string };

// below this share of names found in the two squads, the paste is another match
const MIN_FOUND = 0.5;

// A name is the line just before a price. Whatever else the page copies along
// ("Étape 0%", headings) is skipped.
export const parseTryScorers = (text: string): TryScorer[] => {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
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

// --- helpers ---

const PRICE = /^\d{1,3}([.,]\d{1,2})?$/;
