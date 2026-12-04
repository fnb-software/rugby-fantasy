'use client';
import { useMemo, useState } from 'react';
import fantasyModel from '../../../../../2027/top14/minizinc/fantasy_total.mzn';
import getDznFromStats from '../../../../../2027/top14/minizinc/getDznFromStats';
import { solve } from '../../solve';
import { getSolverPool } from '../../team-builder/getSolverPool';
import {
  APPEARANCE_BUCKETS,
  applyMinAppearances,
  getActualMargins,
  getPredictionErrors,
  getTestableRounds,
  mean,
  predictRound,
  scoreTeam,
  withHindsight,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';

type Mode = 'saved' | 'actual';

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'saved', label: 'Your margins' },
  { mode: 'actual', label: 'Actual results' },
];

type TeamScores = {
  round: number;
  saved?: number;
  actual?: number;
  best?: number;
  error?: string;
};

const BacktestRunner = ({
  players,
  fixtures,
  savedMargins,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  savedMargins: Record<string, Margins>;
}) => {
  const [minAppearances, setMinAppearances] = useState(0);
  const [scores, setScores] = useState<TeamScores[]>([]);
  const [scoredWithMin, setScoredWithMin] = useState(0);
  const [fromRound, setFromRound] = useState(2);
  const [running, setRunning] = useState(false);

  // For each round, the predictions under each source of margins (if any)
  const tested = useMemo(
    () =>
      getTestableRounds(players).map((round) => {
        const matches = fixtures[round] ?? [];
        const margins: Record<Mode, Margins | null> = {
          saved: savedMargins[String(round)] ?? null,
          actual: matches.length ? getActualMargins(matches) : null,
        };
        const predict = (m: Margins | null) =>
          m && predictRound({ players, matches, round, margins: m });
        return {
          round,
          saved: predict(margins.saved),
          actual: predict(margins.actual),
          // results don't depend on margins, so any margins do here
          everyone: predictRound({ players, matches, round, margins: {} }),
        };
      }),
    [players, fixtures, savedMargins],
  );

  const errors = MODES.map(({ mode }) =>
    getPredictionErrors(tested.flatMap((t) => t[mode] ?? [])),
  );

  // a round needs at least as much history as the minimum asks for
  const scoredRounds = tested.filter(
    (t) => t.round >= Math.max(fromRound, minAppearances + 1),
  );

  const solveAndScore = async (
    pool: Prediction[],
    predictions: Prediction[],
  ) => {
    const { teamIds, captainId } = await solve({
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
    return scoreTeam({ teamIds, captainId, predictions });
  };

  const run = async () => {
    setRunning(true);
    setScores([]);
    setScoredWithMin(minAppearances);
    for (const t of scoredRounds) {
      const result: TeamScores = { round: t.round };
      try {
        result.best = await solveAndScore(
          withHindsight(t.everyone),
          t.everyone,
        );
        for (const { mode } of MODES) {
          const predictions = t[mode];
          if (!predictions) continue;
          result[mode] = await solveAndScore(
            applyMinAppearances(predictions, minAppearances),
            predictions,
          );
        }
      } catch (e) {
        console.error(`Backtest of round ${t.round} failed`, e);
        result.error = 'No team found';
      }
      setScores((previous) => [...previous, result]);
    }
    setRunning(false);
  };

  const missingSaved = tested.filter((t) => !t.saved).map((t) => t.round);
  const missingActual = tested.filter((t) => !t.actual).map((t) => t.round);

  // average share of the best possible score, over the rounds a mode covers
  const averageShare = (mode: Mode) => {
    const share = mean(
      scores.flatMap((s) =>
        s[mode] !== undefined && s.best ? [s[mode]! / s.best] : [],
      ),
    );
    return share === null ? '-' : `${(share * 100).toFixed(0)}%`;
  };

  return (
    <div className="p-6 flex flex-col gap-6 text-sm">
      <h1 className="text-xl font-bold">Backtest</h1>
      <div className="max-w-2xl flex flex-col gap-2">
        <p>
          Each round is predicted from earlier rounds only, with the same
          formula and solver model as the team builder.
        </p>
        <p className="text-gray-600">
          Limits: who started or came off the bench stands in for the
          teamsheet, and there is no budget or ownership restriction. Refresh
          with &quot;All players&quot; first, or stale players skew the result.
        </p>
      </div>

      {tested.length === 0 && <p>No round to test yet.</p>}
      {missingSaved.length > 0 && (
        <p className="text-amber-800">
          No saved margins for round {missingSaved.join(', ')}.
        </p>
      )}
      {missingActual.length > 0 && (
        <p className="text-amber-800">
          No actual results for round {missingActual.join(', ')}. Update
          rounds.js (npm run update:rounds) and redeploy.
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Player prediction error</h2>
        <p className="text-gray-600">
          Error is the average miss in points. Bias above 0 means predictions
          are too high. The two sources may cover different rounds.
        </p>
        <table className="text-right">
          <thead>
            <tr>
              <th className="pr-4 text-left">Earlier appearances</th>
              {MODES.map(({ mode, label }) => (
                <th key={mode} colSpan={3} className="px-4">
                  {label}
                </th>
              ))}
            </tr>
            <tr>
              <th></th>
              {MODES.map(({ mode }) => [
                <th key={`${mode}-n`} className="pl-4">
                  Players
                </th>,
                <th key={`${mode}-error`} className="pl-4">
                  Error
                </th>,
                <th key={`${mode}-bias`} className="pl-4">
                  Bias
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {APPEARANCE_BUCKETS.map((bucket) => (
              <tr key={bucket}>
                <td className="pr-4 text-left">{bucket}</td>
                {errors.map((byBucket, i) => [
                  <td key={`${i}-n`}>{byBucket[bucket].count}</td>,
                  <td key={`${i}-error`}>
                    {format(byBucket[bucket].meanError)}
                  </td>,
                  <td key={`${i}-bias`}>{format(byBucket[bucket].bias)}</td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-2 items-start">
        <h2 className="font-bold">Solver team score</h2>
        <label>
          Min earlier appearances (0 = what the team builder does){' '}
          <input
            type="number"
            min={0}
            value={minAppearances}
            onChange={(e) => setMinAppearances(parseInt(e.target.value) || 0)}
            className="border rounded px-2 py-1 w-16"
          />
        </label>
        <label>
          From round{' '}
          <input
            type="number"
            min={2}
            value={fromRound}
            onChange={(e) => setFromRound(parseInt(e.target.value) || 2)}
            className="border rounded px-2 py-1 w-16"
          />
        </label>
        <p className="text-gray-600">
          To compare two minimums, start both from the same round.
        </p>
        <button
          onClick={run}
          disabled={running || scoredRounds.length === 0}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {running
            ? `Solving ${scores.length + 1}/${scoredRounds.length}…`
            : 'Run backtest'}
        </button>
        {scores.length > 0 && (
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">
                  Round (min appearances {scoredWithMin})
                </th>
                {MODES.map(({ mode, label }) => (
                  <th key={mode} className="pl-4">
                    {label}
                  </th>
                ))}
                <th className="pl-4">Best possible</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((s) => (
                <tr key={s.round}>
                  <td className="text-left">
                    {s.round} {s.error}
                  </td>
                  <td>{format(s.saved)}</td>
                  <td>{format(s.actual)}</td>
                  <td>{format(s.best)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="text-left">Average share of best</td>
                <td>{averageShare('saved')}</td>
                <td>{averageShare('actual')}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
};

const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);

export default BacktestRunner;
