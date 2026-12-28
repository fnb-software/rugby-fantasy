// The solved scores of the backtest's solver tables, saved so that a later run
// solves only what is missing. Nothing checks that they still hold: discarding
// them is part of the change that makes them wrong.
import { hasEntries, type Teamsheet } from '../../teamsheets';
import { getActualMargins } from '../../results';
import type { Match } from './backtest';
import type { Variant } from './experiments';

// BUMP when you change a formula, an experiment or the model, or after
// corrected past data (player stats, odds, weather, referees, imported
// matches): every saved score then counts as missing and the next run
// overwrites it. For one column only, bump that column's `version` instead
// (`EXPERIMENTS` in experiments.ts, `METHODS` in BacktestRunner.tsx).
export const RESULTS_VERSION = 1;

export type Column = { id: string; version: number };

export type SavedResults = {
  version: number;
  // round -> column id -> [the column's version, the points scored]
  rounds: Record<string, Record<string, [number, number]>>;
};

export const BEST_COLUMN: Column = { id: 'best', version: 1 };

// min appearances changes the picks, so each value is saved on its own
export const methodColumn = (
  { method, version = 1 }: { method: string; version?: number },
  minAppearances: number,
): Column => ({
  id: `run:${method}:min${Math.max(0, minAppearances)}`,
  version,
});

export const experimentColumn = ({ key, version = 1 }: Variant): Column => ({
  id: `exp:${key}`,
  version,
});

// what of the player snapshot tells whether a round is complete
type SnapshotPlayer = {
  club: string;
  stats?: {
    detail?: { numero: number; titulaire?: boolean; remplacant?: boolean }[];
  };
};

const isFinished = (match: Match) =>
  match.clubdom in getActualMargins([match]);

// The rounds whose scores may be saved: fully played, with every club in the
// player snapshot, and not the last played one until the next round's
// teamsheets are saved
export const getSettledRounds = ({
  players,
  fixtures,
  teamsheets,
}: {
  players: SnapshotPlayer[];
  fixtures: Record<number, Match[]>;
  teamsheets: Record<string, Record<string, Teamsheet>>;
}): number[] => {
  const appeared = new Map<number, Set<string>>();
  for (const p of players) {
    for (const r of p.stats?.detail ?? []) {
      if (!(r.titulaire || r.remplacant)) continue;
      if (!appeared.has(r.numero)) appeared.set(r.numero, new Set());
      appeared.get(r.numero)!.add(p.club);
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
  return rounds.filter((round) => {
    const matches = fixtures[round];
    const clubs = appeared.get(round);
    return (
      matches.length > 0 &&
      matches.every(
        (m) =>
          isFinished(m) && clubs?.has(m.clubdom) && clubs.has(m.clubext),
      ) &&
      (round < lastPlayed || hasNextTeamsheets)
    );
  });
};

// Null when `value` is not saved results
export const parseSavedResults = (value: unknown): SavedResults | null => {
  const { version, rounds } = (value ?? {}) as Partial<SavedResults>;
  const isEntry = (e: unknown) =>
    Array.isArray(e) && e.length === 2 && e.every(Number.isFinite);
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
// has are kept; for both, the newer column version wins, then `incoming`.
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
      if (!merged[id] || merged[id][0] <= entry[0]) merged[id] = entry;
    }
    rounds[round] = merged;
  }
  return { version: incoming.version, rounds };
};

// The saved results of a page, shared by its two runners
export const createResultsCache = ({
  initial,
  settledRounds,
  send,
  onSaved,
}: {
  initial: SavedResults | null;
  settledRounds: number[];
  // writes the results; rejects when it could not
  send: (results: SavedResults) => Promise<void>;
  onSaved: (saved: boolean) => void;
}) => {
  let results: SavedResults =
    initial?.version === RESULTS_VERSION
      ? initial
      : { version: RESULTS_VERSION, rounds: {} };
  const settled = new Set(settledRounds);
  // scores recorded, and how many of them the last save sent
  let recorded = 0;
  let sent = 0;
  let queue = Promise.resolve();

  // One "Run" click. After a failed save it tries no more; the next run does.
  const startRun = () => {
    let failed = false;
    return {
      // the saved score, or else what `solve` gives
      score: async (
        round: number,
        { id, version }: Column,
        solve: () => Promise<number>,
      ): Promise<number> => {
        if (!settled.has(round)) return solve();
        const saved = results.rounds[round]?.[id];
        if (saved?.[0] === version) return saved[1];
        const points = await solve();
        results = {
          ...results,
          rounds: {
            ...results.rounds,
            [round]: { ...results.rounds[round], [id]: [version, points] },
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
