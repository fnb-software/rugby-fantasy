// Reads Top 14 handicaps from the OddsPapi API (ODDSPAPI_KEY).
// Free plan: 250 requests a month; odds of finished matches cost none. The key
// travels in the URL, so URLs must never reach logs or error messages.
import type { FixtureOdds, RoundOdds } from '../2027/top14/bookmakerOdds';

const BASE = 'https://api.oddspapi.io/v4';
const USER_AGENT = 'rugby-fantasy-personal-tool';
const TOP14_TOURNAMENT_ID = 420;
const RUGBY_SPORT_ID = 26;
const STATUS_FINISHED = 2;
const BOOKMAKERS = ['pinnacle+30', 'bet365', '1xbet'];
// a line whose two prices imply chances further apart than this is not the
// bookmaker's expected margin: the real one is missing
const MAX_IMBALANCE = 0.2;
const SAME_FIXTURE_MS = 3 * 24 * 3600 * 1000;
// minimum wait between calls to one endpoint
const DELAY_MS = 1100;
const HISTORY_DELAY_MS = 5200;

const CLUB_BY_PARTICIPANT: Record<number, string> = {
  4217: 'Toulouse',
  4220: 'Perpignan',
  5748: 'Bayonne',
  5752: 'Castres',
  5753: 'Clermont',
  5754: 'Montpellier',
  5758: 'Stade français',
  5760: 'Toulon',
  36538: 'Racing 92',
  43847: 'La Rochelle',
  52812: 'Lyon',
  52813: 'Bordeaux-Bègles',
  78973: 'Pau',
  275029: 'Vannes',
};

export type OddsMatch = {
  clubdom: string;
  clubext: string;
  date_match: string;
};

type ApiFixture = {
  fixtureId: string;
  participant1Id: number;
  participant2Id: number;
  startTime: string;
};

// A price is a single object before the match, a list of changes in history
type ApiPrice = { price: number; active: boolean; createdAt?: string };
export type ApiMarkets = Record<
  string,
  {
    marketActive?: boolean;
    outcomes: Record<string, { players?: Record<string, ApiPrice | ApiPrice[]> }>;
  }
>;

export type ApiMarketDefinition = {
  marketId: number;
  sportId: number;
  marketType: string;
  period: string;
  handicap: number;
  outcomes: { outcomeId: number; outcomeName: string }[];
};

// marketId -> home handicap and its two outcomes, home first
export type HandicapLines = Map<
  string,
  { handicap: number; outcomeIds: [string, string] }
>;

// Fetches what is missing for one round. Once the round has started, saved
// values are kept: they are what could be known at the deadline.
export const fetchRoundOdds = async (
  matches: OddsMatch[],
  saved: RoundOdds,
  now = new Date(),
): Promise<{ odds: RoundOdds; missing: string[]; noOdds: string[] }> => {
  const deadline = getDeadline(matches);
  const started = now.toISOString() >= deadline;
  const wanted = matches.filter((m) => !started || !saved[m.clubdom]);
  const odds: RoundOdds = { ...saved };
  // bookmakers that gave no margin for any match asked about
  let noOdds: string[] = [];
  if (wanted.length) {
    const lines = getHandicapLines(await get('markets', {}, DELAY_MS));
    const upcoming = wanted.filter((m) => new Date(m.date_match) > now);
    const played = wanted.filter((m) => new Date(m.date_match) <= now);
    const books: Record<string, Record<string, number>> = {};
    const add = (match: OddsMatch, book: string, markets?: ApiMarkets) => {
      const margin = markets && getBookmakerMargin(markets, lines, deadline);
      if (typeof margin === 'number') {
        (books[match.clubdom] ??= {})[book] = margin;
      }
    };

    if (upcoming.length) {
      for (const book of BOOKMAKERS) {
        const fixtures: (ApiFixture & {
          bookmakerOdds?: Record<string, { markets: ApiMarkets }>;
        })[] = await get(
          'odds-by-tournaments',
          { tournamentIds: String(TOP14_TOURNAMENT_ID), bookmaker: book },
          DELAY_MS,
          // a bookmaker with no Top 14 match yet: the others may have some
          [],
        );
        for (const match of upcoming) {
          const found = findFixture(fixtures, match);
          add(match, book, found?.bookmakerOdds?.[book]?.markets);
        }
      }
    }

    if (played.length) {
      const fixtures: ApiFixture[] = await get(
        'fixtures',
        {
          tournamentId: String(TOP14_TOURNAMENT_ID),
          statusId: String(STATUS_FINISHED),
        },
        DELAY_MS,
      );
      for (const match of played) {
        const found = findFixture(fixtures, match);
        if (!found) continue;
        const history: {
          bookmakers?: Record<string, { markets: ApiMarkets }>;
        } = await get(
          'historical-odds',
          { fixtureId: found.fixtureId, bookmakers: BOOKMAKERS.join(',') },
          HISTORY_DELAY_MS,
        );
        for (const book of BOOKMAKERS) {
          add(match, book, history.bookmakers?.[book]?.markets);
        }
      }
    }

    noOdds = BOOKMAKERS.filter(
      (book) => !Object.values(books).some((byBook) => book in byBook),
    );
    for (const [home, byBook] of Object.entries(books)) {
      odds[home] = toFixtureOdds(byBook, now);
    }
  }
  return {
    odds,
    missing: matches
      .filter((m) => !odds[m.clubdom])
      .map((m) => `${m.clubdom} - ${m.clubext}`),
    noOdds,
  };
};

