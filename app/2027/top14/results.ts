// Match results and kick-off times sent by the extension, laid over the fixtures
// of data/rounds.js.
// The extension sends the game's matches cut down to the fields of GameMatch,
// and the app does all the reading here, so a fix needs no extension update.

// One match of a "journeecalendrier" response
export type GameMatch = {
  clubdom: string;
  clubext: string;
  but_dom: string | number;
  but_ext: string | number;
  statut: string;
  live?: boolean;
  date_match?: string;
};

// What is stored of a match: its kick-off, and its score once final
export type Result = {
  clubdom: string;
  clubext: string;
  date_match?: string;
  but_dom?: number;
  but_ext?: number;
  statut?: string;
};

type Fixture = GameMatch & { date_match: string };

// round number -> matches
export type RoundFixtures<T extends Fixture = Fixture> = Record<number, T[]>;

export const trimMatch = ({
  clubdom,
  clubext,
  but_dom,
  but_ext,
  statut,
  live,
  date_match,
}: GameMatch): GameMatch => ({
  clubdom,
  clubext,
  but_dom,
  but_ext,
  statut,
  live,
  date_match,
});

// The kick-off times and final scores among what was sent for a round. A match
// still to come or being played has no score. `unknown` counts matches that are
// not a fixture of the round.
export const readResults = (
  matches: unknown,
  fixtures: Fixture[],
): { results: Result[]; unknown: number } => {
  const results: Result[] = [];
  let unknown = 0;
  for (const match of Array.isArray(matches) ? matches : []) {
    if (!fixtures.some((f) => isSameMatch(f, match))) {
      unknown++;
      continue;
    }
    const score = isFinished(match) && {
      but_dom: Number(match.but_dom),
      but_ext: Number(match.but_ext),
      statut: match.statut as string,
    };
    const date =
      typeof match.date_match === 'string' &&
      !Number.isNaN(Date.parse(match.date_match)) && {
        date_match: match.date_match as string,
      };
    if (!score && !date) continue;
    results.push({
      clubdom: match.clubdom,
      clubext: match.clubext,
      ...date,
      ...score,
    });
  }
  return { results, unknown };
};

export const applyResults = <T extends Fixture>(
  fixtures: T[],
  results: Result[],
): T[] =>
  fixtures.map((fixture) => ({
    ...fixture,
    ...results.find((r) => isSameMatch(r, fixture)),
  }));

// Home margin of each finished match, keyed by home club
export const getActualMargins = (
  matches: GameMatch[],
): Record<string, number> =>
  Object.fromEntries(
    matches
      .filter(isFinished)
      .map((m) => [m.clubdom, Number(m.but_dom) - Number(m.but_ext)]),
  );

// how long before a round its kick-off times are worth asking for
const DAYS_AHEAD = 28;

// Rounds worth asking the game for: a match lacks its result, and the round has
// been played or is near enough for its times to matter
export const getRoundsToRefresh = (
  fixtures: RoundFixtures,
  now: Date,
): number[] =>
  Object.entries(fixtures)
    .filter(
      ([, matches]) =>
        matches.some((m) => !isFinished(m)) &&
        matches.some(
          (m) =>
            new Date(m.date_match).getTime() <
            now.getTime() + DAYS_AHEAD * 86_400_000,
        ),
    )
    .map(([round]) => Number(round));

// --- helpers ---

const isSameMatch = (a: { clubdom: string; clubext: string }, b: any) =>
  a.clubdom === b?.clubdom && a.clubext === b?.clubext;

// won or drawn, as the game words it
export const isFinished = (m: GameMatch) =>
  !m.live &&
  /^lib_match_(gagnant|nul)/.test(String(m.statut)) &&
  isScore(m.but_dom) &&
  isScore(m.but_ext);

const isScore = (value: unknown) =>
  value !== '' && value !== null && Number.isInteger(Number(value));
