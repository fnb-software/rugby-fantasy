// Reads what was played outside the Top 14: the European organiser's match pages
// and Wikipedia's international lineups. One request at a time, for the user's
// own use.
import {
  parseEuropeanMatch,
  parseTestLineups,
  readPlayedMatches,
  type Outside,
} from '../2027/top14/outside';

const SITEMAP = 'https://www.epcrugby.com/matches-sitemap.xml';
// TODO dynamic year. A page not written yet is skipped.
const TEST_PAGES = [
  '2026 World Rugby Pacific Nations Cup',
  '2026 Nations Championship Southern Hemisphere Series',
  '2026 Nations Championship Northern Hemisphere Series',
  '2026 Nations Championship Finals',
  '2027 Six Nations Championship',
];

export type ImportResult = {
  outside: Outside;
  // European matches read this time, and those still to read
  read: number;
  left: number;
  failed: string[];
};

// Adds the European matches not saved yet, until `until`, and reads every
// international page again.
export const importOutside = async ({
  saved,
  getPage,
  now = new Date(),
  until = Infinity,
}: {
  saved: Outside;
  // null for a page that does not exist
  getPage: (url: string) => Promise<string | null>;
  now?: Date;
  until?: number;
}): Promise<ImportResult> => {
  const outside: Outside = {
    europe: { ...saved.europe },
    tests: { ...saved.tests },
  };
  const failed: string[] = [];

  for (const title of TEST_PAGES) {
    const url = `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(
      title,
    )}&action=raw`;
    const text = await getPage(url).catch(() => {
      failed.push(title);
      return null;
    });
    const played = text ? parseTestLineups(text) : [];
    if (played.length) outside.tests[title] = played;
  }

  const sitemap = await getPage(SITEMAP);
  if (!sitemap) throw new Error('No list of European matches');
  const wanted = readPlayedMatches(sitemap, now).filter(
    (m) => !outside.europe[m.id],
  );
  let read = 0;
  let tried = 0;
  for (const { id, url } of wanted) {
    if (Date.now() >= until) break;
    tried += 1;
    const html = await getPage(url).catch(() => null);
    const played = html ? parseEuropeanMatch(html) : null;
    if (played) {
      outside.europe[id] = played;
      read += 1;
    } else {
      failed.push(`match ${id}`);
    }
  }
  return { outside, read, left: wanted.length - tried, failed };
};
