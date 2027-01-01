// The solved scores of the backtest's solver tables, saved so that a later run
// solves only what is missing. Apart from more odds, and a new upload of the
// player snapshot for the scores marked with one, nothing checks that they still
// hold: discarding them is part of the change that makes them wrong.
import { STARTER_FORMULA } from '../../team-builder/builderSettings';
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
export const RESULTS_VERSION = 2;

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
// matches that had them]. A score of a last played round that is not settled
// has a fourth value, the upload time of the player snapshot it was solved from
// (ms): it holds while the snapshot is that one. Its third is then 0 for a
// column not using odds.
export type Entry = [number, number, number?, number?];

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

// a solved column: every one of them goes by the starters' formula
const solvedColumn = (
  id: string,
  version: number,
  { wet, referee }: { wet?: boolean; referee?: boolean },
): Column => ({
  id,
  version: version + STARTER_FORMULA.revision - 1,
  needs: [
    ...(wet ? ['weather' as const] : []),
    ...(referee ? ['referees' as const] : []),
  ],
  usesOdds: true,
});

// min appearances changes the picks, so each value is saved on its own
export const methodColumn = (
  {
    method,
    version = 1,
    ...inputs
  }: {
    method: string;
    version?: number;
    wet?: boolean;
    referee?: boolean;
  },
  minAppearances: number,
): Column =>
  solvedColumn(
    `run:${method}:min${Math.max(0, minAppearances)}`,
    version,
    inputs,
  );

export const experimentColumn = ({
  key,
  savedAs = key,
  version = 1,
  wet,
  referee,
}: Variant): Column =>
  solvedColumn(`exp:${savedAs}`, version, { wet, referee });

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
  // why no score of the round may be kept for good yet
  unsettled?: 'unplayed' | 'players' | 'teamsheets';
  // the last played round, unsettled but played: its scores may be saved until
  // the player snapshot is next uploaded
  untilUpload?: boolean;
  // the inputs the round does not have in full
  missing: Input[];
  matches: number;
  // how many of them have bookmaker odds
  withOdds: number;
};

// What may be saved of each fixture round. A round is settled once every match
// is finished, the player snapshot has each club's squad, and, for the last
// played round, the next one has teamsheets. Until then nothing of it is saved,
// except of the last played round once its matches are finished (`untilUpload`).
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
  // a season that is over: no teamsheets are to come, nor any weather or
  // referee it lacks, which hold nothing back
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
    rounds.map((round) => {
      const unsettled = getUnsettled(round);
      return [
        round,
        {
          unsettled,
          untilUpload:
            !past &&
            round === lastPlayed &&
            (unsettled === 'players' || unsettled === 'teamsheets'),
          missing: past ? [] : getMissing(round),
          matches: fixtures[round].length,
          withOdds: fixtures[round].filter(
            (m) => bookMargins[String(round)]?.[m.clubdom] !== undefined,
          ).length,
        },
      ];
    }),
  );
};

// Null when `value` is not saved results
export const parseSavedResults = (value: unknown): SavedResults | null => {
  const { version, rounds } = (value ?? {}) as Partial<SavedResults>;
  const isEntry = (e: unknown) =>
    Array.isArray(e) &&
    e.length >= 2 &&
    e.length <= 4 &&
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
// with more odds, then a settled one over one marked with a snapshot's upload
// time, then the later mark, then `incoming`.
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

const isBetter = (a: Entry, b: Entry) => {
  if (a[0] !== b[0]) return a[0] > b[0];
  if ((a[2] ?? 0) !== (b[2] ?? 0)) return (a[2] ?? 0) > (b[2] ?? 0);
  // no mark counts as later than any
  return (a[3] ?? Infinity) > (b[3] ?? Infinity);
};

// a solved team's score, and whether the solver proved the team the best
export type Solved = { points: number; optimal: boolean };

// The saved results of a page, shared by its two runners
export const createResultsCache = ({
  initial,
  statuses,
  snapshotAt,
  send,
  onSaved,
}: {
  initial: SavedResults | null;
  statuses: Record<number, RoundStatus>;
  // upload time of the player snapshot solved from, in ms, where known
  snapshotAt?: number;
  // writes the results; rejects when it could not
  send: (results: SavedResults) => Promise<void>;
  onSaved: (saved: boolean) => void;
}) => {
  const { results: loaded, settled } = settleMarked(
    initial?.version === RESULTS_VERSION
      ? initial
      : { version: RESULTS_VERSION, rounds: {} },
    statuses,
    snapshotAt,
  );
  let results = loaded;
  // the entry to save for a score just solved, or null when it may not be saved
  const toEntry = (
    round: number,
    { version, needs, usesOdds }: Column,
    points: number,
  ): Entry | null => {
    const status = statuses[round];
    if (!status || needs.some((input) => status.missing.includes(input))) {
      return null;
    }
    if (!status.unsettled) {
      return usesOdds
        ? [version, points, status.withOdds]
        : [version, points];
    }
    return status.untilUpload && snapshotAt !== undefined
      ? [version, points, usesOdds ? status.withOdds : 0, snapshotAt]
      : null;
  };
  // changes to the results, and how many of them the last save sent
  let recorded = settled;
  let sent = 0;
  let queue = Promise.resolve();

  // The saved score of a column, if it still counts. One marked with an upload
  // time counts only for that snapshot.
  const find = (
    round: number,
    { id, version, usesOdds }: Column,
  ): number | undefined => {
    const withOdds = statuses[round]?.withOdds ?? 0;
    const saved = results.rounds[round]?.[id];
    return saved?.[0] === version &&
      !(usesOdds && (saved[2] ?? 0) < withOdds) &&
      (saved[3] === undefined || saved[3] === snapshotAt)
      ? saved[1]
      : undefined;
  };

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
        const { id } = column;
        const saved = find(round, column);
        if (saved !== undefined) return saved;
        const { points, optimal } = await solve();
        // not optimal: cut off by the time limit, another run may do better
        const entry = optimal ? toEntry(round, column, points) : null;
        if (!entry) return points;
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

  // whether a run would reuse the column's score instead of solving it
  const isSaved = (round: number, column: Column) =>
    find(round, column) !== undefined;

  return { startRun, isSaved, getSaved: find };
};

export type ResultsCache = ReturnType<typeof createResultsCache>;

// Scores of rounds now settled that were solved from the current snapshot lose
// their mark, and so are kept for good: all at once, as a run may not ask for
// each column before the next upload. `settled` counts them.
const settleMarked = (
  results: SavedResults,
  statuses: Record<number, RoundStatus>,
  snapshotAt: number | undefined,
): { results: SavedResults; settled: number } => {
  let settled = 0;
  const rounds = Object.fromEntries(
    Object.entries(results.rounds).map(([round, columns]) => {
      const status = statuses[Number(round)];
      if (!status || status.unsettled) return [round, columns];
      return [
        round,
        Object.fromEntries(
          Object.entries(columns).map(([id, entry]): [string, Entry] => {
            const [version, points, odds, mark] = entry;
            if (mark === undefined || mark !== snapshotAt) return [id, entry];
            settled++;
            // 0 odds says the same as none
            return [id, odds ? [version, points, odds] : [version, points]];
          }),
        ),
      ];
    }),
  );
  return { results: { version: results.version, rounds }, settled };
};
