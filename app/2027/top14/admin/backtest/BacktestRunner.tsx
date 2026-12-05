'use client';
import { useMemo, useRef, useState } from 'react';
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
  getTopPredictions,
  getTypicalScores,
  mean,
  predictRound,
  scoreTeam,
  withHindsight,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { formatReport } from './formatReport';
import { MarginsSections } from './MarginsSections';
import { getMarginCalls } from './margins';
import { PicksSections, ShirtNumberSection } from './PicksSections';
import { getShirtStarts, type Lineups } from './shirtNumbers';
import {
  getShirtModel,
  getShirtModifier,
} from '../../team-builder/shirtModifier';
import {
  getVenueModel,
  getVenueModifier,
} from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import type { MyTeams } from '../../myTeam';
import TableScroll from './TableScroll';

type Mode = 'none' | 'saved' | 'actual';
type Method = 'current' | 'blended' | 'shirt' | 'venue' | 'thin' | 'all';

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'none', label: 'No margins' },
  { mode: 'saved', label: 'Your margins' },
  { mode: 'actual', label: 'Actual results' },
];
const METHODS: { method: Method; label: string }[] = [
  { method: 'current', label: 'Current' },
  { method: 'blended', label: 'Blended' },
  { method: 'shirt', label: 'Current + shirt' },
  { method: 'venue', label: 'Current + home' },
  { method: 'thin', label: 'Current + thin' },
  // what the team builder does by default: home and thin, no shirt
  { method: 'all', label: 'Team builder' },
];
// per round
const TOP = { starters: 30, subs: 10 };

type TeamScores = {
  round: number;
  teams: Partial<Record<`${Method}:${Mode}`, number>>;
  best?: number;
  error?: string;
};

