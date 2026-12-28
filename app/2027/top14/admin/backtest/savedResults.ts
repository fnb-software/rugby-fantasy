// The solved scores of the backtest's solver tables, saved so that a later run
// solves only what is missing. Nothing checks that they still hold: discarding
// them is part of the change that makes them wrong.
import { hasEntries, type Teamsheet } from '../../teamsheets';
import { isFinished } from '../../results';
import { isSettled, type Weather } from '../../weather';
import type { Match } from './backtest';
import type { Variant } from './experiments';

// BUMP when you change a formula, an experiment or the model, or after
// corrected past data (player stats, odds, weather, referees, imported
// matches, a transfer or a change of position): every saved score then counts
// as missing and the next run overwrites it. For one column only, bump that column's `version` instead
// (`BUILDER_PARAMETERS` and `IDEAS` in experiments.ts, `METHODS` in
// BacktestRunner.tsx).
export const RESULTS_VERSION = 1;

// What a column is solved from that can come in after the round: until a round
// has all of it, the column is not saved
export type Input = 'weather' | 'referees';

export type Column = {
  id: string;
  version: number;
  needs: Input[];
  // solved from the bookmaker margins. A match without odds may never get them,
  // so the score is saved with how many matches had theirs, and solved again
  // once more have.
  usesOdds: boolean;
};

// [the column's version, the points scored, and for a column using odds the
// matches that had them]
export type Entry = [number, number, number?];

export type SavedResults = {
  version: number;
  // round -> column id -> score
  rounds: Record<string, Record<string, Entry>>;
};

// hindsight only: the teams knowing the results need nothing else
export const BEST_COLUMN: Column = {
  id: 'best',
  version: 1,
  needs: [],
  usesOdds: false,
};

// min appearances changes the picks, so each value is saved on its own
export const methodColumn = (
  { method, version = 1 }: { method: string; version?: number },
  minAppearances: number,
): Column => ({
  id: `run:${method}:min${Math.max(0, minAppearances)}`,
  version,
  needs: [],
  usesOdds: true,
});

export const experimentColumn = ({
  key,
  version = 1,
  wet,
  referee,
}: Variant): Column => ({
  id: `exp:${key}`,
  version,
  needs: [
    ...(wet ? ['weather' as const] : []),
    ...(referee ? ['referees' as const] : []),
  ],
  usesOdds: true,
});

// what of the player snapshot tells whether a round is complete
type SnapshotPlayer = {
  club: string;
  stats?: {
    detail?: { numero: number; titulaire?: boolean; remplacant?: boolean }[];
  };
};

// A match day squad is 23, and a complete round has had 20 or more of each
// club's in the snapshot: fewer means players were not refreshed
export const MIN_APPEARANCES_PER_CLUB = 20;

export type RoundStatus = {
  // why nothing of the round may be saved
  unsettled?: 'unplayed' | 'players' | 'teamsheets';
  // the inputs the round does not have in full
  missing: Input[];
  matches: number;
  // how many of them have bookmaker odds
  withOdds: number;
};

// What may be saved of each fixture round. Nothing of a round until every match
// is finished, the player snapshot has each club's squad, and, for the last
// played round, the next one has teamsheets.
export const getRoundStatuses = ({
  players,
  fixtures,
  teamsheets,
  bookMargins,
  weather,
  referees,
  past = false,
}: {
  players: SnapshotPlayer[];
  fixtures: Record<number, Match[]>;
  teamsheets: Record<string, Record<string, Teamsheet>>;
  // these three by round, then home club
  bookMargins: Record<string, Record<string, number>>;
  weather: Record<number, Record<string, Weather>>;
  referees: Record<number, Record<string, string>>;
  // a season that is over: no teamsheets are to come
  past?: boolean;
}): Record<number, RoundStatus> => {
  // round -> club -> players who appeared
  const appeared = new Map<number, Map<string, number>>();
  for (const p of players) {
    for (const r of p.stats?.detail ?? []) {
      if (!(r.titulaire || r.remplacant)) continue;
      const clubs = appeared.get(r.numero) ?? new Map<string, number>();
      appeared.set(r.numero, clubs.set(p.club, (clubs.get(p.club) ?? 0) + 1));
    }
  }
  const rounds = Object.keys(fixtures).map(Number);
  const lastPlayed = Math.max(
    0,
    ...appeared.keys(),
    ...rounds.filter((round) => fixtures[round].some(isFinished)),
  );
  const hasNextTeamsheets = Object.values(
    teamsheets[String(lastPlayed + 1)] ?? {},
  ).some(hasEntries);

  const getUnsettled = (round: number): RoundStatus['unsettled'] => {
    const matches = fixtures[round];
    if (!matches.length || !matches.every(isFinished)) return 'unplayed';
    const clubs = matches.flatMap((m) => [m.clubdom, m.clubext]);
    const isShort = (club: string) =>
      (appeared.get(round)?.get(club) ?? 0) < MIN_APPEARANCES_PER_CLUB;
    if (clubs.some(isShort)) return 'players';
    if (!past && round >= lastPlayed && !hasNextTeamsheets) return 'teamsheets';
    return undefined;
  };
  const getMissing = (round: number): Input[] => {
    const has: Record<Input, (home: string) => boolean> = {
      // a saved forecast is not what the weather was
      weather: (home) => isSettled(weather[round]?.[home]),
      referees: (home) => !!referees[round]?.[home],
    };
    return (Object.keys(has) as Input[]).filter(
      (input) => !fixtures[round].every((m) => has[input](m.clubdom)),
    );
  };
  return Object.fromEntries(
    rounds.map((round) => [
      round,
      {
        unsettled: getUnsettled(round),
        missing: getMissing(round),
        matches: fixtures[round].length,
        withOdds: fixtures[round].filter(
          (m) => bookMargins[String(round)]?.[m.clubdom] !== undefined,
        ).length,
      },
    ]),
  );
};

