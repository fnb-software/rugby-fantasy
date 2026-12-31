'use client';
import { useMemo, useState } from 'react';
import type { Margins, Match } from './admin/backtest/backtest';
import {
  DEFAULT_OPTIONS,
  describeOptions,
  getBuilderPrediction,
  OPTION_GROUPS,
  type BuilderOptions,
} from './team-builder/builderPrediction';
import { solveTeam } from './admin/backtest/teamScore';
import type { MyTeam, MyTeams } from './myTeam';
import { getTeamScorer } from './myTeamScore';
import { getActualAppearance } from './team-builder/actualAppearance';
import { inShirtOrder } from './inShirtOrder';
import ParameterGroup from './team-builder/ParameterGroup';
import type { BenchStartsOverride } from './team-builder/builderSettings';

export type Comparison = {
  players: any[];
  fixtures: Record<number, Match[]>;
  // home margins by home club, by round
  bookMargins: Record<string, Margins>;
  // your real team and the best of the top 3 leaders, by round
  myTeams: MyTeams;
  leaderTeams: MyTeams;
};

type Solved = { label: string; team?: MyTeam; error?: string };

// Under a past round's best team: what you picked, what the solver picks from the
// earlier rounds with the builder options you tick (each solve adds a team, to
// compare options) and the best of the top 3 leaders. All are scored the same
// way, on the points the players really made.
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
  const [solved, setSolved] = useState<Solved[]>([]);
  const [options, setOptions] = useState<BuilderOptions>(DEFAULT_OPTIONS);
  const [solving, setSolving] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const scoreOf = useMemo(() => getTeamScorer(players), [players]);
  const hasStats = players.some((p) => getActualAppearance(p, round));
  const hasOdds = Object.keys(bookMargins[String(round)] ?? {}).length > 0;
  const label = describeOptions(options);

  const solveRound = async () => {
    setSolving(true);
    let result: Solved;
    try {
      const predictions = getBuilderPrediction({
        players,
        fixtures,
        bookMargins: bookMargins[String(round)],
        round,
        options,
      });
      if (!predictions) throw new Error('No margins');
      const { teamIds, captainId } = await solveTeam(predictions);
      result = { label, team: { teamIds, captainId } };
    } catch (e) {
      console.error(`Solver for round ${round} failed`, e);
      result = { label, error: 'No team found' };
    }
    // the same options again replace their team
    setSolved((s) => [...s.filter((x) => x.label !== label), result]);
    setSolving(false);
  };

  const best = new Set(bestIds);
  const mine = myTeams[String(round)];
  const leader = leaderTeams[String(round)];

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
        <span className="basis-full text-center font-bold">
          Solver with the builder options:
        </span>
        <div className="flex basis-full justify-center">
          <div className="flex flex-col gap-3">
            {OPTION_GROUPS.map((group) => {
              const promising = group.promising;
              return (
                <ParameterGroup
                  key={group.title}
                  title={group.title}
                  promising={
                    promising ? (
                      <label className="flex items-center gap-1">
                        {promising.label}
                        <select
                          className="rounded border border-slate-300 bg-white px-1 py-0.5 disabled:opacity-50"
                          value={options[promising.key]}
                          disabled={!options[promising.master]}
                          title={
                            !options[promising.master]
                              ? promising.disabledTooltip
                              : undefined
                          }
                          onChange={(e) =>
                            setOptions((o) => ({
                              ...o,
                              [promising.key]:
                                e.target.value as BenchStartsOverride,
                            }))
                          }
                        >
                          {promising.options.map(({ value, label }) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : undefined
                  }
                >
                  {group.options.map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={options[key]}
                        onChange={(e) =>
                          setOptions((o) => ({
                            ...o,
                            [key]: e.target.checked,
                          }))
                        }
                      />
                      {label}
                    </label>
                  ))}
                </ParameterGroup>
              );
            })}
          </div>
        </div>
        <button
          className="border rounded px-2 py-1 disabled:opacity-50"
          disabled={solving || !hasOdds || round < 2}
          onClick={solveRound}
        >
          {solving ? 'Solving...' : 'Solve this round'}
        </button>
        {solved.length > 0 && (
          <button className="underline" onClick={() => setSolved([])}>
            Clear solver teams
          </button>
        )}
        <span className="basis-full text-center text-gray-500">
          {!hasOdds
            ? 'No bookmaker margins saved for this round.'
            : 'Predicts from the earlier rounds and the bookmakers’ margins. Solve with other options to add a team and compare.'}
        </span>
        <span className="basis-full text-center text-gray-500">
          {hasStats
            ? 'Every team is scored on the stats of your last “Refresh players”.'
            : 'No player stats for this round: use “Refresh players” in the extension.'}
        </span>
      </div>
      <div className="flex flex-wrap gap-7 justify-center">
        <div>
          <h3 className="font-bold">Your team</h3>
          {mine ? (
            <TeamColumn team={mine} score={scoreOf(mine, round)} round={round} byId={byId} best={best} />
          ) : (
            <div className="text-sm text-gray-500">Not saved by the extension</div>
          )}
        </div>
        {solved.map(({ label: name, team, error }) => (
          <div key={name}>
            <h3 className="font-bold">Solver: {name}</h3>
            {team ? (
              <TeamColumn team={team} score={scoreOf(team, round)} round={round} byId={byId} best={best} />
            ) : (
              <div className="text-sm text-gray-500">{error}</div>
            )}
          </div>
        ))}
        <div>
          <h3 className="font-bold">Best of the top 3 leaders</h3>
          {leader ? (
            <TeamColumn team={leader} score={scoreOf(leader, round)} round={round} byId={byId} best={best} />
          ) : (
            <div className="text-sm text-gray-500">
              {hasStats ? 'Not saved by the extension' : 'No stats to pick the best from'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const slotLabel = (i: number) => (i === 15 ? '(S)' : i > 15 ? '(s)' : i + 1);

const TeamColumn = ({
  team,
  score,
  round,
  byId,
  best,
}: {
  team: MyTeam;
  // undefined without stats for the round
  score?: number;
  round: number;
  byId: Map<number, any>;
  best: Set<number>;
}) => {
  const rows = inShirtOrder(team.teamIds, byId).map((id, i) => {
    const player = byId.get(id);
    const actual = player && getActualAppearance(player, round);
    const points = actual?.points ?? 0;
    const weight =
      i === 15
        ? actual && !actual.started
          ? 3
          : 0.5
        : i > 15
          ? 0.5
          : id === team.captainId
            ? 2
            : 1;
    return { id, i, player, points, weight };
  });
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
              <td className="text-right">
                {score === undefined ? '-' : (points * weight).toFixed(1)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1">
        Score: {score === undefined ? '-' : score.toFixed(1)}
      </div>
      <div className="text-sm text-gray-500">
        {shared} of 18 in the best team (green)
      </div>
    </div>
  );
};

export default RoundComparison;
