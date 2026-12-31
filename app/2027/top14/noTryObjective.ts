import type { Match } from './admin/backtest/backtest';
import { getRoundStatuses } from './admin/backtest/savedResults';
import { getRoundPlayerOnlyPoints } from './statsUtil';

export const NO_TRY_OBJECTIVE_LABEL =
  'No-try objective experiment — displayed scores include tries.';

// Values are in the same units as the input score of the relevant builder:
// raw game points for getDznFromStats, and raw API points for getDzn (which
// applies the API-points scale when it emits its value array).
export type ObjectiveOverride = {
  value: number;
  subValue?: number;
};

export type ObjectiveOverrideInput = ObjectiveOverride | number;
export type ObjectiveOverrides =
  | ReadonlyMap<number, ObjectiveOverrideInput | undefined>
  | Readonly<Record<string, ObjectiveOverrideInput | undefined>>;

export type RawStat = {
  libelle?: string;
  total?: number | string;
  [key: string]: unknown;
};

export type RawRound = {
  numero: number;
  points?: number | string;
  stats?: RawStat[];
  [key: string]: unknown;
};

export type RawPlayer = {
  id: number;
  position?: string;
  club?: string;
  stats?: { detail?: RawRound[] };
  [key: string]: unknown;
};

type PastPrediction = {
  id: number;
  isTeamsheetStarter?: boolean;
  isTeamsheetSub?: boolean;
  hasTeamsheet?: boolean;
};

export type RoundCompletion = {
  complete: boolean;
  reason?:
    | 'unfinished matches'
    | 'short player data'
    | 'fixture data unavailable';
};

// The difference is the actual try score: 15 per forward try and 10 per back
// try, with no cap. Other individual points and team points are not deducted.
export const getTryPointDeduction = (player: RawPlayer, round: number): number => {
  const detail = getRequiredRoundDetail(player, round);
  return getDeductionForDetail(player, detail);
};

// Actual points for a 1-based round with all actual try points removed.
export const getNoTryObjectivePoints = (player: RawPlayer, round: number): number => {
  const detail = getRequiredRoundDetail(player, round);
  const actual = parseFloat(String(detail.points ?? ''));
  if (!Number.isFinite(actual)) {
    throw experimentalError(
      `missing points for player ${player?.id ?? 'unknown'} in round ${round}`,
    );
  }
  return actual - getDeductionForDetail(player, detail);
};

// The admin builder filters on the original round score before it emits any
// value. Only players that can reach that emission need an override; players
// without a round detail stay legitimately absent from the normal pool.
export const getAdminObjectiveOverrides = ({
  players,
  round,
}: {
  players: RawPlayer[];
  round: number;
}): Map<number, ObjectiveOverride> => {
  const overrides = new Map<number, ObjectiveOverride>();
  for (const player of players) {
    if (player.id < 0) {
      overrides.set(player.id, { value: 0, subValue: 0 });
      continue;
    }
    const detail = player?.stats?.detail?.find((r: RawRound) => r.numero === round);
    if (!detail) continue;
    const normalPoints = parseFloat(String(detail.points || '0'));
    if (!Number.isFinite(normalPoints) || normalPoints <= 0) continue;
    overrides.set(player.id, {
      value: getNoTryObjectivePoints(player, round),
    });
  }
  return overrides;
};

