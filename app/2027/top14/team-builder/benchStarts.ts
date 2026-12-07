// A bench player's average may count their starts too, once brought down to bench
// level. Bench games alone are often few and short.
// 'position': a start counts for the typical bench score over the typical start
// score of the position. 'minutes': for the player's bench minutes over their
// start minutes.
export type StartsScale = 'position' | 'minutes';

// The individual average and the number of games behind it, starts included
export const getBenchWithStarts = ({
  projection,
  scale,
  typicalSub,
  typicalStarter,
  typicalSubMinutes,
}: {
  projection: {
    subPlayerAverage: number;
    subCount: number;
    subMinutes: number;
    starterPlayerAverage: number;
    startCount: number;
    starterMinutes: number;
  };
  scale: StartsScale;
  // individual points of the position
  typicalSub: number;
  typicalStarter: number;
  // for a player without a bench game
  typicalSubMinutes: number;
}): { average: number; count: number } => {
  const { subCount, startCount, starterMinutes } = projection;
  const benchMinutes = subCount ? projection.subMinutes : typicalSubMinutes;
  const factor =
    scale === 'position'
      ? typicalStarter > 0
        ? typicalSub / typicalStarter
        : 1
      : starterMinutes > 0
      ? benchMinutes / starterMinutes
      : 0;
  const count = subCount + startCount;
  return {
    count,
    average: count
      ? (projection.subPlayerAverage * subCount +
          projection.starterPlayerAverage * startCount * factor) /
        count
      : 0,
  };
};
