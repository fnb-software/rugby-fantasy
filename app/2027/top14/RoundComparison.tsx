'use client';
import { useMemo, useState } from 'react';
import {
  predictRound,
  withHindsight,
  type Margins,
  type Match,
} from './admin/backtest/backtest';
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
import MissingInputsNote from './MissingInputsNote';
import { getWetClubs } from './matchHints';
import { getHighScoringClubs } from './referees';
import type { Weather } from './weather';
import ParameterGroup, {
  PromisingSelect,
} from './team-builder/ParameterGroup';
import {
  NO_TRY_OBJECTIVE_LABEL,
  getPastRoundObjectiveOverrides,
  getRoundCompletion,
} from './noTryObjective';

export type Comparison = {
  players: any[];
  fixtures: Record<number, Match[]>;
  // home margins by home club, by round
  bookMargins: Record<string, Margins>;
  // as saved from the admin page: by round, then home club
  weather: Record<string, Record<string, Weather>>;
  referees: Record<string, Record<string, string>>;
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
  const matches = fixtures[round] ?? [];
  const weather = comparison.weather[String(round)] ?? {};
  const referees = comparison.referees[String(round)] ?? {};
  const [solved, setSolved] = useState<Solved[]>([]);
  const [noTryResult, setNoTryResult] = useState<Solved | undefined>();
  const [noTrySolving, setNoTrySolving] = useState(false);
  const [options, setOptions] = useState<BuilderOptions>(DEFAULT_OPTIONS);
  const [solving, setSolving] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const scoreOf = useMemo(() => getTeamScorer(players), [players]);
  const hasStats = players.some((p) => getActualAppearance(p, round));
  const hasOdds = Object.keys(bookMargins[String(round)] ?? {}).length > 0;
  const label = describeOptions(options);
  const completion = useMemo(
    () => getRoundCompletion({ players, fixtures, round }),
    [players, fixtures, round],
  );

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
        wetClubs: getWetClubs(matches, weather),
        refereeClubs: getHighScoringClubs(matches, referees),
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

  const solveNoTryRound = async () => {
    setNoTrySolving(true);
    try {
      // Best-possible hindsight predictions, built from the original snapshot.
      // solveTeam applies the same normal getSolverPool as every other caller.
      const predictions = withHindsight(
        predictRound({
          players,
          matches: fixtures[round] ?? [],
          round,
          margins: {},
        }),
      );
      if (!predictions.length) {
        throw new Error(
          'No-try objective experiment: no raw player details for this round.',
        );
      }
      const objectiveOverrides = getPastRoundObjectiveOverrides({
        players,
        predictions,
        round,
      });
      const { teamIds, captainId } = await solveTeam(
        predictions,
        objectiveOverrides,
      );
      setNoTryResult({
        label: NO_TRY_OBJECTIVE_LABEL,
        team: { teamIds, captainId },
      });
    } catch (e) {
      setNoTryResult({
        label: NO_TRY_OBJECTIVE_LABEL,
        error: e instanceof Error ? e.message : 'No team found',
      });
    } finally {
      setNoTrySolving(false);
    }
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
            {OPTION_GROUPS.map((group) => (
              <ParameterGroup
                key={group.title}
                title={group.title}
                promising={group.promising?.map(
                  ({ key, label, options: choices, master }) => (
                    <PromisingSelect
                      key={key}
                      label={label}
                      value={options[key]}
                      options={choices}
                      disabledTitle={
                        master && !options[master.key]
                          ? master.disabledTooltip
                          : undefined
                      }
                      onChange={(value) =>
                        setOptions((o) => ({ ...o, [key]: value }))
                      }
                    />
                  ),
                )}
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
            ))}
          </div>
        </div>
        <div className="flex basis-full justify-center">
          <MissingInputsNote
            matches={matches}
            weather={options.wet ? weather : undefined}
            referees={options.referee ? referees : undefined}
          />
        </div>
        <button
          className="border rounded px-2 py-1 disabled:opacity-50"
          disabled={solving || !hasOdds || round < 2}
          onClick={solveRound}
        >
          {solving ? 'Solving...' : 'Solve this round'}
        </button>
        <button
          className="border rounded px-2 py-1 disabled:opacity-50"
          disabled={noTrySolving || !completion.complete}
          onClick={solveNoTryRound}
          aria-busy={noTrySolving}
        >
          {NO_TRY_OBJECTIVE_LABEL}
        </button>
        {!completion.complete && (
          <span className="basis-full text-center text-gray-500">
            No-try objective experiment unavailable: {completion.reason}.
          </span>
        )}
        {(solved.length > 0 || noTryResult) && (
          <button
            className="underline"
            onClick={() => {
              setSolved([]);
              setNoTryResult(undefined);
            }}
          >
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
        {noTryResult && (
          <div key={NO_TRY_OBJECTIVE_LABEL}>
            <h3 className="font-bold">{NO_TRY_OBJECTIVE_LABEL}</h3>
            {noTryResult.team ? (
              <TeamColumn
                team={noTryResult.team}
                score={scoreOf(noTryResult.team, round)}
                round={round}
                byId={byId}
                best={best}
              />
            ) : (
              <div className="text-sm text-gray-500">{noTryResult.error}</div>
            )}
          </div>
        )}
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
