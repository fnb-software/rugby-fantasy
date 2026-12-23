// A starter well above the others of their position whose last
// starts fell far below their own average. Recent form does not help players in
// general, but it did for these, on 2025/26 and on rounds up to 12 of 2026/27.
// The team builder only hints at it; the backtest tries it in the projection.
import { getRoundPlayerOnlyPoints } from '../statsUtil';

// starts needed to have an average worth calling high, and players with that
// many to rank a position
export const SLUMP_MIN_STARTS = 4;
const SLUMP_MIN_PEERS = 10;
// an outlier is in this share of the position, by average
const OUTLIER_SHARE = 0.1;
export const SLUMP_GAMES = 2;
// in a slump: the last games average this much of the season's, or less
const SLUMP_RATIO = 0.6;
// the weight of the last games in the new average
export const SLUMP_WEIGHT = 0.5;
// and in the team builder's hint, the user's choice
export const SLUMP_HINT_WEIGHT = 0.75;

// individual points per start: every earlier one, and the last few
export type Slump = { average: number; recent: number };

export type SlumpHintData = Slump & {
  // what the score would gain (below 0: lose) with the rule applied
  points: number;
};

// The rule's effect on a starter's score at the hint's weight. A price pull is
// applied after it, so shrinks it like the rest of the player's own average.
export const getSlumpHint = (
  { average, recent }: Slump,
  // set when the score is pulled toward the price
  pull?: { count: number; weight: number },
): SlumpHintData => ({
  average,
  recent,
  points:
    SLUMP_HINT_WEIGHT *
    (recent - average) *
    (pull ? pull.count / (pull.count + pull.weight) : 1),
});

// What to add to the individual starter average of each player in a slump
// before `round`, by player id; nobody else is listed
export const getSlumpModifiers = (
  players: any[],
  round: number,
  {
    weight = SLUMP_WEIGHT,
    ...options
  }: { maxTries?: number; ratio?: number; weight?: number } = {},
): Map<number, number> =>
  new Map(
    [...getSlumps(players, round, options)].map(
      ([id, { average, recent }]) => [id, weight * (recent - average)],
    ),
  );

// The players in a slump before `round`, by id
export const getSlumps = (
  players: any[],
  round: number,
  { maxTries, ratio = SLUMP_RATIO }: { maxTries?: number; ratio?: number } = {},
): Map<number, Slump> => {
  const byPosition = new Map<string, Record_[]>();
  for (const p of players) {
    const record = getRecord(p, round, maxTries);
    if (!record) continue;
    const list = byPosition.get(p.position) ?? [];
    list.push(record);
    byPosition.set(p.position, list);
  }
  const slumps = new Map<number, Slump>();
  for (const records of byPosition.values()) {
    if (records.length < SLUMP_MIN_PEERS) continue;
    const ranked = records.map((r) => r.average).sort((a, b) => b - a);
    const threshold = ranked[Math.ceil(ranked.length * OUTLIER_SHARE) - 1]!;
    for (const { id, average, recent } of records) {
      if (average < threshold || average <= 0) continue;
      if (recent > ratio * average) continue;
      slumps.set(id, { average, recent });
    }
  }
  return slumps;
};

// --- helpers ---

type Record_ = { id: number; average: number; recent: number };

const getRecord = (
  player: any,
  round: number,
  maxTries?: number,
): Record_ | null => {
  const starts = (player.stats?.detail ?? [])
    .filter((r: any) => r.numero < round && r.titulaire)
    .sort((a: any, b: any) => a.numero - b.numero);
  if (starts.length < SLUMP_MIN_STARTS) return null;
  const points: number[] = starts.map(
    getRoundPlayerOnlyPoints(player, { maxTries }),
  );
  return {
    id: player.id,
    average: mean(points),
    recent: mean(points.slice(-SLUMP_GAMES)),
  };
};

const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
