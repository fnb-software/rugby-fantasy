import { scoreTeam, type Prediction } from '../admin/backtest/backtest';
import type { ActualAppearance } from './actualAppearance';

type SquadPlayer = { id: number; actual?: ActualAppearance } | null;

// What the squad really scored, with the solver's weights (`scoreTeam`): the
// supersub counts triple off the bench and half as a starter. Reserves and
// players without an appearance score nothing.
export const getActualTotal = (
  squad: SquadPlayer[],
  captainIndex: number,
): { total: number; appeared: number; picked: number } => {
  const team = squad.slice(0, 18);
  const predictions = team.flatMap((p) =>
    p?.actual
      ? [
          {
            id: p.id,
            actual: p.actual.points,
            isTeamsheetSub: !p.actual.started,
          } as Prediction,
        ]
      : [],
  );
  return {
    total: scoreTeam({
      teamIds: team.map((p) => p?.id ?? -1),
      captainId: team[captainIndex]?.id ?? -1,
      predictions,
    }),
    appeared: predictions.length,
    picked: team.filter(Boolean).length,
  };
};
