// An idea for the bench: to round 11 of 2026/27, forwards scored more tries off
// benches with 5 or fewer forwards than with 6 or more. Only the "Bench split"
// columns of "Bench accuracy" and the supersub picks use it.
import type { Prediction } from './backtest';
import type { Lineups } from './shirtNumbers';
import {
  getBenchSplit,
  isForwardPosition,
  USUAL_BENCH_FORWARDS,
} from '../../team-builder/benchSplit';

// points added with the usual split or fewer forwards, taken off with more
const SPLIT_POINTS = 0.5;

// The predictions with each bench forward's score moved by their bench's split.
// A bench whose split is not known from the lineups is left alone.
export const withBenchSplit = (
  predictions: Prediction[],
  players: any[],
  lineups: Lineups,
  round: number,
): Prediction[] => {
  const byId = new Map(players.map((p) => [p.id, p]));
  return predictions.map((prediction) => {
    const player = byId.get(prediction.id);
    if (prediction.isTeamsheetStarter || !player) return prediction;
    if (!isForwardPosition(player.position)) return prediction;
    const split = getBenchSplit(
      lineups[String(round)]?.[player.club],
      players.filter((p) => p.club === player.club),
    );
    if (!split) return prediction;
    const move =
      split.forwards <= USUAL_BENCH_FORWARDS ? SPLIT_POINTS : -SPLIT_POINTS;
    return {
      ...prediction,
      expectedSubPoints: prediction.expectedSubPoints + move,
    };
  });
};
