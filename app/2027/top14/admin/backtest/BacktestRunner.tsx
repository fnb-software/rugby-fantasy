'use client';
import { useMemo, useRef, useState } from 'react';
import {
  applyMinAppearances,
  getTestableRounds,
  getRoleTypicalScores,
  mean,
  predictRound,
  withHindsight,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { formatReport } from './formatReport';
import { MarginsSections } from './MarginsSections';
import { getMarginCalls, getUsualHomeMargin } from './margins';
import { PicksSections } from './PicksSections';
import BenchAccuracy from './BenchAccuracy';
import { getShirtStarts, type Lineups } from './shirtNumbers';
import {
  getVenueModel,
  getVenueModifier,
} from '../../team-builder/venueModifier';
import { MAX_BENCH_TRIES, MAX_TRIES } from '../../team-builder/projectPlayer';
import { getMarginGap, getResultMargins, moveMargins } from './marginWhatIf';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import type { MyTeams } from '../../myTeam';
import { COMPARABLE, getTeamScores } from '../../myTeamScore';
import type { LeaderTeamList } from '../../myTeam';
import Explanation from './Explanation';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';
import ExperimentRunner from './ExperimentRunner';
import {
  BEST_COLUMN,
  createResultsCache,
  methodColumn,
  type RoundStatus,
  type SavedResults,
} from './savedResults';
import UnsavedRounds from './UnsavedRounds';
import { format, percent, solveAndScore } from './teamScore';
import { toClubMargins } from '../../team-builder/builderPrediction';
import { getBaselines } from '../../team-builder/shortlist';
import { getPlayersBefore } from '../../team-builder/playersBefore';
import { getPriceModels, PRICE_WEIGHT } from '../../team-builder/priceShrink';

type Method =
  | 'current'
  | 'all'
  // predicted for the supersub picks only: they only change bench scores
  | 'minutes'
  | 'noStarts'
  | 'noBenchPrice'
  | 'oneTry'
  | 'half';

// The other methods are still predicted (the bench sections compare them) but
// only these are solved
// `version`: bump it to discard that column's saved scores (savedResults.ts)
const METHODS: { method: Method; label: string; version?: number }[] = [
  { method: 'current', label: 'Plain' },
  // what the team builder does by default: home, price, thin, at most one try a
  // match
  // and bench starts scaled by position, no shirt
  { method: 'all', label: 'Team builder' },
  // hindsight: the builder with margins moved toward the real results, to see
  // what better margins would be worth
  { method: 'half', label: 'Builder, margins half way to the results' },
];
// How far the what-if moves the bookmakers' margins
const MARGIN_SHARE: Partial<Record<Method, number>> = { half: 0.5 };
type TeamScores = {
  round: number;
  teams: Partial<Record<Method, number>>;
  best?: number;
  error?: string;
};

const BacktestRunner = ({
  players,
  fixtures,
  savedMargins,
  lineups = {},
  myTeams = {},
  leaders = {},
  league = {},
  eachLeader = [],
  leagueTeams = [],
  bookMargins = {},
  priceMargins = {},
  wetClubs = {},
  refereeClubs = {},
  recentMinutes = {},
  saved,
  savedUnreadable = false,
  snapshotAt,
  roundStatuses,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  savedMargins: Record<string, Margins>;
  lineups?: Lineups;
  myTeams?: MyTeams;
  // average points of the leaders by round
  leaders?: Record<string, number>;
  // best points of the friends' league's top players by round
  league?: Record<string, number>;
  // each of the top 3 leaders' teams, for their captain and supersub
  eachLeader?: LeaderTeamList[];
  // the teams of the friends' league's top players
  leagueTeams?: MyTeams[];
  bookMargins?: Record<string, Margins>;
  priceMargins?: Record<string, Margins>;
  wetClubs?: Record<number, string[]>;
  refereeClubs?: Record<number, string[]>;
  // by round and player id
  recentMinutes?: Record<number, Record<number, number>>;
  // solved scores from earlier runs, and what may be saved of each round
  saved: SavedResults | null;
  savedUnreadable?: boolean;
  // when the player snapshot was last uploaded, in ms, where known
  snapshotAt?: number;
  roundStatuses: Record<number, RoundStatus>;
}) => {
  const [saveFailed, setSaveFailed] = useState(false);
  // one for the page: both runners read and add to it
  const [results] = useState(() =>
    createResultsCache({
      initial: saved,
      statuses: roundStatuses,
      snapshotAt,
      send: sendResults,
      onSaved: (ok) => setSaveFailed(!ok),
    }),
  );
  const [minAppearances, setMinAppearances] = useState(0);
  const [scores, setScores] = useState<TeamScores[]>([]);
  const [scoredWith, setScoredWith] = useState(0);
  // one for the parameter tables and the solver table; starts at 4, as the
  // experiments did before the two shared it
  const [fromRound, setFromRound] = useState(4);
  const [running, setRunning] = useState(false);
  // held here so that "Run backtest" and last season's solve exclude each other
  const [solvingPast, setSolvingPast] = useState(false);
  // the predictions of every round take seconds: worked out on request, so the
  // page opens at once
  const [ready, setReady] = useState(false);
  const [computing, setComputing] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);

  const shirtStarts = useMemo(
    () => getShirtStarts(players, lineups).starts,
    [players, lineups],
  );
  // every replay uses the bookmakers' margins, by club
  const clubMargins = useMemo(
    () =>
      Object.fromEntries(
        getTestableRounds(players).flatMap((round) => {
          const margins = toClubMargins(
            fixtures[round] ?? [],
            bookMargins[String(round)],
            getUsualHomeMargin(fixtures, round) ?? 0,
          );
          return margins ? [[String(round), margins]] : [];
        }),
      ) as Record<string, Margins>,
    [players, fixtures, bookMargins],
  );
  // The plain prediction of each round (null without odds): all the experiments
  // need, so they work before "Compute predictions"
  const proven = useMemo(
    () =>
      Object.fromEntries(
        getTestableRounds(players).map((round) => {
          const margins = clubMargins[String(round)];
          return [
            round,
            {
              current: margins
                ? predictRound({
                    players,
                    matches: fixtures[round] ?? [],
                    round,
                    margins,
                  })
                : null,
            },
          ];
        }),
      ),
    [players, fixtures, clubMargins],
  );
  // For each round, the predictions of each method (null without odds)
  // worked out one round at a time and kept, so the solver table (which runs
  // on its own) and "Compute predictions" share the work
  const testRound = useMemo(() => {
    const cache = new Map<number, ReturnType<typeof predictAllMethods>>();
    const predictAllMethods = (round: number) => {
        const matches = fixtures[round] ?? [];
        const margins = clubMargins[String(round)];
        const venueModel = getVenueModel(players, fixtures, round);
        const venueAdjustment = (
          p: any,
          _minutes: number,
          fixture: { isHome: boolean; margin: number },
        ) =>
          getVenueModifier({ model: venueModel, playerId: p.id, ...fixture });
        const adjustments = {
          current: undefined,
          all: venueAdjustment,
          minutes: venueAdjustment,
          noStarts: venueAdjustment,
          noBenchPrice: venueAdjustment,
          oneTry: venueAdjustment,
          half: venueAdjustment,
        };
        const results = getResultMargins(matches);
        // the margins a method predicts with; none for a what-if without results
        const marginsOf = (method: Method): Margins | null => {
          const share = MARGIN_SHARE[method];
          if (share === undefined) return margins ?? null;
          return margins && results ? moveMargins(margins, results, share) : null;
        };
        // the builder's settings: its try cap, price pulls, thin records and bench
        // starts
        const likeBuilder = (method: Method) =>
          method === 'all' ||
          method === 'minutes' ||
          method === 'noStarts' ||
          method === 'noBenchPrice' ||
          method === 'oneTry' ||
          method === 'half';
        const baselines = getBaselines(getPlayersBefore(players, round));
        // "oneTry" caps bench tries as the starters', every other the bench's own
        const benchCap = (method: Method) =>
          method === 'oneTry' ? MAX_TRIES : MAX_BENCH_TRIES;
        const capped = (benchMaxTries: number) =>
          getRoleTypicalScores(players, round, {
            maxTries: MAX_TRIES,
            benchMaxTries,
          });
        const cappedTypicals = {
          [MAX_TRIES]: capped(MAX_TRIES),
          [MAX_BENCH_TRIES]: capped(MAX_BENCH_TRIES),
        };
        const priceModels = getPriceModels(players, round, {
          maxTries: MAX_TRIES,
        });
        // the same for every method, so worked out once a round
        const subPriceModels = getPriceModels(players, round, {
          maxTries: MAX_BENCH_TRIES,
          role: 'sub',
        });
        const predict = (method: Method): Prediction[] | null => {
          const used = marginsOf(method);
          return used
            ? predictRound({
                players,
                matches,
                round,
                margins: used,
                maxTries: likeBuilder(method) ? MAX_TRIES : undefined,
                benchMaxTries: likeBuilder(method)
                  ? benchCap(method)
                  : undefined,
                price: likeBuilder(method)
                  ? { models: priceModels, weight: PRICE_WEIGHT }
                  : undefined,
                blend: likeBuilder(method)
                  ? {
                      typical: cappedTypicals[benchCap(method)].thin,
                      weight: THIN_WEIGHT,
                      maxCount: THIN_MAX_COUNT,
                      minutes: baselines,
                    }
                  : undefined,
                subPrice:
                  likeBuilder(method) && method !== 'noBenchPrice'
                    ? {
                        models: subPriceModels,
                        weight: PRICE_WEIGHT,
                      }
                    : undefined,
                benchStarts:
                  likeBuilder(method) && method !== 'noStarts'
                  ? {
                      scale: method === 'minutes' ? 'minutes' : 'position',
                      typical: cappedTypicals[benchCap(method)].bench,
                      minutes: baselines,
                    }
                  : undefined,
                starterAdjustment: adjustments[method],
              })
            : null;
        };
        // average gap of each what-if to the bookmakers, in points a match
        const marginGap = (method: Method) => {
          const used = marginsOf(method);
          return used && margins
            ? getMarginGap(matches, used, margins)
            : undefined;
        };
        return {
          round,
          // results don't depend on margins, so none are needed here
          everyone: predictRound({ players, matches, round, margins: {} }),
          current: proven[round].current,
          all: predict('all'),
          minutes: predict('minutes'),
          noStarts: predict('noStarts'),
          noBenchPrice: predict('noBenchPrice'),
          oneTry: predict('oneTry'),
          half: predict('half'),
          gaps: { half: marginGap('half') } as Partial<
            Record<Method, number>
          >,
        };
    };
    return (round: number) => {
      if (!cache.has(round)) cache.set(round, predictAllMethods(round));
      return cache.get(round)!;
    };
  }, [players, fixtures, clubMargins, proven]);
  const allRounds = useMemo(() => getTestableRounds(players), [players]);
  const tested = useMemo(
    () => (ready ? allRounds.map(testRound) : []),
    [ready, allRounds, testRound],
  );

  const compute = async () => {
    setComputing(true);
    // lets the browser show "Computing…" before the work blocks it
    await new Promise((resolve) => setTimeout(resolve, 50));
    setReady(true);
    setComputing(false);
  };

  // stable, so the sections below keep their own memos between renders
  const testedRounds = useMemo(() => tested.map((t) => t.round), [tested]);
  const adjusted = useMemo(
    () =>
      Object.fromEntries(
        tested.map((t) => [
          t.round,
          { all: t.all, oneTry: t.oneTry, noBenchPrice: t.noBenchPrice },
        ]),
      ),
    [tested],
  );
  const marginCalls = useMemo(
    () => getMarginCalls(fixtures, savedMargins, bookMargins, priceMargins),
    [fixtures, savedMargins, bookMargins, priceMargins],
  );

  // a round needs at least as much history as the minimum asks for
  const scoredRounds = allRounds.filter(
    (round) => round >= Math.max(fromRound, minAppearances + 1),
  );

  const run = async () => {
    setRunning(true);
    setScores([]);
    setScoredWith(minAppearances);
    const saving = results.startRun();
    for (const round of scoredRounds) {
      const result: TeamScores = { round, teams: {} };
      try {
        // lets the page repaint before this round's predictions block it
        await new Promise((resolve) => setTimeout(resolve, 0));
        const t = testRound(round);
        result.best = await saving.score(round, BEST_COLUMN, () =>
          solveAndScore(withHindsight(t.everyone), t.everyone),
        );
        for (const column of METHODS) {
          const predictions = t[column.method];
          if (!predictions) continue;
          result.teams[column.method] = await saving.score(
            round,
            methodColumn(column, minAppearances),
            () =>
              solveAndScore(
                applyMinAppearances(predictions, minAppearances),
                predictions,
              ),
          );
        }
      } catch (e) {
        console.error(`Backtest of round ${round} failed`, e);
        result.error = 'No team found';
      }
      setScores((previous) => [...previous, result]);
      // not waited for: the next round can be solved meanwhile
      void saving.save();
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
    if (!ready) {
      notes.push(
        'Predictions not computed: only the margin tables are included.',
      );
    }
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

  const missingBook = allRounds
    .filter((round) => !proven[round]?.current)
    .map((round) => ({ round }));
  const roundList = (list: { round: number }[]) =>
    list.map((t) => t.round).join(', ');

  // averages use the rounds every column has, so they compare like with like
  const filled = METHODS.filter(({ method }) =>
    scores.some((s) => s.teams[method] !== undefined),
  );
  const comparable = scores.filter(
    (s) =>
      s.best && filled.every(({ method }) => s.teams[method] !== undefined),
  );
  // what each method's margins differ from the bookmakers' over those rounds
  const marginGap = (method: Method) => {
    const gaps = comparable.flatMap((s) => {
      const gap = testRound(s.round).gaps[method];
      return gap === undefined ? [] : [gap];
    });
    if (MARGIN_SHARE[method] === undefined) return '';
    return gaps.length ? mean(gaps)!.toFixed(1) : '';
  };
  const averageShare = (points: (s: TeamScores) => number | undefined) =>
    percent(
      mean(
        comparable.flatMap((s) => {
          const value = points(s);
          return value === undefined ? [] : [value / s.best!];
        }),
      ),
    );

  const yourScores = getTeamScores(myTeams, players, COMPARABLE);
  const yourPoints = (round: number) => yourScores[String(round)];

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
          supersub method. Picks and teams are replayed with the bookmakers&apos;
          margins.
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

      {ready && tested.length === 0 && <p>No round to test yet.</p>}
      {missingBook.length > 0 && (
        <p className="text-amber-800">
          No bookmaker odds for round {roundList(missingBook)}. Fetch them on
          the admin page.
        </p>
      )}

      <MarginsSections calls={marginCalls} />

      <h2 className="text-lg font-bold border-t pt-4">Predictions</h2>
      <p className="max-w-2xl text-gray-600">
        &quot;Compute predictions&quot; predicts every round with each method,
        for the picks and bench sections below, and takes a few seconds.
      </p>
      {!ready && (
        <div className="flex items-center gap-2">
          <button
            onClick={compute}
            disabled={computing}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
          >
            {computing ? 'Computing…' : 'Compute predictions'}
          </button>
        </div>
      )}

      {ready && (
      <>
      <PicksSections
        players={players}
        rounds={testedRounds}
        fixtures={fixtures}
        margins={clubMargins}
        myTeams={myTeams}
        eachLeader={eachLeader}
        leagueTeams={leagueTeams}
        wetClubs={wetClubs}
        refereeClubs={refereeClubs}
        recentMinutes={recentMinutes}
        lineups={lineups}
        adjusted={adjusted}
      />
      <BenchAccuracy
        tested={tested}
        players={players}
        fixtures={fixtures}
        margins={clubMargins}
        lineups={lineups}
      />
      </>
      )}

      <h2 className="text-lg font-bold border-t pt-4">Team scores</h2>
      <p className="max-w-2xl text-gray-600">
        The scores of the solved teams are saved, and &quot;Run backtest&quot;
        and &quot;Run experiments&quot; solve only what is not saved yet. What
        is not saved is solved on every run; the rounds concerned are listed
        below. A saved score, the last played round&apos;s included, is not
        solved again when player stats, odds, weather, referees or imported
        matches are corrected later, or after a transfer or a change of
        position: only odds for a match that had none do that and, until the
        round is settled, a new update of your snapshot by the extension. A round
        is settled once its matches are finished and no players are missing from
        your snapshot; the last played round also needs teamsheets for the next
        one. Its scores are saved as soon as its matches are finished.
      </p>
      <UnsavedRounds
        rounds={allRounds}
        statuses={roundStatuses}
        snapshotAt={snapshotAt}
      />
      {savedUnreadable && (
        <p className="text-amber-800">
          Saved results could not be read, so a run solves them again.
        </p>
      )}
      {saveFailed && (
        <p role="status" className="text-amber-800">
          Results were not saved: they are kept only until the page is
          reloaded.
        </p>
      )}
      <ExperimentRunner
        players={players}
        fixtures={fixtures}
        clubMargins={clubMargins}
        leaders={leaders}
        league={league}
        shirtStarts={shirtStarts}
        proven={proven}
        wetClubs={wetClubs}
        refereeClubs={refereeClubs}
        recentMinutes={recentMinutes}
        results={results}
        backtestRunning={running}
        solvingPast={solvingPast}
        setSolvingPast={setSolvingPast}
        fromRound={fromRound}
        setFromRound={setFromRound}
      >
        <section className="flex flex-col gap-2 items-start">
          <h2 className="font-bold">Solver team score (proven methods)</h2>
          <Explanation
            why="The test that counts: what the team the solver picks would really have scored. It shows whether an adjustment gets you more points."
            read={[
              'Each cell is the real score of the team solved for that round with that method, under the bookmakers\' margins.',
              '"Plain" is the basic formula: a player\'s average individual points in the role, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s settings: no home adjustment, no price pull, no cap on tries, no mix for thin records, no bench starts.',
              '"Team builder" is what the team builder does by default: "Plain" with the home adjustment, at most one try counted a match (half for bench scores), bench starts, and starters\' and bench averages pulled toward what the price implies (the thin-record mix is used where there is no price).',
              'Neither the supersub nor the captain\'s bonus is counted anywhere in this table, yours, the leaders\' and the league\'s included (the captain scores once): both are mostly luck, hid the rest, and have their own comparisons in the sections above. Scores are therefore lower than in the game.',
              '"Best possible" is the team the solver picks knowing the results, then scored the same way (the solver still weighs a supersub, so a slightly higher total may exist). "Your team", the leaders and the league are the teams saved by "Save my picks", scored in the same way on the stats of your last "Refresh players".',
              'The bottom line is the average share of the best possible, over the rounds every column has. Compare columns there, not round by round.',
              'Where one match of a round has no bookmaker odds, it takes the usual home margin.',
              '"Margins half way" uses the results, so it is what better margins would be worth, not a method you can use. Its row shows how far its margins are from the bookmakers (average points a match).',
              'A round with an unplayed match has no result to move toward and is left out of the average.',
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
          <p className="max-w-2xl text-gray-600">
            It starts at the &quot;From round&quot; set above the parameter tables.
            To compare two settings, start both from the same round. A round not
            saved yet needs up to {METHODS.length + 1} solves, so this can take a
            while.
          </p>
          <button
            onClick={run}
            disabled={running || solvingPast || scoredRounds.length === 0}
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
                    <th className="text-left">Round</th>
                    {METHODS.map(({ method, label }) => (
                      <th
                        key={method}
                        className={method === 'all' ? REFERENCE_COLUMN : undefined}
                      >
                        {label}
                      </th>
                    ))}
                    <th className={COLUMN_GROUP}>Best possible</th>
                    <th className="pl-4">Your team</th>
                    <th className="pl-4">Leaders (average)</th>
                    <th className="pl-4">League best</th>
                  </tr>
                </thead>
                <tbody>
                  {scores.map((s) => (
                    <tr key={s.round}>
                      <td className="text-left">
                        {s.round} {s.error}
                      </td>
                      {METHODS.map(({ method }) => (
                        <td
                          key={method}
                          className={method === 'all' ? REFERENCE_COLUMN : undefined}
                        >
                          {format(s.teams[method])}
                        </td>
                      ))}
                      <td className={COLUMN_GROUP}>{format(s.best)}</td>
                      <td>{format(yourPoints(s.round))}</td>
                      <td>{format(leaders[String(s.round)])}</td>
                      <td>{format(league[String(s.round)])}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="text-left">
                      Average share of best ({comparable.length} rounds)
                    </td>
                    {METHODS.map(({ method }) => (
                      <td
                        key={method}
                        className={method === 'all' ? REFERENCE_COLUMN : undefined}
                      >
                        {averageShare((s) => s.teams[method])}
                      </td>
                    ))}
                    <td className={COLUMN_GROUP}></td>
                    <td>
                      {averageShare((s) => yourPoints(s.round))}
                    </td>
                    <td>{averageShare((s) => leaders[String(s.round)])}</td>
                    <td>{averageShare((s) => league[String(s.round)])}</td>
                  </tr>
                  <tr>
                    <td className="text-left">
                      Margin gap to bookmakers (points a match)
                    </td>
                    {METHODS.map(({ method }) => (
                      <td key={method}>{marginGap(method)}</td>
                    ))}
                    <td colSpan={4}></td>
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
      </ExperimentRunner>
    </div>
  );
};

// --- helpers ---

const sendResults = async (results: SavedResults) => {
  const response = await fetch('/api/admin/backtest-results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(results),
  });
  if (!response.ok) throw new Error(`Save answered ${response.status}`);
};

// Bookmaker margins by club, from margins keyed by home club. A fixture without
// odds takes the usual home margin; a round without any gives null.
export default BacktestRunner;
