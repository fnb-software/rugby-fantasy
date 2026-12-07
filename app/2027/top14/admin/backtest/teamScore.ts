import fantasyModel from '../../../../../2027/top14/minizinc/fantasy_total.mzn';
import getDznFromStats from '../../../../../2027/top14/minizinc/getDznFromStats';
import { solve } from '../../solve';
import { getSolverPool } from '../../team-builder/getSolverPool';
import { scoreTeam, type Prediction } from './backtest';

// The team the solver picks from `pool`
export const solveTeam = (pool: Prediction[]) =>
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
    }),
  });

// A team's real score, whole and without the supersub
export type TeamScore = { total: number; rest: number };

// What the team solved from `pool` really scored under `predictions`
export const solveAndScore = async (
  pool: Prediction[],
  predictions: Prediction[],
): Promise<TeamScore> => {
  const { teamIds, captainId } = await solveTeam(pool);
  const score = { teamIds, captainId, predictions };
  return {
    total: scoreTeam(score),
    rest: scoreTeam({ ...score, withoutSupersub: true }),
  };
};

export const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

export const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);
