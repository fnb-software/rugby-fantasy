import { MAX_BENCH_TRIES, projectPlayer } from './projectPlayer';

// A player's projection for one fixture, the bench figures under the bench's own
// try cap. With `maxRound` (a past round being looked at) no cap applies.
export const projectRoles = ({
  player,
  isMatchHome,
  margin,
  maxRound,
  benchTryCap,
}: {
  player: Parameters<typeof projectPlayer>[0]['player'];
  isMatchHome: boolean;
  margin: number;
  maxRound?: number;
  benchTryCap: boolean;
}) => {
  const fixture = { player, isMatchHome, margin, maxRound };
  const asStarter = projectPlayer(fixture);
  const asBench = projectPlayer({
    ...fixture,
    maxTries: !maxRound && benchTryCap ? MAX_BENCH_TRIES : undefined,
  });
  return {
    projection: {
      ...asStarter,
      subCount: asBench.subCount,
      subAverage: asBench.subAverage,
      subPlayerAverage: asBench.subPlayerAverage,
      subMinutes: asBench.subMinutes,
      // the team points of the fixture as a bench player sees them
      expectedBenchTeamPoints: asBench.expectedTeamPoints,
      expectedSubTeamPoints: asBench.expectedSubTeamPoints,
      expectedSubPoints: asBench.expectedSubPoints,
    },
    // the player as the bench cap projects them in both roles: a bench average
    // counting starts takes them under it
    benchProjection: asBench,
  };
};
