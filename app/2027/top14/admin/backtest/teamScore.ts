import fantasyModel from '../../../../../2027/top14/minizinc/fantasy_total.mzn';
import getDznFromStats from '../../../../../2027/top14/minizinc/getDznFromStats';
import { solve } from '../../solve';
import { getSolverPool } from '../../team-builder/getSolverPool';
import { scoreTeam, type Prediction } from './backtest';

// The team the solver picks from `pool`. `excludedSubIds` may not be the
// supersub, as with the team builder's "Exclude" on the bench.
export const solveTeam = (pool: Prediction[], excludedSubIds: number[] = []) =>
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
        excludedSubIds,
      }),
      lockedPlayers: [],
      maxCost: undefined,
    }),
  });

// What the team solved from `pool` really scored under `predictions`
export const solveAndScore = async (
  pool: Prediction[],
  predictions: Prediction[],
  excludedSubIds?: number[],
) => {
  const { teamIds, captainId } = await solveTeam(pool, excludedSubIds);
  return scoreTeam({ teamIds, captainId, predictions });
};

export const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

export const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);
