import { getRoundPlayerOnlyPoints, getTeamPoints } from '../statsUtil';

// Used when a player has no appearance in a role, so team points still show.
const DEFAULT_STARTER_MINUTES = 60;
const DEFAULT_SUB_MINUTES = 20;
const MATCH_MINUTES = 80;

// Expected points for a player in one fixture, as a starter and as a sub:
// average individual points in that role, plus the team points for the
// predicted margin pro-rated by average minutes in that role.
// Teamsheet adjustments are applied separately.
export const projectPlayer = ({
  player,
  isMatchHome,
  margin,
  maxRound,
  maxTries,
  fade,
}: {
  player: { position: string; stats: { detail: any[] } };
  isMatchHome: boolean;
  // from the player's club point of view
  margin: number;
  // last round whose stats count; undefined counts all, 0 counts none
  maxRound?: number;
  // experiments, off by default: count at most this many tries per match, and
  // weight each earlier appearance of a role by `fade` per appearance since
  // (1 = no fading). Team points are not affected.
  maxTries?: number;
  fade?: number;
}) => {
  const rounds = player.stats.detail.filter(
    (round) => maxRound === undefined || round.numero <= maxRound,
  );
  const getRoundOnlyPoints = getRoundPlayerOnlyPoints(player, { maxTries });
  const starter = averageAppearances(
    rounds.filter((round) => round.titulaire),
    getRoundOnlyPoints,
    DEFAULT_STARTER_MINUTES,
    fade,
  );
  const sub = averageAppearances(
    rounds.filter((round) => round.remplacant),
    getRoundOnlyPoints,
    DEFAULT_SUB_MINUTES,
    fade,
  );

  const expectedTeamPoints = getTeamPoints({ isMatchHome, result: margin });
  const expectedStarterTeamPoints =
    (expectedTeamPoints * starter.minutes) / MATCH_MINUTES;
  const expectedSubTeamPoints =
    (expectedTeamPoints * sub.minutes) / MATCH_MINUTES;

  return {
    startCount: starter.count,
    starterAverage: starter.average,
    starterPlayerAverage: starter.playerAverage,
    starterMinutes: starter.minutes,
    subCount: sub.count,
    subAverage: sub.average,
    subPlayerAverage: sub.playerAverage,
    subMinutes: sub.minutes,
    expectedTeamPoints,
    expectedStarterTeamPoints,
    expectedStarterPoints: starter.playerAverage + expectedStarterTeamPoints,
    expectedSubTeamPoints,
    expectedSubPoints: sub.playerAverage + expectedSubTeamPoints,
  };
};

// --- helpers ---

const averageAppearances = (
  rounds: any[],
  getRoundOnlyPoints: (round: any) => number,
  defaultMinutes: number,
  fade?: number,
) => {
  const count = rounds.length;
  let points = 0;
  let playerPoints = 0;
  let minutes = 0;
  for (const round of rounds) {
    // summed in tenths to limit floating point drift
    points += parseFloat(round.points) * 10;
    playerPoints += getRoundOnlyPoints(round);
    minutes += round.minutes;
  }
  return {
    count,
    // as scored by the game, team points included
    average: count ? points / count / 10 : 0,
    // individual points only
    playerAverage: fade === undefined
      ? count ? playerPoints / count : 0
      : getFadedAverage(rounds, getRoundOnlyPoints, fade),
    minutes: minutes ? minutes / count : defaultMinutes,
  };
};

// The latest appearance weighs 1, the one before `fade`, then `fade` squared...
const getFadedAverage = (
  rounds: any[],
  getRoundOnlyPoints: (round: any) => number,
  fade: number,
) => {
  const ordered = [...rounds].sort((a, b) => a.numero - b.numero);
  let weighted = 0;
  let weights = 0;
  ordered.forEach((round, i) => {
    const weight = fade ** (ordered.length - 1 - i);
    weighted += weight * getRoundOnlyPoints(round);
    weights += weight;
  });
  return weights ? weighted / weights : 0;
};
