// Reads rugbyrama's weekly "compositions probables" from what the admin pastes:
// the article's text, or its page source. Each match has a title "X - Y", then
// for each side, home first, a line "Le XV de départ probable : 15. A ; 14. B ou
// C, …" followed by a line "Remplaçants : 16. D, …". Some articles also name the
// club: "Le XV de départ probable de X : …".

export type ProbableEntry = { name: string; uncertain: boolean };
export type ProbableSheet = { starters: ProbableEntry[]; subs: ProbableEntry[] };

// Shirt numbers only order the players: a probable sheet is saved without them,
// which is how the app tells it from a published one.
export const parseProbableLineups = (
  pasted: string,
  // the clubs of the round, match by match: home then away
  clubs: string[],
): {
  teamsheets: Record<string, ProbableSheet>;
  // clubs with no line-up in the text
  missing: string[];
  warnings: string[];
  // whether the article's match titles are this round's: every round has the
  // same clubs, so an older article would otherwise read like this one
  round: 'same' | 'other' | 'unknown';
} => {
  const lines = toLines(pasted);
  const teamsheets: Record<string, ProbableSheet> = {};
  const warnings: string[] = [];
  // the club whose substitutes may come next
  let current: string | undefined;
  // the sides of the latest match title still without a line-up
  let awaited: string[] = [];
  for (const [i, line] of lines.entries()) {
    const sides = readTitle(line, clubs);
    if (sides) {
      awaited = sides;
      current = undefined;
      continue;
    }
    const [label, ...rest] = line.split(':');
    if (!rest.length) continue;
    // the list is on the same line, or on the next when the copy broke it
    const list = rest.join(':').trim() || (lines[i + 1] ?? '');
    const heading = simplify(label!);
    if (heading.includes('probable')) {
      current =
        clubs.find((club) => namesOf(club).some((n) => heading.endsWith(n))) ??
        // no club named: the sides of the title, in turn
        (heading.endsWith('probable') ? awaited[0] : undefined);
      if (!current) continue;
      awaited = awaited.filter((club) => club !== current);
      const starters = parsePlayers(list);
      teamsheets[current] = { starters: starters.entries, subs: [] };
      if (starters.shirts !== 15) {
        warnings.push(`${current}: ${starters.shirts} starters`);
      }
    } else if (heading.startsWith('remplacants') && current) {
      const subs = parsePlayers(list);
      teamsheets[current]!.subs = subs.entries;
      if (subs.shirts !== 8) {
        warnings.push(`${current}: ${subs.shirts} substitutes`);
      }
      current = undefined;
    }
  }
  return {
    teamsheets,
    missing: clubs.filter((club) => !teamsheets[club]),
    warnings,
    round: getRound(lines, clubs),
  };
};

// The newest first of the "compositions probables" articles a page links to
export const findProbableArticles = (html: string): string[] => {
  const links = html.matchAll(
    /href="(?:https:\/\/www\.rugbyrama\.fr)?(\/(\d{4}\/\d{2}\/\d{2})\/[^"?#]*compo(?:sition)?s?-probables[^"?#]*?-(\d+)\.php)/g,
  );
  const articles = new Map(
    [...links].map(([, path, date, id]) => [
      `https://www.rugbyrama.fr${path}`,
      `${date} ${id!.padStart(12, '0')}`,
    ]),
  );
  return [...articles]
    .sort(([, a], [, b]) => b.localeCompare(a))
    .map(([url]) => url);
};

// the only site the server reads for this
export const isRugbyramaUrl = (text: string): boolean => {
  try {
    const { protocol, hostname } = new URL(text);
    return protocol === 'https:' && hostname === 'www.rugbyrama.fr';
  } catch {
    return false;
  }
};

// --- helpers ---

// the names some titles and headings use, both simplified
const ALIASES: Record<string, string> = {
  paris: 'stade francais',
  ubb: 'bordeaux begles',
  bordeaux: 'bordeaux begles',
};

// a club's simplified name and its aliases
const namesOf = (club: string): string[] => {
  const name = simplify(club);
  return [name, ...Object.keys(ALIASES).filter((a) => ALIASES[a] === name)];
};

// the two clubs of a match title such as "Pau - Toulon", home first
const readTitle = (line: string, clubs: string[]): string[] | undefined => {
  const sides = line.split(/\s+[-–—]\s+/).flatMap((side) => {
    const name = simplify(side);
    return clubs.filter((club) => simplify(club) === (ALIASES[name] ?? name));
  });
  return sides.length === 2 ? sides : undefined;
};

// from the match titles
const getRound = (
  lines: string[],
  clubs: string[],
): 'same' | 'other' | 'unknown' => {
  const titles = lines.flatMap((line) => {
    const sides = readTitle(line, clubs);
    return sides ? [sides.join('|')] : [];
  });
  if (!titles.length) return 'unknown';
  const fixtures = clubs.flatMap((home, i) =>
    i % 2 ? [] : [`${home}|${clubs[i + 1]}`],
  );
  return titles.every((title) => fixtures.includes(title)) ? 'same' : 'other';
};

const toLines = (pasted: string): string[] => {
  // the page source also holds the article as one JSON string
  const body = pasted.match(/"articleBody"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1];
  const text: string = body ? JSON.parse(body) : pasted;
  return (
    text
      .replace(/&rsquo;|&#0?39;|&apos;|’/g, "'")
      .replace(/&nbsp;|&#8197;/g, ' ')
      .replace(/&amp;/g, '&')
      // the article uses several widths of space
      .replace(/[  -  ]/g, ' ')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  );
};

const simplify = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// "15. A ; 14.B ou C, 1. D (cap.)." -> A, B?, C?, D ordered by shirt, and how
// many shirts were listed
const parsePlayers = (
  list: string,
): { entries: ProbableEntry[]; shirts: number } => {
  const shirts = list
    // a shirt number starts each player
    .split(/(?<![\p{L}\d])(\d{1,2})\s*\./u)
    .slice(1)
    .reduce<{ number: number; text: string }[]>((all, part, i, parts) => {
      if (i % 2 === 0) all.push({ number: Number(part), text: parts[i + 1]! });
      return all;
    }, [])
    .sort((a, b) => a.number - b.number);
  const entries = shirts.flatMap(({ text }) => {
    const names = text
      .replace(/\(\s*cap\.?\s*\)/gi, ' ')
      .split(/(?<![\p{L}])ou(?![\p{L}])/u)
      .map(toName)
      .filter(Boolean);
    return names.map((name) => ({ name, uncertain: names.length > 1 }));
  });
  return { entries, shirts: shirts.length };
};

const toName = (text: string): string =>
  text
    .replace(/^[\s,;:.]+|[\s,;:.]+$/g, '')
    // "J.Doe" -> "J. Doe", the form names are matched on
    .replace(/(?<![\p{L}])(\p{Lu}\p{Ll}?)\.(?=\p{L})/gu, '$1. ')
    .replace(/\s+/g, ' ')
    // "Mc Farland" is one name
    .replace(/(?<![\p{L}])Mc (?=\p{Lu})/gu, 'Mc');
