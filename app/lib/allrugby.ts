// Reads lineups, with shirt numbers, from allrugby.com pages. Deterministic
// HTML parsing, no LLM. The site's robots.txt blocks AI crawlers: this is for
// the user's own tool, one polite request at a time, under its own name.
import { matchesName } from '../2027/top14/statsUtil';
import type { Teamsheet } from '../2027/top14/teamsheets';
import type { MatchInfo } from '../2027/top14/weather';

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
  // a past season has its own, such as /competitions/top-14-2026/
  calendarUrl: string = CALENDAR_URL,
  // already read, when asking for several rounds
  calendarHtml?: string,
): Promise<{
  teamsheets: Record<string, Teamsheet>;
  missing: string[];
  // stadium and kick-off by home club, lineup published or not
  info: Record<string, MatchInfo>;
}> => {
  const info: Record<string, MatchInfo> = {};
  const calendar = calendarHtml ?? (await fetchCalendar(calendarUrl));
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
    const page = await fetchPage(url);
    const matchInfo = parseMatchInfo(page);
    if (matchInfo) info[fixture.clubdom] = matchInfo;
    const { home, away } = parseMatchPage(page);
    if (!home.length || !away.length) {
      missing.push(label);
      continue;
    }
    teamsheets[fixture.clubdom] = toTeamsheet(home);
    teamsheets[fixture.clubext] = toTeamsheet(away);
  }
  return { teamsheets, missing, info };
};

export const fetchCalendar = (url: string = CALENDAR_URL): Promise<string> =>
  fetchPage(url);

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

// The header of a match page: "Date : samedi 5 septembre 2026 Coup d'envoi :
// 19h05 Stade : Stade Jean Dauger", times being French. Null without either.
export const parseMatchInfo = (html: string): MatchInfo | null => {
  const field = (label: string) =>
    html
      .match(
        new RegExp(`<strong>\\s*${label}\\s*:\\s*</strong>([^<]*)`, 'i'),
      )?.[1]
      ?.replace(/&#0?39;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  const stadium = field('Stade') || undefined;
  const kickOff = toKickOff(field('Date'), field("Coup d(?:'|&#0?39;)envoi"));
  return stadium || kickOff ? { stadium, kickOff } : null;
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
  matchesName(player, name) ||
  matchesName(player, toInitialForm(name)) ||
  hasSameWords(player, name);

// A compound surname the site writes the other way round: "Roméo MARTIN-BONNARD"
// for "Romeo Bonnard Martin", or just "MARTIN-BONNARD". Two words or more, all
// found in the player's full name (the caller looks within one club).
const hasSameWords = (player: { nomcomplet: string }, name: string): boolean => {
  const words = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/'/g, '')
      .split(/[\s-]+/)
      .filter(Boolean);
  const wanted = words(name);
  const full = words(player.nomcomplet);
  return wanted.length >= 2 && wanted.every((w) => full.includes(w));
};

// --- helpers ---

const MONTHS = [
  'janv',
  'f(?:é|&eacute;)vr',
  'mars',
  'avril',
  'mai',
  'juin',
  'juil',
  'ao(?:û|&ucirc;)t',
  'sept',
  'octo',
  'nove',
  'd(?:é|&eacute;)ce',
];

const toKickOff = (date?: string, time?: string): string | undefined => {
  const day = date?.match(/(\d{1,2})(?:er)?\s+(\S+)\s+(\d{4})/);
  const clock = time?.match(/^(\d{1,2})\s*h\s*(\d{2})?/);
  if (!day || !clock) return undefined;
  const month = MONTHS.findIndex((m) => new RegExp(`^${m}`, 'i').test(day[2]!));
  if (month < 0) return undefined;
  return parisToUtc(
    Date.UTC(
      Number(day[3]),
      month,
      Number(day[1]),
      Number(clock[1]),
      Number(clock[2] ?? 0),
    ),
  ).toISOString();
};

// `wallClock` is a French date and time written as if it were UTC
const parisToUtc = (wallClock: number): Date => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Paris',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
      .formatToParts(new Date(wallClock))
      .map((p) => [p.type, Number(p.value)]),
  );
  const offset =
    Date.UTC(
      parts.year!,
      parts.month! - 1,
      parts.day,
      parts.hour,
      parts.minute,
    ) - wallClock;
  return new Date(wallClock - offset);
};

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
