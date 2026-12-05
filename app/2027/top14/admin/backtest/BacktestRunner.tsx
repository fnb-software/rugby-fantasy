'use client';
import { useMemo, useRef, useState } from 'react';
import fantasyModel from '../../../../../2027/top14/minizinc/fantasy_total.mzn';
import getDznFromStats from '../../../../../2027/top14/minizinc/getDznFromStats';
import { solve } from '../../solve';
import { getSolverPool } from '../../team-builder/getSolverPool';
import {
  applyMinAppearances,
  getTestableRounds,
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
import { getMarginCalls, getUsualHomeMargin } from './margins';
import { PicksSections } from './PicksSections';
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
import Explanation from './Explanation';
import TableScroll from './TableScroll';

// whose margins the teams are solved with
type Mode = 'saved' | 'book';
type Method = 'current' | 'shirt' | 'venue' | 'thin' | 'all';
type TeamKey = `${Method}:${Mode}`;

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'saved', label: 'Yours' },
  { mode: 'book', label: 'Bookmakers' },
];
const METHODS: { method: Method; label: string }[] = [
  { method: 'current', label: 'Current' },
  { method: 'venue', label: 'Current + home' },
  { method: 'thin', label: 'Current + thin' },
  { method: 'shirt', label: 'Current + shirt' },
  // what the team builder does by default: home and thin, no shirt
  { method: 'all', label: 'Team builder' },
];
const TEAM_KEYS = METHODS.flatMap(({ method }) =>
  MODES.map(({ mode }): TeamKey => `${method}:${mode}`),
);

