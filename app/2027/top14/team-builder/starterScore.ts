// How a starter's score is put together, shared by the team builder and
// predictRound (the main page and the backtest), so that they cannot drift.
import { blendAverage } from '../admin/backtest/backtest';
import { MATCH_MINUTES } from './projectPlayer';
import { getThinRecordMinutes } from './thinRecord';

// A role's individual average pulled toward what the price implies where there is
// a price line, else mixed with the position's typical score on a thin record
export const mixAverage = ({
  average,
  count,
  price,
  thin,
}: {
  average: number;
  count: number;
  price?: { prior: number | undefined; weight: number };
  thin?: { typical: number; weight: number; maxCount?: number };
}): number => {
  if (price?.prior !== undefined) {
    const { prior, weight } = price;
    return blendAverage({ average, count, typical: prior, weight });
  }
  if (thin && count <= (thin.maxCount ?? Infinity)) {
    const { typical, weight } = thin;
    return blendAverage({ average, count, typical, weight });
  }
  return average;
};

// A starter's expected score with the parts the team builder shows. Every
// modifier is off unless given.
export const getStarterScore = ({
  projection,
  price,
  thin,
  slump = 0,
  venue = 0,
  wet = 0,
  referee = 0,
}: {
  projection: {
    starterPlayerAverage: number;
    startCount: number;
    starterMinutes: number;
    expectedTeamPoints: number;
    expectedStarterTeamPoints: number;
  };
  price?: { prior: number | undefined; weight: number };
  // the expected minutes of a thin record are mixed too
  thin?: {
    typical: number;
    weight: number;
    maxCount?: number;
    typicalMinutes: number;
  };
  // added to the average before the price pull (slump.ts)
  slump?: number;
  venue?: number;
  wet?: number;
  referee?: number;
}) => {
  const { starterPlayerAverage: average, startCount: count } = projection;
  const mix = (own: number) =>
    mixAverage({ average: own, count, price, thin });
  const mixed = mix(average);
  const slumped = mix(average + slump);
  const starterMinutes = thin
    ? getThinRecordMinutes({
        minutes: projection.starterMinutes,
        count,
        typical: thin.typicalMinutes,
      })
    : projection.starterMinutes;
  const expectedStarterTeamPoints = thin
    ? (projection.expectedTeamPoints * starterMinutes) / MATCH_MINUTES
    : projection.expectedStarterTeamPoints;
  return {
    starterMinutes,
    expectedStarterTeamPoints,
    // the price pull's, or the thin-record mix's
    mixModifier: mixed - average,
    // what the slump is worth once pulled
    slumpModifier: slumped - mixed,
    points: slumped + expectedStarterTeamPoints + venue + wet + referee,
  };
};
