import { MAX_BENCH_TRIES, projectPlayer, type Fade } from './projectPlayer';

// A player's projection for one fixture, the bench figures under the bench's own
// try cap and the starter's under their fade. With `maxRound` (a past round being
// looked at) neither applies.
export const projectRoles = ({
  player,
  isMatchHome,
  margin,
  maxRound,
  benchTryCap,
  starterFade,
}: {
  player: Parameters<typeof projectPlayer>[0]['player'];
  isMatchHome: boolean;
  margin: number;
  maxRound?: number;
  benchTryCap: boolean;
  starterFade?: Fade;
}) => {
  const fixture = { player, isMatchHome, margin, maxRound };
  const plain = projectPlayer(fixture);
  const asStarter =
    !maxRound && starterFade !== undefined
      ? projectPlayer({ ...fixture, fade: starterFade })
      : plain;
  const asBench = projectPlayer({
    ...fixture,
    maxTries: !maxRound && benchTryCap ? MAX_BENCH_TRIES : undefined,
  });
  return {
    projection: {
      ...asStarter,
      // without the fade, for the shortlists' "plain"
      plainStarterPlayerAverage: plain.starterPlayerAverage,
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
