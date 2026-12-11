// The rest modifier on a whole round of predictions (starters only), for the
// backtest's experiment
import type { Prediction } from './backtest';
import { getRestModifier } from '../../team-builder/restModifier';

// `recentMinutes`: by player id, over the four weeks before the round
export const withRest = (
  predictions: Prediction[],
  recentMinutes: Record<number, number>,
): Prediction[] =>
  predictions.map((p) => {
    const minutes = recentMinutes[p.id];
    if (!p.isTeamsheetStarter || minutes === undefined) return p;
    return {
      ...p,
      expectedStarterPoints: p.expectedStarterPoints + getRestModifier(minutes),
    };
  });
