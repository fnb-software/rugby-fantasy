// Matches played outside the Top 14 (European cups and internationals), and each
// player's minutes in the weeks before a round. Pure: the reading of the sites
// is in app/lib/outsideImport.ts.
import { matchesFullName } from './statsUtil';

export type Appearance = {
  // yyyy-mm-dd
  date: string;
  name: string;
  // the club's name on the European site; none for a test, whose club is unknown
  team?: string;
  minutes: number;
};

export type Outside = {
  // when "Import matches" last ran (ISO date and time)
  importedAt?: string;
  // by the European match's id, and by Wikipedia page
  europe: Record<string, Appearance[]>;
  tests: Record<string, Appearance[]>;
};

export const NO_OUTSIDE: Outside = { europe: {}, tests: {} };

export const RECENT_DAYS = 28;

// The European site's list of matches: the lineup pages of those already played
export const readPlayedMatches = (
  sitemap: string,
  now: Date,
): { id: string; url: string }[] =>
  [
    ...sitemap.matchAll(
      /<loc>(https:\/\/www\.epcrugby\.com\/[a-z-]+\/matches\/(\d+)\/lineups)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g,
    ),
  ]
    // the date given is the kick-off
    .filter((m) => Date.parse(m[3]!) < now.getTime() - MATCH_MS)
    .map((m) => ({ id: m[2]!, url: m[1]! }));

// Who played in a European match, from its lineup page. Null before the final
// whistle, or if the page holds no minutes, so that it is read again.
export const parseEuropeanMatch = (html: string): Appearance[] | null => {
  const json = html.match(
    /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!json) return null;
  // a flat list in which objects and lists refer to their values by position
  const data: any[] = JSON.parse(json);
  const at = (i: unknown): any => (typeof i === 'number' ? data[i] : undefined);
  // the page also holds summaries of the match, without players
  const fixture = data.find(
    (v) =>
      v &&
      typeof v === 'object' &&
      'date' in v &&
      'status' in v &&
      at(at(v.homeTeam)?.players)?.length,
  );
  if (!fixture || at(fixture.status) !== 'result') return null;
  const date = String(at(fixture.date)).slice(0, 10);
  const played = [fixture.homeTeam, fixture.awayTeam].flatMap((side) => {
    const team = at(side);
    return (at(team?.players) ?? []).flatMap((i: number) => {
      const player = at(i);
      const minutes = Number(at(at(player?.stats)?.minutesPlayedTotal)) || 0;
      return minutes > 0
        ? [
            {
              date,
              name: `${at(player.firstName)} ${at(player.lastName)}`,
              team: String(at(team.name)),
              minutes,
            },
          ]
        : [];
    });
  });
  return played.length ? played : null;
};

