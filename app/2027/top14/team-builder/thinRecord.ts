// With 0 or 1 earlier appearance in a role, a player's average says little: it
// is mixed with the typical score for their position and role. Players with
// more history keep their own average.
import { blendAverage } from '../admin/backtest/backtest';

export const THIN_MAX_COUNT = 1;
// the typical score counts as this many matches
export const THIN_WEIGHT = 3;

// The expected minutes, mixed the same way: a typical player's points must not be
// read as scored in the few minutes of one game, which would also shrink the team
// points
export const getThinRecordMinutes = ({
  minutes,
  count,
  typical,
}: {
  // the player's own average; ignored without a game
  minutes: number;
  count: number;
  typical: number;
}): number =>
  count > THIN_MAX_COUNT
    ? minutes
    : blendAverage({ average: minutes, count, typical, weight: THIN_WEIGHT });

// What to add to the individual average; 0 for a player with enough history
export const getThinRecordModifier = ({
  average,
  count,
  typical,
}: {
  average: number;
  count: number;
  typical: number;
}): number =>
  count > THIN_MAX_COUNT
    ? 0
    : blendAverage({ average, count, typical, weight: THIN_WEIGHT }) - average;
