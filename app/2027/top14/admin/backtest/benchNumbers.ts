// An idea for the supersub pick: bench shirts #18 to #20 (the second wave of
// forwards: tighthead, lock, back row) beat the builder in both 2025/26 and
// 2026/27, and the builder's first pick finished in the round's top 10 more often
// when limited to them (2 to 4 of 10 rounds, 9 to 11 of 17). Chosen after seeing
// the table by number, so judge it from round 12. The main supersub
// shortlist also uses these shirts for an information-only hint.
import { SECOND_WAVE } from '../../secondWave';
import { matchesLineupName } from '../../../../lib/allrugby';
import { entryName, entryNumber } from '../../teamsheets';
import type { Prediction } from './backtest';
import type { Lineups } from './shirtNumbers';

// the shirts the hooker column keeps
export const WITH_HOOKER = [16, 18, 19, 20];

// The predictions without the bench players whose shirt number is known to lie
// outside `numbers`. Starters, and benches the saved lineups do not settle, stay.
export const withBenchNumbers = (
  predictions: Prediction[],
  players: any[],
  lineups: Lineups,
  round: number,
  numbers: number[] = SECOND_WAVE,
): Prediction[] => {
  const byId = new Map(players.map((p) => [p.id, p]));
  return predictions.filter((prediction) => {
    const player = byId.get(prediction.id);
    if (prediction.isTeamsheetStarter || !player) return true;
    const entry = lineups[String(round)]?.[player.club]?.subs.find((e) =>
      matchesLineupName(player, entryName(e)),
    );
    const number = entry && entryNumber(entry);
    return !number || numbers.includes(number);
  });
};