// Null when `value` is not saved results
export const parseSavedResults = (value: unknown): SavedResults | null => {
  const { version, rounds } = (value ?? {}) as Partial<SavedResults>;
  const isEntry = (e: unknown) =>
    Array.isArray(e) &&
    (e.length === 2 || e.length === 3) &&
    e.every(Number.isFinite);
  const isRecord = (v: unknown): v is object =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  return Number.isInteger(version) &&
    isRecord(rounds) &&
    Object.values(rounds).every(
      (columns) => isRecord(columns) && Object.values(columns).every(isEntry),
    )
    ? { version: version!, rounds }
    : null;
};

// What to store when `incoming` is saved over `stored`. Columns only one side
// has are kept; for both, the newer column version wins, then the one solved
// with more odds, then `incoming`.
// Null when `stored` is of newer code than `incoming`: nothing to write.
export const mergeSavedResults = (
  stored: SavedResults | null,
  incoming: SavedResults,
): SavedResults | null => {
  if (!stored || stored.version < incoming.version) return incoming;
  if (stored.version > incoming.version) return null;
  const rounds = { ...stored.rounds };
  for (const [round, columns] of Object.entries(incoming.rounds)) {
    const merged = { ...rounds[round] };
    for (const [id, entry] of Object.entries(columns)) {
      if (!merged[id] || !isBetter(merged[id], entry)) merged[id] = entry;
    }
    rounds[round] = merged;
  }
  return { version: incoming.version, rounds };
};

const isBetter = (a: Entry, b: Entry) =>
  a[0] !== b[0] ? a[0] > b[0] : (a[2] ?? 0) > (b[2] ?? 0);

// a solved team's score, and whether the solver proved the team the best
export type Solved = { points: number; optimal: boolean };

// The saved results of a page, shared by its two runners
export const createResultsCache = ({
  initial,
  statuses,
  send,
  onSaved,
}: {
  initial: SavedResults | null;
  statuses: Record<number, RoundStatus>;
  // writes the results; rejects when it could not
  send: (results: SavedResults) => Promise<void>;
  onSaved: (saved: boolean) => void;
}) => {
  let results: SavedResults =
    initial?.version === RESULTS_VERSION
      ? initial
      : { version: RESULTS_VERSION, rounds: {} };
  const canSave = (round: number, { needs }: Column) => {
    const status = statuses[round];
    return (
      !!status &&
      !status.unsettled &&
      needs.every((input) => !status.missing.includes(input))
    );
  };
  // scores recorded, and how many of them the last save sent
  let recorded = 0;
  let sent = 0;
  let queue = Promise.resolve();

  // One "Run" click. After a failed save it tries no more; the next run does.
  const startRun = () => {
    let failed = false;
    return {
      // the saved score, or else what `solve` gives. A saved score is reused
      // even if the round could not be saved now: players leave the snapshot.
      score: async (
        round: number,
        column: Column,
        solve: () => Promise<Solved>,
      ): Promise<number> => {
        const { id, version, usesOdds } = column;
        const withOdds = statuses[round]?.withOdds ?? 0;
        const saved = results.rounds[round]?.[id];
        if (saved?.[0] === version && !(usesOdds && (saved[2] ?? 0) < withOdds)) {
          return saved[1];
        }
        const { points, optimal } = await solve();
        // not optimal: cut off by the time limit, another run may do better
        if (!optimal || !canSave(round, column)) return points;
        const entry: Entry = usesOdds
          ? [version, points, withOdds]
          : [version, points];
        results = {
          ...results,
          rounds: {
            ...results.rounds,
            [round]: { ...results.rounds[round], [id]: entry },
          },
        };
        recorded++;
        return points;
      },
      // at most one write, and none when nothing is new; call once a round
      save: (): Promise<void> => {
        queue = queue.then(async () => {
          if (failed || sent === recorded) return;
          const sending = recorded;
          try {
            await send(results);
            sent = sending;
            onSaved(true);
          } catch (e) {
            console.error('Saving the backtest results failed', e);
            failed = true;
            onSaved(false);
          }
        });
        return queue;
      },
    };
  };

  return { startRun };
};

export type ResultsCache = ReturnType<typeof createResultsCache>;
