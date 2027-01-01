import { getRoundPlayerOnlyPoints } from '../statsUtil';
import { getExpectedTeamPoints } from './teamPoints';

// The most tries counted in a match when averaging a starter's record with the
// cap on (the backtest's "Try cap"; the team builder has none for starters)
export const MAX_TRIES = 1;
// The same for bench scores: a try in a few minutes inflates a short record, and
// half a try ordered bench players better in both seasons
export const MAX_BENCH_TRIES = 0.5;

// The backtest's fades (experiments.ts), which the settings offer for starters
export const SLOW_FADE = 0.9;
// The latest three results weigh almost the same, then each older one halves:
// 1, .98, .95, .48, .24, .12 (the sixth back counts a ninth of the latest)
export const PLATEAU_FADE: Fade = (ago) =>
  ago < 3 ? 1 - 0.025 * ago : 0.95 * 0.5 ** (ago - 2);

// Used when a player has no appearance in a role, so team points still show.
const DEFAULT_STARTER_MINUTES = 60;
const DEFAULT_SUB_MINUTES = 20;
export const MATCH_MINUTES = 80;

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
  form,
  marginSd,
}: {
  player: { position: string; stats: { detail: any[] } };
  isMatchHome: boolean;
  // from the player's club point of view
  margin: number;
  // last round whose stats count; undefined counts all, 0 counts none
  maxRound?: number;
  // experiments, off by default: count at most this many tries per match, and
  // weight each earlier appearance of a role by `fade` per appearance since
  // (1 = no fading), or by a function of how many appearances ago it was (0 = the
  // latest). Team points are not affected.
  maxTries?: number;
  fade?: Fade;
  // experiment: mixes the average with the average of the player's latest
  // `games` appearances of a role, at `weight` (1 = only the latest)
  form?: Form;
  // experiment: team points averaged over this spread of the result around the
  // margin (teamPoints.ts) instead of taken at the margin
  marginSd?: number;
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
    form,
  );
  const sub = averageAppearances(
    rounds.filter((round) => round.remplacant),
    getRoundOnlyPoints,
    DEFAULT_SUB_MINUTES,
    fade,
    form,
  );

  const expectedTeamPoints = getExpectedTeamPoints({
    isMatchHome,
    margin,
    sd: marginSd,
  });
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

export type Fade = number | ((appearancesAgo: number) => number);
export type Form = { games: number; weight: number };

const averageAppearances = (
  rounds: any[],
  getRoundOnlyPoints: (round: any) => number,
  defaultMinutes: number,
  fade?: Fade,
  form?: Form,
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
    playerAverage: withForm(
      fade === undefined
        ? count ? playerPoints / count : 0
        : getFadedAverage(rounds, getRoundOnlyPoints, fade),
      rounds,
      getRoundOnlyPoints,
      form,
    ),
    minutes: minutes ? minutes / count : defaultMinutes,
  };
};

// With a number: the latest appearance weighs 1, the one before `fade`, then
// `fade` squared...
const getFadedAverage = (
  rounds: any[],
  getRoundOnlyPoints: (round: any) => number,
  fade: Fade,
) => {
  const ordered = [...rounds].sort((a, b) => a.numero - b.numero);
  let weighted = 0;
  let weights = 0;
  ordered.forEach((round, i) => {
    const ago = ordered.length - 1 - i;
    const weight = typeof fade === 'number' ? fade ** ago : fade(ago);
    weighted += weight * getRoundOnlyPoints(round);
    weights += weight;
  });
  return weights ? weighted / weights : 0;
};

const withForm = (
  average: number,
  rounds: any[],
  getRoundOnlyPoints: (round: any) => number,
  form?: Form,
) => {
  if (!form || !rounds.length) return average;
  const latest = [...rounds]
    .sort((a, b) => a.numero - b.numero)
    .slice(-form.games);
  const recent =
    latest.reduce((sum, round) => sum + getRoundOnlyPoints(round), 0) /
    latest.length;
  return (1 - form.weight) * average + form.weight * recent;
};

