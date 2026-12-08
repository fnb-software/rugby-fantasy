// A round's referees from the league's match sheets (top14.lnr.fr), read when
// the admin asks for them, one request at a time, for their own use.

const BASE = 'https://top14.lnr.fr';

type Match = { clubdom: string; clubext: string };

// The referee of each match asked for, by home club; matches without one yet are
// left out
export const fetchRoundReferees = async ({
  season,
  round,
  matches,
  getPage,
}: {
  // such as "2026-2027"
  season: string;
  round: number;
  matches: Match[];
  // resolves to the page's HTML, or throws
  getPage: (url: string) => Promise<string>;
}): Promise<Record<string, string>> => {
  const paths = parseRoundPage(
    await getPage(`${BASE}/calendrier-et-resultats/${season}/j${round}`),
    season,
    round,
  );
  if (!Object.keys(paths).length) {
    throw new Error(`Round ${round}: no match found on the league's site`);
  }
  const referees: Record<string, string> = {};
  for (const { clubdom, clubext } of matches) {
    const path = paths[`${toSlug(clubdom)}-${toSlug(clubext)}`];
    if (!path) continue;
    const referee = parseReferee(await getPage(`${BASE}${path}/compositions`));
    if (referee) referees[clubdom] = referee;
  }
  return referees;
};

// "toulouse-racing-92" -> the match sheet's path
export const parseRoundPage = (
  html: string,
  season: string,
  round: number,
): Record<string, string> =>
  Object.fromEntries(
    [
      ...html.matchAll(
        new RegExp(
          `/feuille-de-match/${season}/j${round}/\\d+-([a-z0-9-]+)`,
          'g',
        ),
      ),
    ].map(([path, name]) => [name!, path]),
  );

// the club's name as the league's addresses write it
export const toSlug = (club: string): string =>
  club === 'Stade français'
    ? 'paris'
    : club
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');

// The name in the block labelled "Arbitre Central"; null before it is announced
export const parseReferee = (html: string): string | null => {
  const found = html.match(
    /player-block__name">([^<]*)<\/p>\s*<p class="player-block__position">\s*Arbitre Central\s*</,
  );
  const name = found?.[1]
    ?.replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return name || null;
};
