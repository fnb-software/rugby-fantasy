'use client';
import { useMemo, useState } from 'react';
import type { Margins, Match } from './admin/backtest/backtest';
import { getBuilderPrediction } from './team-builder/builderPrediction';
import { solveTeam } from './admin/backtest/teamScore';
import type { MyTeam, MyTeams } from './myTeam';
import { inShirtOrder } from './inShirtOrder';

export type Comparison = {
  players: any[];
  fixtures: Record<number, Match[]>;
  // home margins by home club, by round
  bookMargins: Record<string, Margins>;
  // your real team and the best of the top 3 leaders, by round
  myTeams: MyTeams;
  leaderTeams: MyTeams;
};

type Shown = { title: string; team?: MyTeam; note?: string };

// Under a past round's best team: what you picked, what the solver picks with
// the builder's defaults from the earlier rounds, and the best of the top 3
// leaders. All are scored the same way, on the points the players really made.
const RoundComparison = ({
  round,
  bestIds,
  comparison,
}: {
  round: number;
  bestIds: number[];
  comparison: Comparison;
}) => {
  const { players, fixtures, bookMargins, myTeams, leaderTeams } = comparison;
  const [solved, setSolved] = useState<Record<number, MyTeam | string>>({});
  const [solving, setSolving] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const hasOdds = Object.keys(bookMargins[String(round)] ?? {}).length > 0;

  const solveRound = async () => {
    setSolving(true);
    try {
      const predictions = getBuilderPrediction({
        players,
        fixtures,
        bookMargins: bookMargins[String(round)],
        round,
      });
      if (!predictions) throw new Error('No margins');
      const { teamIds, captainId } = await solveTeam(predictions);
      setSolved((s) => ({
        ...s,
        [round]: { teamIds, captainId, gamePoints: 0 },
      }));
    } catch (e) {
      console.error(`Solver for round ${round} failed`, e);
      setSolved((s) => ({ ...s, [round]: 'No team found' }));
    }
    setSolving(false);
  };

  const result = solved[round];
  const shown: Shown[] = [
    {
      title: 'Your team',
      team: myTeams[String(round)],
      note: 'Not saved by the extension',
    },
    {
      title: 'Solver, builder defaults',
      team: typeof result === 'object' ? result : undefined,
    },
    {
      title: 'Best of the top 3 leaders',
      team: leaderTeams[String(round)],
      note: 'Not saved by the extension',
    },
  ];
  const best = new Set(bestIds);

  return (
    <div className="flex flex-wrap gap-7 justify-center">
      {shown.map(({ title, team, note }) => (
        <div key={title}>
          <h3 className="font-bold">{title}</h3>
          {team ? (
            <TeamColumn
              team={team}
              round={round}
              byId={byId}
              best={best}
              showGamePoints={title !== 'Solver, builder defaults'}
            />
          ) : title.startsWith('Solver') ? (
            <div className="text-sm">
              <button
                className="border rounded px-2 py-1 disabled:opacity-50"
                disabled={solving || !hasOdds || round < 2}
                onClick={solveRound}
              >
                {solving ? 'Solving...' : 'Solve this round'}
              </button>
              <p className="mt-1 text-gray-500 max-w-56">
                {typeof result === 'string'
                  ? result
                  : !hasOdds
                    ? 'No bookmaker margins saved for this round.'
                    : 'Predicts from the earlier rounds and the bookmakers’ margins.'}
              </p>
            </div>
          ) : (
            <div className="text-sm text-gray-500">{note}</div>
          )}
        </div>
      ))}
    </div>
  );
};

const slotLabel = (i: number) => (i === 15 ? '(S)' : i > 15 ? '(s)' : i + 1);

const TeamColumn = ({
  team,
  round,
  byId,
  best,
  showGamePoints,
}: {
  team: MyTeam;
  round: number;
  byId: Map<number, any>;
  best: Set<number>;
  showGamePoints: boolean;
}) => {
  const rows = inShirtOrder(team.teamIds, byId).map((id, i) => {
    const player = byId.get(id);
    const detail = player?.stats?.detail?.find((r: any) => r.numero === round);
    const points = parseFloat(detail?.points || '0') || 0;
    const weight =
      i === 15
        ? detail?.remplacant
          ? 3
          : 0.5
        : i > 15
          ? 0.5
          : id === team.captainId
            ? 2
            : 1;
    return { id, i, player, points, weight };
  });
  const total = rows.reduce((sum, r) => sum + r.points * r.weight, 0);
  const shared = rows.filter((r) => best.has(r.id)).length;

  return (
    <div>
      <table>
        <tbody>
          {rows.map(({ id, i, player, points, weight }) => (
            <tr key={i} className={best.has(id) ? 'bg-green-100' : ''}>
              <td className="pr-2">
                {slotLabel(i)} {id === team.captainId ? '(c)' : ''}
              </td>
              <td className="pr-5">{player?.nom || '-'}</td>
              <td className="pr-5">{player?.trgclub || ''}</td>
              <td className="text-right">{(points * weight).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1">
        Score: {total.toFixed(1)}
        {showGamePoints && team.gamePoints
          ? ` - game ${team.gamePoints.toFixed(1)}`
          : ''}
      </div>
      <div className="text-sm text-gray-500">
        {shared} of 18 in the best team (green)
      </div>
    </div>
  );
};

export default RoundComparison;
