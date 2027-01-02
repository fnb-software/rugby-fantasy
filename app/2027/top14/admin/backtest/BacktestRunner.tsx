'use client';
import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import {
  applyMinAppearances,
  getTestableRounds,
  mean,
  predictRound,
  withHindsight,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import {
  getSources,
  MARGIN_SOURCES,
  onSource,
  type Source,
  type SourceKey,
} from './marginSources';
import ComputeButton from './ComputeButton';
import { formatReport, getCopyNotes } from './formatReport';
import { MarginsSections } from './MarginsSections';
import { getMarginCalls } from './margins';
import { PicksSections } from './PicksSections';
import BenchSections from './BenchSections';
import FormulaComparisonSections from './FormulaComparisonSection';
import { useLastSeason } from './useLastSeason';
import type { Lineups } from './shirtNumbers';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedPriceMargins } from '../../team-builder/priceMargin';
import { predictPlain, predictVariant, REFERENCE } from './experiments';
import { STARTER_FORMULA } from '../../team-builder/builderSettings';
import { getMarginGap, getResultMargins, moveMargins } from './marginWhatIf';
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
  type Column,
  type ResultsCache,
  type RoundStatus,
  type SavedResults,
} from './savedResults';
import UnsavedRounds from './UnsavedRounds';
import { format, percent, solveAndScore } from './teamScore';

type Method = 'current' | 'all' | 'half';

// the inputs a column predicting as "Team builder" solves from
const BUILDER_INPUTS = {
  wet: STARTER_FORMULA.wet,
  referee: STARTER_FORMULA.referee,
};
// The solved methods
// `version`: bump it to discard that column's saved scores (savedResults.ts)
const METHODS: {
  method: Method;
  label: string;
  version?: number;
  wet?: boolean;
  referee?: boolean;
}[] = [
  // the price pull alone (`predictPlain`)
  { method: 'current', label: 'Plain', version: 2 },
  // what the team builder does by default (`REFERENCE` of experiments.ts)
  { method: 'all', label: 'Team builder', version: 2, ...BUILDER_INPUTS },
  // hindsight: the builder with margins moved toward the real results, to see
  // what better margins would be worth
  {
    method: 'half',
    label: 'Builder, margins half way to the results',
    version: 2,
    ...BUILDER_INPUTS,
  },
];
// How far the what-if moves the source's margins
const MARGIN_SHARE: Partial<Record<Method, number>> = { half: 0.5 };
type MethodScores = Partial<Record<Method, number>>;
type TeamScores = {
  round: number;
  // by margin source, then method
  teams: Partial<Record<SourceKey, MethodScores>>;
  // how far each what-if's margins are from the source's
  gaps: Partial<Record<SourceKey, MethodScores>>;
  best?: number;
  error?: string;
};