// The round's first kickoff
export const getDeadline = (matches: OddsMatch[]): string =>
  matches.map((m) => new Date(m.date_match).toISOString()).sort()[0]!;

// Same two clubs, same way round, around the same date
export const findFixture = <T extends ApiFixture>(
  fixtures: T[],
  match: OddsMatch,
): T | undefined =>
  fixtures.find(
    (f) =>
      CLUB_BY_PARTICIPANT[f.participant1Id] === match.clubdom &&
      CLUB_BY_PARTICIPANT[f.participant2Id] === match.clubext &&
      Math.abs(Date.parse(f.startTime) - Date.parse(match.date_match)) <
        SAME_FIXTURE_MS,
  );

export const getHandicapLines = (
  definitions: ApiMarketDefinition[],
): HandicapLines =>
  new Map(
    definitions
      .filter(
        (d) =>
          d.sportId === RUGBY_SPORT_ID &&
          d.marketType === 'spreads' &&
          d.period === 'fulltime',
      )
      .flatMap((d) => {
        const id = (name: string) =>
          d.outcomes.find((o) => o.outcomeName === name)?.outcomeId;
        const home = id('1');
        const away = id('2');
        if (home === undefined || away === undefined) return [];
        return [
          [
            String(d.marketId),
            {
              handicap: d.handicap,
              outcomeIds: [String(home), String(away)] as [string, string],
            },
          ],
        ];
      }),
  );

// A bookmaker offers many handicaps. The one priced closest to even is its
// expected margin: a home handicap of -4.5 means home by 4.5.
export const getBookmakerMargin = (
  markets: ApiMarkets,
  lines: HandicapLines,
  asOf: string,
): number | null => {
  let best: { imbalance: number; margin: number } | null = null;
  for (const [marketId, market] of Object.entries(markets)) {
    const line = lines.get(marketId);
    if (!line || market.marketActive === false) continue;
    const [home, away] = line.outcomeIds.map((id) =>
      getPrice(market.outcomes[id]?.players?.['0'], asOf),
    );
    if (!home || !away) continue;
    const imbalance = Math.abs(1 / home - 1 / away);
    if (!best || imbalance < best.imbalance) {
      best = { imbalance, margin: 0 - line.handicap };
    }
  }
  return best && best.imbalance < MAX_IMBALANCE ? best.margin : null;
};

export const toFixtureOdds = (
  books: Record<string, number>,
  now: Date,
): FixtureOdds => {
  const sorted = Object.values(books).sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return {
    margin:
      (sorted[Math.floor(middle)]! + sorted[Math.ceil(middle)]!) / 2,
    books,
    fetchedAt: now.toISOString(),
  };
};

// --- helpers ---

// The current price, or for history the last change before `asOf`
const getPrice = (
  entry: ApiPrice | ApiPrice[] | undefined,
  asOf: string,
): number | null => {
  const latest = Array.isArray(entry)
    ? entry
        .filter((e) => Date.parse(e.createdAt!) < Date.parse(asOf))
        .sort((a, b) => Date.parse(a.createdAt!) - Date.parse(b.createdAt!))
        .at(-1)
    : entry;
  return latest?.active ? latest.price : null;
};

const get = async (
  endpoint: string,
  params: Record<string, string>,
  delayMs: number,
  ifNoFixtures?: unknown,
): Promise<any> => {
  const apiKey = process.env.ODDSPAPI_KEY;
  if (!apiKey) throw new Error('ODDSPAPI_KEY is not set');
  const url = `${BASE}/${endpoint}?${new URLSearchParams({ ...params, apiKey })}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    cache: 'no-store',
  }).catch(() => null);
  const body = await res?.json().catch(() => null);
  const noFixtures =
    ifNoFixtures !== undefined && body?.error?.code === 'FIXTURE_NOT_FOUND';
  if (!res?.ok && !noFixtures) {
    throw new Error(
      `OddsPapi ${endpoint}: ${res ? `HTTP ${res.status}` : 'no response'}`,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return noFixtures ? ifNoFixtures : body;
};