// Who played in each match of a Wikipedia page: the lineup rows that follow a
// "rugbybox", whose date they take
export const parseTestLineups = (wikitext: string): Appearance[] =>
  wikitext
    .split(/\{\{\s*rugbybox/i)
    .slice(1)
    .flatMap((block) => {
      const date = readDate(block.match(/^\s*\|\s*date\s*=(.*)$/m)?.[1] ?? '');
      if (!date) return [];
      return block.split('\n').flatMap((line) => {
        const row = line
          .trim()
          .match(/^\|\s*[A-Z0-9]{1,3}\s*\|\|\s*'''\s*(\d+)\s*'''\s*\|\|(.*)$/);
        if (!row) return [];
        const rest = row[2]!;
        const name =
          rest.match(/\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/)?.[1] ??
          rest.replace(/\{\{.*?\}\}|\|.*/g, '').trim();
        const on = rest.match(/\{\{\s*sub ?on\s*\|\s*(\d+)/i)?.[1];
        const off = rest.match(/\{\{\s*sub ?off\s*\|\s*(\d+)/i)?.[1];
        const from = Number(row[1]) <= 15 ? 0 : on ? Number(on) : null;
        // a replacement who stayed on the bench
        if (from === null || !name) return [];
        const to = off && Number(off) > from ? Number(off) : MATCH_MINUTES;
        const minutes = Math.max(1, Math.min(MATCH_MINUTES, to) - from);
        return [{ date, name, minutes }];
      });
    });

// Minutes each player played in the RECENT_DAYS before their club's match of
// `round`: Top 14, Europe and internationals. By player id.
export const getRecentMinutes = ({
  players,
  fixtures,
  round,
  outside,
}: {
  players: any[];
  fixtures: Record<
    number,
    { clubdom: string; clubext: string; date_match: string }[]
  >;
  round: number;
  outside: Outside;
}): Record<number, number> => {
  const dateOf = (n: number, club: string) =>
    fixtures[n]?.find((m) => m.clubdom === club || m.clubext === club)
      ?.date_match;
  const elsewhere = getOutsideByPlayer(players, outside);
  return Object.fromEntries(
    players.flatMap((p) => {
      const date = dateOf(round, p.club);
      if (!date) return [];
      const day = Date.parse(date.slice(0, 10));
      const isRecent = (played: string) => {
        const ago = (day - Date.parse(played.slice(0, 10))) / DAY_MS;
        return ago > 0 && ago <= RECENT_DAYS;
      };
      const league = (p.stats?.detail ?? []).flatMap((g: any) => {
        const played = g.numero < round && dateOf(g.numero, p.club);
        return played && g.minutes > 0
          ? [{ date: played, minutes: g.minutes }]
          : [];
      });
      const minutes = [...league, ...(elsewhere.get(p.id) ?? [])]
        .filter((a) => isRecent(a.date))
        .reduce((sum, a) => sum + a.minutes, 0);
      return [[p.id, minutes]];
    }),
  );
};

// A name found at no player, or at several, is left out
export const getOutsideByPlayer = (
  players: any[],
  outside: Outside,
): Map<number, Appearance[]> => {
  const found = new Map<string, any>();
  const find = ({ name, team }: Appearance) => {
    const key = `${team ?? ''}:${name}`;
    if (!found.has(key)) {
      const club = team && CLUBS.find(([pattern]) => pattern.test(team))?.[1];
      // a European side that is no Top 14 club
      const squad = !team ? players : players.filter((p) => p.club === club);
      const matches = squad.filter((p) => matchesFullName(p, name));
      found.set(key, matches.length === 1 ? matches[0] : null);
    }
    return found.get(key);
  };
  const byPlayer = new Map<number, Appearance[]>();
  for (const list of [
    ...Object.values(outside.europe),
    ...Object.values(outside.tests),
  ]) {
    for (const appearance of list) {
      const player = find(appearance);
      if (!player) continue;
      byPlayer.set(player.id, [...(byPlayer.get(player.id) ?? []), appearance]);
    }
  }
  return byPlayer;
};

// --- helpers ---

const DAY_MS = 24 * 3600 * 1000;
// a match is surely over this long after its kick-off
const MATCH_MS = 3 * 3600 * 1000;
const MATCH_MINUTES = 80;

const CLUBS: [RegExp, string][] = [
  [/toulousain|^toulouse/i, 'Toulouse'],
  [/bordeaux/i, 'Bordeaux-Bègles'],
  [/rochel/i, 'La Rochelle'],
  [/toulon/i, 'Toulon'],
  [/clermont/i, 'Clermont'],
  [/castres/i, 'Castres'],
  [/bayonn/i, 'Bayonne'],
  [/racing 92/i, 'Racing 92'],
  [/\bpau|paloise/i, 'Pau'],
  [/lyon|^lou\b/i, 'Lyon'],
  [/montpellier/i, 'Montpellier'],
  [/vannes|vannetais/i, 'Vannes'],
  [/perpignan|usap/i, 'Perpignan'],
  [/stade fran/i, 'Stade français'],
];

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

// "6 November 2026" or {{start date|2026|11|6}}, as yyyy-mm-dd
const readDate = (value: string): string | null => {
  const iso = (year: string, month: number, day: string) =>
    `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const template = value.match(/start date\|(\d{4})\|(\d+)\|(\d+)/i);
  if (template) return iso(template[1]!, Number(template[2]), template[3]!);
  const written = value.match(/(\d{1,2}) ([A-Za-z]+) (\d{4})/);
  const month = written ? MONTHS.indexOf(written[2]!.toLowerCase()) + 1 : 0;
  return month ? iso(written![3]!, month, written![1]!) : null;
};