const BacktestRunner = ({
  players,
  fixtures,
  savedMargins,
  lineups = {},
  myTeams = {},
  bookMargins = {},
  priceMargins = {},
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  savedMargins: Record<string, Margins>;
  lineups?: Lineups;
  myTeams?: MyTeams;
  bookMargins?: Record<string, Margins>;
  priceMargins?: Record<string, Margins>;
}) => {
  const [minAppearances, setMinAppearances] = useState(0);
  const [blendWeight, setBlendWeight] = useState(3);
  const [scores, setScores] = useState<TeamScores[]>([]);
  const [scoredWith, setScoredWith] = useState({ min: 0, weight: 3 });
  const [fromRound, setFromRound] = useState(2);
  const [running, setRunning] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);

  // For each round, the predictions of each method under each source of
  // margins (null when that source has nothing for the round)
  const shirtStarts = useMemo(
    () => getShirtStarts(players, lineups).starts,
    [players, lineups],
  );
  const tested = useMemo(
    () =>
      getTestableRounds(players).map((round) => {
        const matches = fixtures[round] ?? [];
        const margins: Record<Mode, Margins | null> = {
          none: {},
          saved: savedMargins[String(round)] ?? null,
          actual: matches.length ? getActualMargins(matches) : null,
        };
        const typical = getTypicalScores(players, round);
        // fitted on earlier rounds, applied to the numbers worn in this one
        const model = getShirtModel(
          shirtStarts.filter((s) => s.round < round),
        );
        const numbers = new Map(
          shirtStarts
            .filter((s) => s.round === round)
            .map((s) => [s.playerId, s.number]),
        );
        const shirtAdjustment = (p: any, minutes: number) =>
          getShirtModifier({
            model,
            playerId: p.id,
            position: p.position,
            number: numbers.get(p.id),
            minutes,
          })?.delta ?? 0;
        const venueModel = getVenueModel(players, fixtures, round);
        const venueAdjustment = (
          p: any,
          _minutes: number,
          fixture: { isHome: boolean; margin: number },
        ) =>
          getVenueModifier({ model: venueModel, playerId: p.id, ...fixture });
        const adjustments = {
          current: undefined,
          blended: undefined,
          shirt: shirtAdjustment,
          venue: venueAdjustment,
          thin: undefined,
          all: venueAdjustment,
        };
        const predict = (method: Method) =>
          Object.fromEntries(
            MODES.map(({ mode }) => {
              const m = margins[mode];
              return [
                mode,
                m &&
                  predictRound({
                    players,
                    matches,
                    round,
                    margins: m,
                    blend:
                      method === 'blended'
                        ? { typical, weight: blendWeight }
                        : method === 'thin' || method === 'all'
                        ? {
                            typical,
                            weight: THIN_WEIGHT,
                            maxCount: THIN_MAX_COUNT,
                          }
                        : undefined,
                    starterAdjustment: adjustments[method],
                  }),
              ];
            }),
          ) as Record<Mode, Prediction[] | null>;
        return {
          round,
          current: predict('current'),
          blended: predict('blended'),
          shirt: predict('shirt'),
          venue: predict('venue'),
          thin: predict('thin'),
          all: predict('all'),
        };
      }),
    [players, fixtures, savedMargins, blendWeight, shirtStarts],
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
    setScoredWith({ min: minAppearances, weight: blendWeight });
    for (const t of scoredRounds) {
      const result: TeamScores = { round: t.round, teams: {} };
      try {
        // results don't depend on margins, so any predictions do here
        const everyone = t.current.none!;
        result.best = await solveAndScore(withHindsight(everyone), everyone);
        for (const { method } of METHODS) {
          for (const { mode } of MODES) {
            const predictions = t[method][mode];
            if (!predictions) continue;
            result.teams[`${method}:${mode}`] = await solveAndScore(
              applyMinAppearances(predictions, minAppearances),
              predictions,
            );
          }
        }
      } catch (e) {
        console.error(`Backtest of round ${t.round} failed`, e);
        result.error = 'No team found';
      }
      setScores((previous) => [...previous, result]);
    }
    setRunning(false);
  };

  // copies what the tables show, so it can't drift from the screen
  const copyResults = async () => {
    const tables = Array.from(
      pageRef.current!.querySelectorAll('table'),
      (table) => ({
        title: table.closest('section')?.querySelector('h2')?.textContent ?? '',
        rows: Array.from(table.rows, (row) =>
          Array.from(row.cells, (cell) => ({
            text: cell.textContent ?? '',
            colSpan: cell.colSpan,
          })),
        ),
      }),
    );
    const notes = [`Error tables: blend ${blendWeight}.`];
    if (scores.length) {
      notes.push(
        `Team scores: min appearances ${scoredWith.min}, blend ${scoredWith.weight}.`,
      );
    }
    if (running) {
      notes.push('Team scores are incomplete: the run had not finished.');
    }
    try {
      await navigator.clipboard.writeText(formatReport(notes, tables));
      setCopyStatus(running ? 'Copied (run not finished)' : 'Copied');
    } catch (e) {
      console.error('Copy failed', e);
      setCopyStatus('Copy failed');
    }
  };

  const missingSaved = tested.filter((t) => !t.current.saved);
  const missingActual = tested.filter((t) => !t.current.actual);
  const roundList = (list: { round: number }[]) =>
    list.map((t) => t.round).join(', ');

  // average share of the best possible score, over the rounds a column covers
  const averageShare = (key: `${Method}:${Mode}`) => {
    const share = mean(
      scores.flatMap((s) =>
        s.teams[key] !== undefined && s.best ? [s.teams[key]! / s.best] : [],
      ),
    );
    return percent(share);
  };

  return (
    <div
      ref={pageRef}
      // a set width: the centring layouts would otherwise grow with the widest
      // table and push the page off the left edge
      className="w-[calc(100vw-4rem)] lg:w-[calc(100vw-13rem)] p-6 flex flex-col gap-6 text-sm"
    >
      <h1 className="text-xl font-bold">Backtest</h1>
      <div className="flex items-center gap-2">
        <button
          onClick={copyResults}
          className="rounded px-3 py-1 bg-slate-200 hover:bg-slate-300"
        >
          Copy results
        </button>
        <span role="status">{copyStatus}</span>
      </div>
      <div className="max-w-2xl flex flex-col gap-2">
        <p>
          Each round is predicted from earlier rounds only, and solved with the
          team builder&apos;s solver model.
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
          No saved margins for round {roundList(missingSaved)}.
        </p>
      )}
      {missingActual.length > 0 && (
        <p className="text-amber-800">
          No actual results for round {roundList(missingActual)}. Update
          rounds.js (npm run update:rounds) and redeploy.
        </p>
      )}

      <div className="max-w-2xl flex flex-col gap-2">
        <label>
          Blend: typical score counts as{' '}
          <input
            type="number"
            min={0}
            value={blendWeight}
            disabled={running}
            onChange={(e) =>
              setBlendWeight(Math.max(0, parseFloat(e.target.value) || 0))
            }
            className="border rounded px-2 py-1 w-16"
          />{' '}
          matches
        </label>
        <p className="text-gray-600">
          &quot;Current&quot; is the team builder&apos;s formula.
          &quot;Blended&quot; mixes each player&apos;s individual average with
          the typical score for their position and role in earlier rounds. &quot;No
          margins&quot; treats every match as a draw.
        </p>
      </div>

      <MarginsSections
        calls={getMarginCalls(
          fixtures,
          savedMargins,
          bookMargins,
          priceMargins,
        )}
      />

      <ErrorTable
        title="Player prediction error"
        description="Actual is the average points scored. Error is the average miss. Bias above 0 means predictions are too high."
        tested={tested}
        select={(predictions) => predictions}
      />
      <ErrorTable
        title="Top predictions only"
        description={`The ${TOP.starters} highest predicted starters and ${TOP.subs} highest predicted subs of each round. Each method picks its own players, so compare Actual: higher means better picks.`}
        tested={tested}
        select={(predictions) => getTopPredictions(predictions, TOP)}
      />

      <PicksSections
        players={players}
        rounds={tested.map((t) => t.round)}
        fixtures={fixtures}
        savedMargins={savedMargins}
        myTeams={myTeams}
        adjusted={Object.fromEntries(
          tested.map((t) => [
            t.round,
            {
              shirt: t.shirt.saved,
              venue: t.venue.saved,
              thin: t.thin.saved,
              all: t.all.saved,
            },
          ]),
        )}
      />

      <ShirtNumberSection players={players} lineups={lineups} />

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
          To compare two settings, start both from the same round. Each round
          needs up to 19 solves, so this takes a while.
        </p>
        <button
          onClick={run}
          disabled={running || scoredRounds.length === 0}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {running
            ? `Solving round ${scores.length + 1}/${scoredRounds.length}…`
            : 'Run backtest'}
        </button>
        {scores.length > 0 && (
          <TableScroll>
            <table className="text-right">
              <thead>
                <tr>
                  <th></th>
                  {METHODS.map(({ method, label }) => (
                    <th key={method} colSpan={MODES.length} className="px-4">
                      {label}
                    </th>
                  ))}
                  <th></th>
                  <th></th>
                </tr>
                <tr>
                  <th className="text-left">Round</th>
                  {METHODS.flatMap(({ method }) =>
                    MODES.map(({ mode, label }) => (
                      <th key={`${method}:${mode}`} className="pl-4">
                        {label}
                      </th>
                    )),
                  )}
                  <th className="pl-4">Best possible</th>
                  <th className="pl-4">Your team</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((s) => (
                  <tr key={s.round}>
                    <td className="text-left">
                      {s.round} {s.error}
                    </td>
                    {METHODS.flatMap(({ method }) =>
                      MODES.map(({ mode }) => (
                        <td key={`${method}:${mode}`}>
                          {format(s.teams[`${method}:${mode}`])}
                        </td>
                      )),
                    )}
                    <td>{format(s.best)}</td>
                    <td>{format(myTeams[String(s.round)]?.gamePoints)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="text-left">Average share of best</td>
                  {METHODS.flatMap(({ method }) =>
                    MODES.map(({ mode }) => (
                      <td key={`${method}:${mode}`}>
                        {averageShare(`${method}:${mode}`)}
                      </td>
                    )),
                  )}
                  <td></td>
                  <td>
                    {percent(
                      mean(
                        scores.flatMap((s) => {
                          const mine = myTeams[String(s.round)];
                          return mine && s.best
                            ? [mine.gamePoints / s.best]
                            : [];
                        }),
                      ),
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
        )}
        {scores.length > 0 && (
          <p className="text-gray-600">
            Run with min appearances {scoredWith.min}, blend {scoredWith.weight}.
          </p>
        )}
      </section>
    </div>
  );
};

const ErrorTable = ({
  title,
  description,
  tested,
  select,
}: {
  title: string;
  description: string;
  tested: Record<Method, Record<Mode, Prediction[] | null>>[];
  // applied to each round separately
  select: (predictions: Prediction[]) => Prediction[];
}) => (
  <section className="flex flex-col gap-2">
    <h2 className="font-bold">{title}</h2>
    <p className="text-gray-600 max-w-2xl">{description}</p>
    <TableScroll>
      <table className="text-right">
        <thead>
          <tr>
            <th></th>
            <th></th>
            {METHODS.map(({ method, label }) => (
              <th key={method} colSpan={4} className="px-4">
                {label}
              </th>
            ))}
          </tr>
          <tr>
            <th className="pr-4 text-left">Margins</th>
            <th className="pr-4 text-left">Earlier appearances</th>
            {METHODS.flatMap(({ method }) =>
              ['Players', 'Actual', 'Error', 'Bias'].map((heading) => (
                <th key={`${method}-${heading}`} className="pl-4">
                  {heading}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {MODES.flatMap(({ mode, label }) => {
            const errors = METHODS.map(({ method }) =>
              getPredictionErrors(
                tested.flatMap((t) => {
                  const predictions = t[method][mode];
                  return predictions ? select(predictions) : [];
                }),
              ),
            );
            return APPEARANCE_BUCKETS.map((bucket) => (
              <tr key={`${mode}-${bucket}`}>
                <td className="pr-4 text-left">{label}</td>
                <td className="pr-4 text-left">{bucket}</td>
                {errors.flatMap((byBucket, i) => {
                  const stats = byBucket[bucket];
                  return [
                    <td key={`${i}-n`}>{stats.count}</td>,
                    <td key={`${i}-actual`}>{format(stats.actual)}</td>,
                    <td key={`${i}-error`}>{format(stats.meanError)}</td>,
                    <td key={`${i}-bias`}>{format(stats.bias)}</td>,
                  ];
                })}
              </tr>
            ));
          })}
        </tbody>
      </table>
    </TableScroll>
  </section>
);

const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);

export default BacktestRunner;