// Build overrides for the withHindsight predictions used by a past-round
// solver. getSolverPool subsequently masks the two roles exactly as it does
// for normal solving: a starter has no sub objective, while a teamsheet sub
// can contribute through either objective array. No input object is changed.
export const getPastRoundObjectiveOverrides = ({
  players,
  predictions,
  round,
}: {
  players: RawPlayer[];
  predictions: PastPrediction[];
  round: number;
}): Map<number, ObjectiveOverride> => {
  const byId = new Map(players.map((player) => [player.id, player]));
  const overrides = new Map<number, ObjectiveOverride>();
  for (const prediction of predictions) {
    const id = prediction.id;
    if (id < 0) {
      overrides.set(id, { value: 0, subValue: 0 });
      continue;
    }
    const player = byId.get(id);
    if (!player) {
      throw experimentalError(`missing original player ${id} for round ${round}`);
    }
    const noTryPoints = getNoTryObjectivePoints(player, round);
    const isStarter = !!prediction.isTeamsheetStarter;
    const isSub = !!prediction.isTeamsheetSub;
    // This mirrors getSolverPlayer after withHindsight, including its
    // teamsheet-sub-as-starter score and its no-teamsheet fallback.
    const contributesAsStarter = !prediction.hasTeamsheet || isStarter || isSub;
    overrides.set(id, {
      value: contributesAsStarter ? noTryPoints : 0,
      subValue: isSub ? noTryPoints : 0,
    });
  }
  // Fillers can be supplied by the caller as well as created by the builder.
  for (const player of players) {
    if (player.id < 0 && !overrides.has(player.id)) {
      overrides.set(player.id, { value: 0, subValue: 0 });
    }
  }
  return overrides;
};

// Use the backtest's own completeness rules, but do not wait for teamsheets:
// these experiments only need finished matches and the full player snapshot.
export const getRoundCompletion = ({
  players,
  fixtures,
  round,
  fixturesUnavailable = false,
}: {
  players: Parameters<typeof getRoundStatuses>[0]['players'];
  fixtures: Record<number, Match[]>;
  round: number;
  fixturesUnavailable?: boolean;
}): RoundCompletion => {
  if (fixturesUnavailable) {
    return { complete: false, reason: 'fixture data unavailable' };
  }
  // getRoundStatuses expects every key it iterates to have an array. Normalize
  // only absent arrays in a new object; valid fixture inputs are untouched.
  const completeFixtures = Object.fromEntries(
    Object.entries(fixtures).map(([key, matches]) => [key, matches ?? []]),
  ) as Record<number, Match[]>;
  if (!completeFixtures[round]) completeFixtures[round] = [];
  const status = getRoundStatuses({
    players,
    fixtures: completeFixtures,
    teamsheets: {},
    bookMargins: {},
    weather: {},
    referees: {},
    past: true,
  })[round];
  const reason: RoundCompletion['reason'] = status?.unsettled
    ? status.unsettled === 'players'
      ? 'short player data'
      : 'unfinished matches'
    : undefined;
  return { complete: !!status && !status.unsettled, reason };
};

// Fixture data is needed only by the admin experiment. Non-admins get an empty
// map; failed admin reads return null so the caller can distinguish unavailable
// fixture data from an incomplete round while the normal solver still renders.
export const getExperimentFixtures = async ({
  isAdmin,
  loadFixtures,
}: {
  isAdmin: boolean;
  loadFixtures: () => Promise<Record<number, Match[]>>;
}): Promise<Record<number, Match[]> | null> => {
  if (!isAdmin) return {};
  try {
    return await loadFixtures();
  } catch {
    return null;
  }
};

const experimentalError = (message: string) =>
  new Error(`No-try objective experiment: ${message}`);

const getRequiredRoundDetail = (player: RawPlayer, round: number) => {
  if (!Number.isInteger(round) || round < 1) {
    throw experimentalError(`round ${round} is not a 1-based round`);
  }
  const detail = player?.stats?.detail?.find((r: RawRound) => r.numero === round);
  if (!detail) {
    throw experimentalError(
      `missing raw stats for player ${player?.id ?? 'unknown'} in round ${round}`,
    );
  }
  if (!Array.isArray(detail.stats)) {
    throw experimentalError(
      `missing raw stat details for player ${player?.id ?? 'unknown'} in round ${round}`,
    );
  }
  if (typeof player?.position !== 'string') {
    throw experimentalError(
      `missing position for player ${player?.id ?? 'unknown'} in round ${round}`,
    );
  }
  return detail;
};

const getDeductionForDetail = (player: RawPlayer, detail: RawRound) => {
  try {
    const getPoints = getRoundPlayerOnlyPoints(player);
    const getPointsWithoutTries = getRoundPlayerOnlyPoints(player, {
      maxTries: 0,
    });
    return getPoints(detail) - getPointsWithoutTries(detail);
  } catch {
    throw experimentalError(
      `invalid raw stat details for player ${player?.id ?? 'unknown'}`,
    );
  }
};