const NO_CLUBS: Record<number, string[]> = {};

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
  wetClubs = NO_CLUBS,
  refereeClubs = NO_CLUBS,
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
  // one for the starters, supersub and captain sections
  const [fromRound, setFromRound] = useState(4);
  // nothing is worked out until a section's button asks for it
  const [computed, setComputed] = useState({
    margins: false,
    comparison: false,
    supersub: false,
    captain: false,
  });
  // the margin sources ticked, at least one
  const [ticked, setTicked] = useState<SourceKey[]>(['book']);
  const toggleSource = (key: SourceKey) => {
    setTicked((previous) => {
      const next = previous.includes(key)
        ? previous.filter((other) => other !== key)
        : [...previous, key];
      return next.length ? next : previous;
    });
    // working them out again takes tens of seconds: only when asked
    setComputed((previous) => ({
      ...previous,
      comparison: false,
      supersub: false,
      captain: false,
    }));
  };
  const [running, setRunning] = useState(false);
  // held here so that "Run backtest" and last season's solve exclude each other
  const [solvingPast, setSolvingPast] = useState(false);
  const lastSeason = useLastSeason({
    running: solvingPast,
    setRunning: setSolvingPast,
  });
  const show = (section: keyof typeof computed) =>
    setComputed((previous) => ({ ...previous, [section]: true }));
  // the experiments are measuring or solving
  const [experimentsBusy, setExperimentsBusy] = useState(false);
  const onExperimentsBusy = useCallback(
    (busy: boolean) => setExperimentsBusy(busy),
    [],
  );
  const [copyStatus, setCopyStatus] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);

  const allRounds = useMemo(() => getTestableRounds(players), [players]);
  // each replay uses the margins of a ticked source, by club
  const sources = useMemo(
    () =>
      getSources(ticked, {
        players,
        fixtures,
        bookMargins,
        rounds: allRounds,
      }),
    [ticked, players, fixtures, bookMargins, allRounds],
  );
  // For each round and source, the predictions of each method (null without the
  // source's margins), worked out one round at a time and kept, so the solver
  // table and the captain section share the work
  const testRound = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof predictAllMethods>>();
    const predictAllMethods = ({ clubMargins }: Source, round: number) => {
      const matches = fixtures[round] ?? [];
      const margins = clubMargins[String(round)];
      const venueModel = getVenueModel(players, fixtures, round);
      const results = getResultMargins(matches);
      // the margins a method predicts with; none for a what-if without results
      const marginsOf = (method: Method): Margins | null => {
        const share = MARGIN_SHARE[method];
        if (share === undefined) return margins ?? null;
        return margins && results ? moveMargins(margins, results, share) : null;
      };
      // the builder's settings, as the experiments' "Team builder" has them
      const predict = (method: Method): Prediction[] | null => {
        const used = marginsOf(method);
        return used
          ? predictVariant({
              players,
              matches,
              round,
              margins: used,
              venueModel,
              variant: REFERENCE,
              wetClubs: wetClubs[round],
              refereeClubs: refereeClubs[round],
            })
          : null;
      };
      // average gap of each what-if to the source, in points a match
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
        current: margins
          ? predictPlain({ players, matches, round, margins })
          : null,
        all: predict('all'),
        half: predict('half'),
        gaps: { half: marginGap('half') } as MethodScores,
      };
    };
    return (source: Source, round: number) => {
      const key = `${source.key}:${round}`;
      if (!cache.has(key)) cache.set(key, predictAllMethods(source, round));
      return cache.get(key)!;
    };
  }, [players, fixtures, wetClubs, refereeClubs]);
  const captainSources = useMemo(
    () =>
      computed.captain
        ? sources.map((source) => ({
            ...source,
            adjusted: Object.fromEntries(
              allRounds.map((round) => [
                round,
                { all: testRound(source, round).all },
              ]),
            ),
          }))
        : [],
    [computed.captain, sources, allRounds, testRound],
  );
  const marginCalls = useMemo(
    () =>
      computed.margins
        ? getMarginCalls(
            fixtures,
            savedMargins,
            bookMargins,
            getPlayedPriceMargins(players, fixtures),
          )
        : [],
    [computed.margins, players, fixtures, savedMargins, bookMargins],
  );

  // a round needs at least as much history as the minimum asks for
  const scoredRounds = allRounds.filter(
    (round) => round >= Math.max(fromRound, minAppearances + 1),
  );

  const solves = countSolves({
    cache: results,
    rounds: scoredRounds,
    columns: (round) => [
      BEST_COLUMN,
      ...sources.flatMap((source) => {
        if (!source.clubMargins[String(round)]) return [];
        return METHODS.flatMap((column) => {
          // a what-if needs the round's results
          const none =
            MARGIN_SHARE[column.method] !== undefined &&
            !getResultMargins(fixtures[round] ?? []);
          return none
            ? []
            : [onSource(methodColumn(column, minAppearances), source.key)];
        });
      }),
    ],
  });

  const run = async () => {
    setRunning(true);
    setScores([]);
    setScoredWith(minAppearances);
    const saving = results.startRun();
    for (const round of scoredRounds) {
      const result: TeamScores = {
        round,
        teams: Object.fromEntries(sources.map(({ key }) => [key, {}])),
        gaps: {},
      };
      try {
        // lets the page repaint before this round's predictions block it
        await new Promise((resolve) => setTimeout(resolve, 0));
        const { everyone } = testRound(sources[0]!, round);
        result.best = await saving.score(round, BEST_COLUMN, () =>
          solveAndScore(withHindsight(everyone), everyone),
        );
        for (const source of sources) {
          const t = testRound(source, round);
          result.gaps[source.key] = t.gaps;
          for (const column of METHODS) {
            const predictions = t[column.method];
            if (!predictions) continue;
            result.teams[source.key]![column.method] = await saving.score(
              round,
              onSource(methodColumn(column, minAppearances), source.key),
              () =>
                solveAndScore(
                  applyMinAppearances(predictions, minAppearances),
                  predictions,
                ),
            );
          }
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
    const notes = getCopyNotes({
      computed: {
        Margins: computed.margins,
        'Team builder against Plain': computed.comparison,
        Supersub: computed.supersub,
        Captain: computed.captain,
      },
      scoredWith: scores.length ? scoredWith : undefined,
      running,
    });
    try {
      await navigator.clipboard.writeText(formatReport(notes, tables));
      setCopyStatus(running ? 'Copied (run not finished)' : 'Copied');
    } catch (e) {
      console.error('Copy failed', e);
      setCopyStatus('Copy failed');
    }
  };

  const missingBook = allRounds.filter(
    (round) => !Object.keys(bookMargins[String(round)] ?? {}).length,
  );

  const yourScores = scores.length
    ? getTeamScores(myTeams, players, COMPARABLE)
    : {};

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
          supersub method. Picks and teams are replayed with the margins ticked
          under &quot;Margins&quot; below, each source on its own.
        </p>
        <p className="text-gray-600">
          Read it from top to bottom: margins first, since they matter most,
          then the starters and whole teams, then the two deciding picks.
          Nothing is worked out until you press a button. Early in a season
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

      {allRounds.length === 0 && <p>No round to test yet.</p>}
      {missingBook.length > 0 && (
        <p className="text-amber-800">
          No bookmaker odds for round {missingBook.join(', ')}. Fetch them on
          the admin page.
        </p>
      )}

      <h2 className="text-lg font-bold border-t pt-4">Margins</h2>
      {computed.margins ? (
        <MarginsSections calls={marginCalls} />
      ) : (
        <ComputeButton
          label="Compute margins"
          onCompute={() => show('margins')}
        />
      )}

      <div className="flex flex-wrap items-center gap-x-4 border-t pt-4">
        <label className="font-bold">
          From round{' '}
          <input
            type="number"
            min={2}
            value={fromRound}
            disabled={running || experimentsBusy}
            onChange={(e) => setFromRound(parseInt(e.target.value) || 2)}
            className="border rounded px-2 py-1 w-16 font-normal"
          />
        </label>
        <fieldset
          disabled={running || experimentsBusy}
          className="flex flex-wrap items-center gap-x-3"
        >
          <legend className="sr-only">Margins</legend>
          <span className="font-bold">Margins</span>
          {MARGIN_SOURCES.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={ticked.includes(key)}
                // one always stays ticked
                disabled={ticked.length === 1 && ticked[0] === key}
                onChange={() => toggleSource(key)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <span className="text-gray-600">
          For the Starters, Supersub and Captain sections below. After a change
          of margins, compare Team builder with Plain and compute Supersub and
          Captain again.
        </span>
      </div>

      <h2 className="text-lg font-bold border-t pt-4">Starters</h2>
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
        sources={ticked}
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
        sources={sources}
        leaders={leaders}
        league={league}
        lineups={lineups}
        wetClubs={wetClubs}
        refereeClubs={refereeClubs}
        recentMinutes={recentMinutes}
        results={results}
        backtestRunning={running}
        lastSeason={lastSeason}
        fromRound={fromRound}
        onBusy={onExperimentsBusy}
      >
        <section className="flex flex-col gap-2 items-start">
          <h2 className="font-bold">Solver team score (proven methods)</h2>
          <Explanation
            why="The test that counts: what the team the solver picks would really have scored. It shows whether an adjustment gets you more points."
            read={[
              'Each cell is the real score of the team solved for that round with that method, under the bookmakers\' margins unless others are ticked under "Margins"; each ticked source has its own table.',
              '"Plain" is the price pull alone: a player\'s average individual points in the role, pulled toward what their price implies for starters, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s other settings: no home adjustment, slump, wet or referee, no mix for thin records and, for bench scores, no price pull, cap on tries or bench starts.',
              '"Team builder" is what the team builder does by default: "Plain" with, for starters, the home adjustment, the slump rule, the thin-record mix, wet and referee and, for bench scores, the price pull, at most half a try counted a match, bench starts and the thin-record mix where there is no price.',
              'A match without saved weather counts as dry, one without a saved referee as another\'s. Until a round has both, observed weather included, its "Team builder" scores are not saved.',
              'Neither the supersub nor the captain\'s bonus is counted anywhere in this table, yours, the leaders\' and the league\'s included (the captain scores once): both are mostly luck, hid the rest, and have their own sections below. Scores are therefore lower than in the game.',
              '"Best possible" is the team the solver picks knowing the results, then scored the same way (the solver still weighs a supersub, so a slightly higher total may exist). "Your team", the leaders and the league are the teams saved by "Save my picks", scored in the same way on the stats of your last "Refresh players".',
              'The bottom line is the average share of the best possible, over the rounds every column has. Compare columns there, not round by round.',
              'A match without bookmaker odds, or without a line-up price margin under "Line-up prices", takes the usual home margin. "Half way" keeps the bookmaker margin where a match has no line-up price one.',
              '"Builder, margins half way to the results" moves the table\'s margins half way to what really happened. It uses the results, so it is what better margins would be worth, not a method you can use. The last row shows how far it moves them (average points a match).',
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
            It starts at the &quot;From round&quot; set above the Starters section.
            To compare two settings, start both from the same round. A round not
            saved yet needs up to {METHODS.length * sources.length + 1} solves, so
            this can take a while.
          </p>
          {!running && (
            <p className="text-gray-600">
              A run now needs {solves} solves.
            </p>
          )}
          <button
            onClick={run}
            disabled={running || solvingPast || scoredRounds.length === 0}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
          >
            {running
              ? `Solving round ${scores.length + 1}/${scoredRounds.length}…`
              : 'Run backtest'}
          </button>
          {sources.map(({ key, suffix, gapTo }) => {
            if (!scores.some((s) => s.teams[key])) return null;
            const table = (
              <SolverTable
                rows={scores.map((s) => ({
                  round: s.round,
                  teams: s.teams[key] ?? {},
                  gaps: s.gaps[key] ?? {},
                  best: s.best,
                  error: s.error,
                }))}
                gapTo={gapTo}
                yourScores={yourScores}
                leaders={leaders}
                league={league}
              />
            );
            // its own heading only when it needs one to be told apart
            return suffix ? (
              <section key={key} className="flex flex-col gap-2 w-full">
                <h2 className="font-bold">
                  Solver team score (proven methods){suffix}
                </h2>
                {table}
              </section>
            ) : (
              <Fragment key={key}>{table}</Fragment>
            );
          })}
          {scores.length > 0 && (
            <p className="text-gray-600">
              Run with min appearances {scoredWith}.
            </p>
          )}
        </section>
      </ExperimentRunner>

      {computed.comparison ? (
        <FormulaComparisonSections
          players={players}
          fixtures={fixtures}
          sources={sources}
          rounds={allRounds}
          wetClubs={wetClubs}
          refereeClubs={refereeClubs}
          recentMinutes={recentMinutes}
          statuses={roundStatuses}
          cache={results}
          past={lastSeason.past?.measured}
        />
      ) : (
        <ComputeButton
          label="Compare Team builder with Plain"
          onCompute={() => show('comparison')}
        />
      )}

      <h2 className="text-lg font-bold border-t pt-4">Supersub</h2>
      {computed.supersub ? (
        <BenchSections
          players={players}
          rounds={allRounds}
          fixtures={fixtures}
          sources={sources}
          fromRound={fromRound}
          lineups={lineups}
          myTeams={myTeams}
          eachLeader={eachLeader}
          leagueTeams={leagueTeams}
          wetClubs={wetClubs}
          refereeClubs={refereeClubs}
          statuses={roundStatuses}
          past={lastSeason.inputs}
          pastProgress={lastSeason.progress}
          pastMessage={lastSeason.message}
          onShowPast={lastSeason.load}
        />
      ) : (
        <ComputeButton
          label="Compute supersub"
          onCompute={() => show('supersub')}
        />
      )}

      <h2 className="text-lg font-bold border-t pt-4">Captain</h2>
      {computed.captain ? (
        <PicksSections
          players={players}
          rounds={allRounds}
          fixtures={fixtures}
          sources={captainSources}
          myTeams={myTeams}
          eachLeader={eachLeader}
          leagueTeams={leagueTeams}
          wetClubs={wetClubs}
          refereeClubs={refereeClubs}
          recentMinutes={recentMinutes}
          fromRound={fromRound}
          past={lastSeason.inputs}
          pastProgress={lastSeason.progress}
          pastMessage={lastSeason.message}
          onShowPast={lastSeason.load}
        />
      ) : (
        <ComputeButton
          label="Compute captain"
          onCompute={() => show('captain')}
        />
      )}
    </div>
  );
};

// --- helpers ---

// How many scores a run would solve: those not saved yet
const countSolves = ({
  cache,
  rounds,
  columns,
}: {
  cache: ResultsCache;
  rounds: number[];
  columns: (round: number) => Column[];
}) =>
  rounds.reduce(
    (count, round) =>
      count +
      columns(round).filter((column) => !cache.isSaved(round, column)).length,
    0,
  );

// One margin source's solved teams, round by round
const SolverTable = ({
  rows,
  gapTo,
  yourScores,
  leaders,
  league,
}: {
  rows: {
    round: number;
    teams: MethodScores;
    gaps: MethodScores;
    best?: number;
    error?: string;
  }[];
  gapTo: string;
  yourScores: Record<string, number>;
  leaders: Record<string, number>;
  league: Record<string, number>;
}) => {
  // averages use the rounds every column has, so they compare like with like
  const filled = METHODS.filter(({ method }) =>
    rows.some((s) => s.teams[method] !== undefined),
  );
  const comparable = rows.filter(
    (s) =>
      s.best && filled.every(({ method }) => s.teams[method] !== undefined),
  );
  // what each method's margins differ from the source's over those rounds
  const marginGap = (method: Method) => {
    const gaps = comparable.flatMap((s) => {
      const gap = s.gaps[method];
      return gap === undefined ? [] : [gap];
    });
    if (MARGIN_SHARE[method] === undefined) return '';
    return gaps.length ? mean(gaps)!.toFixed(1) : '';
  };
  const averageShare = (points: (s: (typeof rows)[number]) => number | undefined) =>
    percent(
      mean(
        comparable.flatMap((s) => {
          const value = points(s);
          return value === undefined ? [] : [value / s.best!];
        }),
      ),
    );
  const yourPoints = (round: number) => yourScores[String(round)];

  return (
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
          {rows.map((s) => (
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
            <td>{averageShare((s) => yourPoints(s.round))}</td>
            <td>{averageShare((s) => leaders[String(s.round)])}</td>
            <td>{averageShare((s) => league[String(s.round)])}</td>
          </tr>
          <tr>
            <td className="text-left">Margin gap to {gapTo} (points a match)</td>
            {METHODS.map(({ method }) => (
              <td key={method}>{marginGap(method)}</td>
            ))}
            <td colSpan={4}></td>
          </tr>
        </tbody>
      </table>
    </TableScroll>
  );
};

const sendResults = async (results: SavedResults) => {
  const response = await fetch('/api/admin/backtest-results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(results),
  });
  if (!response.ok) throw new Error(`Save answered ${response.status}`);
};

export default BacktestRunner;
