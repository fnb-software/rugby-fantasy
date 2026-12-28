import { relieveFirstCard } from './cardRelief';
import { MAX_BENCH_TRIES, MAX_TRIES, projectPlayer } from './projectPlayer';
import { MARGIN_SD } from './teamPoints';

// the settings of one role's projection
export type RoleSwitches = {
  tryCap: boolean;
  cardRelief: boolean;
  winChance: boolean;
};

// A player's projection for one fixture, the starter figures and the bench
// figures each under their own settings. With `maxRound` (a past round being
// looked at) none of the settings apply.
export const projectRoles = ({
  player,
  round,
  isMatchHome,
  margin,
  maxRound,
  starter,
  bench,
}: {
  player: Parameters<typeof projectPlayer>[0]['player'];
  // the round projected: a first card before it may be forgiven
  round: number;
  isMatchHome: boolean;
  margin: number;
  maxRound?: number;
  starter: RoleSwitches;
  bench: RoleSwitches;
}) => {
  const fixture = { player, isMatchHome, margin, maxRound };
  const relieved =
    !maxRound && (starter.cardRelief || bench.cardRelief)
      ? relieveFirstCard(player, round)
      : player;
  const project = (switches: RoleSwitches, maxTries: number) =>
    projectPlayer({
      ...fixture,
      player: switches.cardRelief ? relieved : player,
      maxTries: !maxRound && switches.tryCap ? maxTries : undefined,
      // a past round keeps the whole bonus of the result it had
      marginSd: !maxRound && switches.winChance ? MARGIN_SD : undefined,
    });
  const asStarter = project(starter, MAX_TRIES);
  const asBench = project(bench, MAX_BENCH_TRIES);
  // what the player really did: a forgiven card changes the averages that
  // predict, not the games played or the points the game gave
  const record =
    relieved === player ? asStarter : projectPlayer(fixture);
  return {
    projection: {
      ...asStarter,
      subCount: asBench.subCount,
      subAverage: asBench.subAverage,
      subPlayerAverage: asBench.subPlayerAverage,
      subMinutes: asBench.subMinutes,
      // the team points of the fixture as a bench player's settings see them
      expectedBenchTeamPoints: asBench.expectedTeamPoints,
      expectedSubTeamPoints: asBench.expectedSubTeamPoints,
      expectedSubPoints: asBench.expectedSubPoints,
    },
    record,
    // the player as the bench settings project them in both roles: a bench
    // average counting starts takes them under the bench's own
    benchProjection: asBench,
  };
};
