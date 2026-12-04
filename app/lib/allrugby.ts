// Reads lineups, with shirt numbers, from allrugby.com pages. Deterministic
// HTML parsing, no LLM. The site's robots.txt blocks AI crawlers: this is for
// the user's own tool, one polite request at a time, under its own name.
import { matchesName } from '../2027/top14/statsUtil';
import type { Teamsheet } from '../2027/top14/teamsheets';

const BASE = 'https://www.allrugby.com';
export const CALENDAR_URL = `${BASE}/competitions/top-14/calendrier.html`;
const USER_AGENT = 'rugby-fantasy-personal-tool';
const DELAY_MS = 1500;
const FIRST_SUB_NUMBER = 16;

const CLUB_SLUGS: Record<string, string> = {
  Bayonne: 'bayonne',
  'Bordeaux-Bègles': 'bordeaux',
  Castres: 'castres',
  Clermont: 'clermont',
  'La Rochelle': 'la-rochelle',
  Lyon: 'lyon',
  Montauban: 'montauban',
  Montpellier: 'montpellier',
  Pau: 'pau',
  Perpignan: 'perpignan',
  'Racing 92': 'racing-92',
  'Stade français': 'paris',
  Toulon: 'toulon',
  Toulouse: 'toulouse',
  Vannes: 'vannes',
};

export type LineupPlayer = { number: number; name: string };

export type Fixture = { clubdom: string; clubext: string };

// Lineups of the given fixtures. `missing` lists those with no page or no
// lineup published yet.
export const fetchLineups = async (
  season: string,
  fixtures: Fixture[],
): Promise<{
  teamsheets: Record<string, Teamsheet>;
  missing: string[];
}> => {
  const calendar = await fetchPage(CALENDAR_URL);
  const teamsheets: Record<string, Teamsheet> = {};
  const missing: string[] = [];
  for (const fixture of fixtures) {
    const label = `${fixture.clubdom} - ${fixture.clubext}`;
    const url = findMatchUrl(calendar, season, fixture);
    if (!url) {
      missing.push(label);
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
    const { home, away } = parseMatchPage(await fetchPage(url));
    if (!home.length || !away.length) {
      missing.push(label);
      continue;
    }
    teamsheets[fixture.clubdom] = toTeamsheet(home);
    teamsheets[fixture.clubext] = toTeamsheet(away);
  }
  return { teamsheets, missing };
};

// season looks like "2026-2027"
export const findMatchUrl = (
  calendarHtml: string,
  season: string,
  { clubdom, clubext }: Fixture,
): string | null => {
  const home = CLUB_SLUGS[clubdom];
  const away = CLUB_SLUGS[clubext];
  if (!home || !away) return null;
  const path = calendarHtml.match(
    new RegExp(`/saison-${season}/matchs/${home}-${away}-\\d+\\.html`),
  )?.[0];
  return path ? `${BASE}${path}` : null;
};

// The lineup table has one row per shirt number: home name, number, away name
export const parseMatchPage = (
  html: string,
): { home: LineupPlayer[]; away: LineupPlayer[] } => {
  const home: LineupPlayer[] = [];
  const away: LineupPlayer[] = [];
  for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(
      (m) => m[1]!,
    );
    const i = cells.findIndex(
      (cell, index) =>
        /^\s*([1-9]|1\d|2[0-3])\s*$/.test(cell) &&
        [cells[index - 1], cells[index + 1]].some(getPlayerName),
    );
    if (i < 0) continue;
    const number = parseInt(cells[i]!);
    for (const [side, cell] of [
      [home, cells[i - 1]],
      [away, cells[i + 1]],
    ] as const) {
      const name = getPlayerName(cell);
      if (name) side.push({ number, name });
    }
  }
  return { home, away };
};

// "Rob DU PREEZ" -> "R. DU PREEZ", the form rosters use
export const toInitialForm = (name: string): string => {
  const words = name.split(' ');
  const surnameStart = words.findIndex(
    // capitals mark the surname, "McFARLAND" included
    (word, i) => i > 0 && (word.match(/\p{Lu}/gu)?.length ?? 0) >= 2,
  );
  return surnameStart < 0
    ? name
    : `${words[0]![0]}. ${words.slice(surnameStart).join(' ')}`;
};

export const matchesLineupName = (
  player: { nom: string; nomcomplet: string },
  name: string,
): boolean =>
  matchesName(player, name) || matchesName(player, toInitialForm(name));

// --- helpers ---

const fetchPage = async (url: string): Promise<string> => {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`allrugby HTTP ${res.status} for ${url}`);
  return res.text();
};

const getPlayerName = (cell: string | undefined): string | null => {
  const title = cell?.match(
    /href="\/joueurs\/[^"]*"[^>]*title="([^"]+)"/,
  )?.[1];
  return title
    ? title
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .trim()
    : null;
};

const toTeamsheet = (players: LineupPlayer[]): Teamsheet => ({
  starters: players.filter((p) => p.number < FIRST_SUB_NUMBER),
  subs: players.filter((p) => p.number >= FIRST_SUB_NUMBER),
});