type TeamScores = {
  round: number;
  teams: Partial<Record<TeamKey, number>>;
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
  const [scores, setScores] = useState<TeamScores[]>([]);
  const [scoredWith, setScoredWith] = useState(0);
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
          saved: savedMargins[String(round)] ?? null,
          book: toClubMargins(
            matches,
            bookMargins[String(round)],
            getUsualHomeMargin(fixtures, round) ?? 0,
          ),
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
                      method === 'thin' || method === 'all'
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
          // results don't depend on margins, so none are needed here
          everyone: predictRound({ players, matches, round, margins: {} }),
          current: predict('current'),
          shirt: predict('shirt'),
          venue: predict('venue'),
          thin: predict('thin'),
          all: predict('all'),
        };
      }),
    [players, fixtures, savedMargins, bookMargins, shirtStarts],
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
    setScoredWith(minAppearances);
    for (const t of scoredRounds) {
      const result: TeamScores = { round: t.round, teams: {} };
      try {
        result.best = await solveAndScore(
          withHindsight(t.everyone),
          t.everyone,
        );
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
    const notes: string[] = [];
    if (scores.length) {
      notes.push(`Team scores: min appearances ${scoredWith}.`);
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
  const missingBook = tested.filter((t) => !t.current.book);
  const roundList = (list: { round: number }[]) =>
    list.map((t) => t.round).join(', ');

  // averages use the rounds every column has, so they compare like with like
  const filled = TEAM_KEYS.filter((key) =>
    scores.some((s) => s.teams[key] !== undefined),
  );
  const comparable = scores.filter(
    (s) => s.best && filled.every((key) => s.teams[key] !== undefined),
  );
  const averageShare = (points: (s: TeamScores) => number | undefined) =>
    percent(
      mean(
        comparable.flatMap((s) => {
          const value = points(s);
          return value === undefined ? [] : [value / s.best!];
        }),
      ),
    );

  return (
    <div
      ref={pageRef}
      // a set width: the centring layouts would otherwise grow with the widest
      // table and push the page off the left edge
      className="w-[calc(100vw-4rem)] lg:w-[calc(100vw-13rem)] p-6 flex flex-col gap-6 text-sm"
    >
      <h1 className="text-xl font-bold">Backtest</h1>
      <div className="max-w-2xl flex flex-col gap-2">
        <p>
          This page replays past rounds, predicting each one from earlier rounds
          only, to see what would have worked. Use it to decide what to trust
          when picking: whose margins, which adjustments, which captain and
          supersub method.
        </p>
        <p className="text-gray-600">
          Read it from top to bottom: margins first, since they matter most,
          then the two deciding picks, then whole teams. Early in a season
          there are few rounds, so treat small differences as luck and look
          again after more rounds.
        </p>
        <p className="text-gray-600">
          Limits: who started or came off the bench stands in for the
          teamsheet, and there is no budget or ownership restriction when
          solving. Refresh with &quot;All players&quot; first, or stale players
          skew the result.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={copyResults}
          className="rounded px-3 py-1 bg-slate-200 hover:bg-slate-300"
        >
          Copy results
        </button>
        <span role="status">{copyStatus}</span>
      </div>

      {tested.length === 0 && <p>No round to test yet.</p>}
      {missingSaved.length > 0 && (
        <p className="text-amber-800">
          No saved margins for round {roundList(missingSaved)}.
        </p>
      )}
      {missingBook.length > 0 && (
        <p className="text-amber-800">
          No bookmaker odds for round {roundList(missingBook)}. Fetch them on
          the admin page.
        </p>
      )}

      <MarginsSections
        calls={getMarginCalls(
          fixtures,
          savedMargins,
          bookMargins,
          priceMargins,
        )}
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

      <section className="flex flex-col gap-2 items-start">
        <h2 className="font-bold">Solver team score</h2>
        <Explanation
          why="The test that counts: what the team the solver picks would really have scored. It shows whether an adjustment, or a source of margins, gets you more points."
          read={[
            'Each cell is the real score of the team solved for that round with that method, under your margins or the bookmakers\'.',
            '"Best possible" knows the results, so no method can reach it. "Your team" is what you scored in the game.',
            'The bottom line is the average share of the best possible, over the rounds every column has. Compare columns there, not round by round.',
            'Where one match of a round has no bookmaker odds, it takes the usual home margin.',
            'A few points of share over a handful of rounds is noise. Recheck the adjustments after 4 or 5 more rounds.',
          ]}
        />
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
        <p className="max-w-2xl text-gray-600">
          To compare two settings, start both from the same round. Each round
          needs up to {TEAM_KEYS.length + 1} solves, so this takes a while.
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
                    {TEAM_KEYS.map((key) => (
                      <td key={key}>{format(s.teams[key])}</td>
                    ))}
                    <td>{format(s.best)}</td>
                    <td>{format(myTeams[String(s.round)]?.gamePoints)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="text-left">
                    Average share of best ({comparable.length} rounds)
                  </td>
                  {TEAM_KEYS.map((key) => (
                    <td key={key}>{averageShare((s) => s.teams[key])}</td>
                  ))}
                  <td></td>
                  <td>
                    {averageShare(
                      (s) => myTeams[String(s.round)]?.gamePoints,
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
        )}
        {scores.length > 0 && (
          <p className="text-gray-600">
            Run with min appearances {scoredWith}.
          </p>
        )}
      </section>
    </div>
  );
};

// --- helpers ---

// Bookmaker margins by club, from margins keyed by home club. A fixture without
// odds takes the usual home margin; a round without any gives null.
const toClubMargins = (
  matches: Match[],
  byHomeClub: Margins | undefined,
  fallback: number,
): Margins | null => {
  if (!byHomeClub || !Object.keys(byHomeClub).length) return null;
  return Object.fromEntries(
    matches.flatMap((m) => {
      const margin = byHomeClub[m.clubdom] ?? fallback;
      return [
        [m.clubdom, margin],
        [m.clubext, -margin],
      ];
    }),
  );
};

const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

const format = (value: number | null | undefined) =>
  value === null || value === undefined ? '-' : value.toFixed(1);

export default BacktestRunner;
