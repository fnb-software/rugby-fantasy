import fantasyModel from '../../../../../2027/top14/minizinc/fantasy_total.mzn';
import getDznFromStats from '../../../../../2027/top14/minizinc/getDznFromStats';
import { solve } from '../../solve';
import { getSolverPool } from '../../team-builder/getSolverPool';
import { scoreTeam, type Prediction } from './backtest';
import type { ObjectiveOverrides } from '../../noTryObjective';

// The team the solver picks from `pool`
export const solveTeam = (
  pool: Prediction[],
  objectiveOverrides?: ObjectiveOverrides,
) =>
  solve({
    fantasyModel,
    dznString: getDznFromStats({
      players: getSolverPool({
        players: pool,
        owner: '',
        filterByTeamsheet: true,
        lockedIds: [],
        reserveIds: [],
        excludedStarterIds: [],
        excludedSubIds: [],
      }),
      lockedPlayers: [],
      maxCost: undefined,
      objectiveOverrides,
    }),
  });

// What the team solved from `pool` really scored under `predictions`, its
// supersub and captain bonus not counted
export const solveAndScore = async (
  pool: Prediction[],
  predictions: Prediction[],
) => {
  const { teamIds, captainId, optimal } = await solveTeam(pool);
  const points = scoreTeam({
    teamIds,
    captainId,
    predictions,
    withoutSupersub: true,
    withoutCaptainBonus: true,
  });
  return { points, optimal };
};

export const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

export const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);
