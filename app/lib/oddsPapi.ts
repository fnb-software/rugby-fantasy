// Reads Top 14 handicaps from the OddsPapi API (ODDSPAPI_KEY).
// Free plan: 250 requests a month; odds of finished matches cost none. The key
// travels in the URL, so URLs must never reach logs or error messages.
import type {
  FixtureOdds,
  MissingOdds,
  OddsGap,
  RoundOdds,
} from '../2027/top14/bookmakerOdds';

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
// values are kept and current odds are not used: only what could be known at the
// deadline counts.
export const fetchRoundOdds = async (
  matches: OddsMatch[],
  saved: RoundOdds,
  now = new Date(),
): Promise<{ odds: RoundOdds; missing: MissingOdds[]; noOdds: string[] }> => {
  const deadline = getDeadline(matches);
  const started = now.toISOString() >= deadline;
  const wanted = matches.filter((m) => !started || !saved[m.clubdom]);
  const odds: RoundOdds = { ...saved };
  // bookmakers that gave no margin for any match asked about
  let noOdds: string[] = [];
  // by home club, why each bookmaker's handicaps gave no margin
  const gaps: Record<string, OddsGap[]> = {};
  // once the round has started, current odds are from after the deadline
  const upcoming = started ? [] : wanted;
  const played = wanted.filter((m) => new Date(m.date_match) <= now);
  if (upcoming.length || played.length) {
    const lines = getHandicapLines(await get('markets', {}, DELAY_MS));
    let asked = false;
    const books: Record<string, Record<string, number>> = {};
    const add = (match: OddsMatch, book: string, markets?: ApiMarkets) => {
      if (!markets) return;
      const margin = getBookmakerMargin(markets, lines, deadline);
      if (typeof margin === 'number') {
        (books[match.clubdom] ??= {})[book] = margin;
      } else {
        (gaps[match.clubdom] ??= []).push(margin);
      }
    };

    if (upcoming.length) {
      asked = true;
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
        asked = true;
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
      (book) => asked && !Object.values(books).some((byBook) => book in byBook),
    );
    for (const [home, byBook] of Object.entries(books)) {
      odds[home] = toFixtureOdds(byBook, now);
    }
  }
  return {
    odds,
    missing: matches
      .filter((m) => !odds[m.clubdom])
      .map((m) => ({
        match: `${m.clubdom} - ${m.clubext}`,
        reason:
          started && new Date(m.date_match) > now
            ? 'roundStarted'
            : getGapReason(gaps[m.clubdom]),
      })),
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
// expected margin: a home handicap of -4.5 means home by 4.5. At the highest
// handicap there is, that one counts even when the favourite is still favoured.
export const getBookmakerMargin = (
  markets: ApiMarkets,
  lines: HandicapLines,
  asOf: string,
): number | OddsGap => {
  const limit = Math.max(
    ...[...lines.values()].map((l) => Math.abs(l.handicap)),
  );
  // edge: how much likelier the home side is than the away side at this line
  let best: { edge: number; margin: number } | null = null;
  const changes: ApiPrice[] = [];
  for (const [marketId, market] of Object.entries(markets)) {
    const line = lines.get(marketId);
    if (!line || market.marketActive === false) continue;
    const entries = line.outcomeIds.map(
      (id) => market.outcomes[id]?.players?.['0'],
    );
    changes.push(...entries.flatMap((e) => (Array.isArray(e) ? e : [])));
    const [home, away] = entries.map((e) => getPrice(e, asOf));
    if (!home || !away) continue;
    const edge = 1 / home - 1 / away;
    if (!best || Math.abs(edge) < Math.abs(best.edge)) {
      best = { edge, margin: 0 - line.handicap };
    }
  }
  if (!best) {
    const onlyLater =
      changes.length > 0 && !changes.some((c) => isBefore(c, asOf));
    return onlyLater ? 'afterDeadline' : 'noHandicap';
  }
  const { edge, margin } = best;
  const atLimit = Math.abs(margin) === limit && edge * margin > 0;
  return Math.abs(edge) < MAX_IMBALANCE || atLimit ? margin : 'oneSided';
};

// The most telling of the bookmakers' reasons. None at all: the match was not
// found, or nobody had it.
export const getGapReason = (reasons: OddsGap[] = []): OddsGap =>
  (['oneSided', 'afterDeadline'] as const).find((r) => reasons.includes(r)) ??
  'noHandicap';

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
        .filter((e) => isBefore(e, asOf))
        .sort((a, b) => Date.parse(a.createdAt!) - Date.parse(b.createdAt!))
        .at(-1)
    : entry;
  return latest?.active ? latest.price : null;
};

const isBefore = (change: ApiPrice, asOf: string): boolean =>
  Date.parse(change.createdAt!) < Date.parse(asOf);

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
