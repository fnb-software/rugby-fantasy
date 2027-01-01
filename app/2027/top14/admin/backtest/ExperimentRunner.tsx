'use client';
import { useEffect, useState, type ReactNode } from 'react';
import {
  getTestableRounds,
  mean,
  predictRound,
  withHindsight,
  type Match,
} from './backtest';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedBackModel } from './unitStrength';
import type { Lineups } from './shirtNumbers';
import {
  DEFAULT_CHOICE,
  getVariants,
  predictVariant,
  REFERENCE,
  type Variant,
} from './experiments';
import Explanation from './Explanation';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';
import { format, percent, solveAndScore } from './teamScore';
import { formatDifference } from './tone';
import ExperimentChoice from './ExperimentChoice';
import ParameterSections from './ParameterSections';
import LastSeasonControls from './LastSeasonControls';
import type { LastSeason } from './useLastSeason';
import {
  AccuracyTables,
  SECTION_GROUPS,
  useAccuracy,
} from './ExperimentAccuracy';
import SourceComparison from './SourceComparison';
import {
  getPastHost,
  onSource,
  type Source,
  type SourceKey,
} from './marginSources';
import {
  BEST_COLUMN,
  experimentColumn,
  type ResultsCache,
} from './savedResults';

type Result = {
  round: number;
  // by margin source, then column
  scores: Partial<Record<SourceKey, Record<string, number>>>;
  best?: number;
  error?: string;
};

const ExperimentRunner = ({
  players,
  fixtures,
  sources,
  leaders,
  league,
  lineups,
  wetClubs,
  refereeClubs,
  recentMinutes,
  results: cache,
  backtestRunning,
  lastSeason,
  fromRound,
  onBusy,
  children,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  // the ticked margin sources
  sources: Source[];
  // average points of the leaders by round
  leaders: Record<string, number>;
  // best points of the friends' league's top players by round
  league: Record<string, number>;
  // for the shirt numbers worn by starters
  lineups: Lineups;
  // by round; rounds without saved weather have none
  wetClubs: Record<number, string[]>;
  // clubs under a high-scoring referee, where referees are saved
  refereeClubs: Record<number, string[]>;
  recentMinutes: Record<number, Record<number, number>>;
  // saved scores, shared with the full backtest
  results: ResultsCache;
  // the full backtest is solving
  backtestRunning: boolean;
  // one read for every section of the page
  lastSeason: LastSeason;
  // shared by the page's sections
  fromRound: number;
  // tells the page to hold "From round" while this works
  onBusy: (busy: boolean) => void;
  // shown between the parameter tables and the detailed results
  children: ReactNode;
}) => {
  // the columns ticked under "Solve"
  const [chosen, setChosen] = useState<string[]>(DEFAULT_CHOICE);
  const [group, setGroup] = useState('starters');
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  // the solve under way: a row only appears once its whole round is done
  const [progress, setProgress] = useState('');
  // what the table was filled with: ticking boxes afterwards leaves it as it is
  const [ran, setRan] = useState<Variant[]>([]);
  // the reference always runs, to compare with
  const variants = getVariants(chosen);

  const rounds = getTestableRounds(players).filter(
    (round) =>
      round >= fromRound &&
      sources.some(({ clubMargins }) => clubMargins[String(round)]),
  );
  const accuracyState = useAccuracy({
    players,
    fixtures,
    sources,
    lineups,
    wetClubs,
    refereeClubs,
    recentMinutes,
    rounds,
    variants,
  });
  const busy = running || accuracyState.measuring;
  // what a run would solve: the scores not saved yet
  const solves = rounds.reduce((count, round) => {
    const columns = [
      BEST_COLUMN,
      ...sources
        .filter(({ clubMargins }) => clubMargins[String(round)])
        .flatMap(({ key }) =>
          variants.map((variant) =>
            onSource(experimentColumn(variant), key),
          ),
        ),
    ];
    return (
      count + columns.filter((column) => !cache.isSaved(round, column)).length
    );
  }, 0);
  const pastHost = getPastHost(sources);
  useEffect(() => onBusy(busy), [busy, onBusy]);

  const run = async () => {
    setRunning(true);
    setResults([]);
    setRan(variants);
    const saving = cache.startRun();
    for (const round of rounds) {
      const own = sources.filter(
        ({ clubMargins }) => clubMargins[String(round)],
      );
      const result: Result = {
        round,
        scores: Object.fromEntries(own.map(({ key }) => [key, {}])),
      };
      try {
        const matches = fixtures[round] ?? [];
        const venueModel = getVenueModel(players, fixtures, round);
        const backModel = getPlayedBackModel(players, fixtures, round);
        const everyone = predictRound({ players, matches, round, margins: {} });
        const steps = variants.length * own.length + 1;
        const show = (step: number, label: string) =>
          setProgress(`Round ${round}: ${label} (solve ${step} of ${steps})`);
        result.best = await saving.score(round, BEST_COLUMN, () => {
          show(1, 'Best possible');
          return solveAndScore(withHindsight(everyone), everyone);
        });
        let step = 1;
        for (const source of own) {
          for (const variant of variants) {
            step++;
            result.scores[source.key]![variant.key] = await saving.score(
              round,
              onSource(experimentColumn(variant), source.key),
              () => {
                show(step, `${variant.label}${source.suffix}`);
                const predictions = predictVariant({
                  players,
                  matches,
                  round,
                  margins: source.clubMargins[String(round)]!,
                  venueModel,
                  backModel,
                  variant,
                  wetClubs: wetClubs[round],
                  refereeClubs: refereeClubs[round],
                  recentMinutes: recentMinutes[round],
                });
                return solveAndScore(predictions, predictions);
              },
            );
          }
        }
      } catch (e) {
        console.error(`Experiment on round ${round} failed`, e);
        result.error = 'No team found';
      }
      setResults((previous) => [...previous, result]);
      void saving.save();
    }
    setRunning(false);
    setProgress('');
  };

  return (
    <>
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Experiments: starters&apos; parameters and ideas</h2>
      <Explanation
        why="Shows what each of the team builder's parameters is still worth, and whether another idea would add to them, without running the whole backtest. Three tables, one row per parameter: the team builder's own, the promising ones, and the others."
        read={[
          '"Team builder" is the same column as in "Solver team score" below: the parameters of the first table, and its bench settings (half a try a match at most, bench starts scaled by position, the bench price pull, the thin-record mix), on the bookmakers\' margins unless others are ticked under "Margins". With several ticked, each has its own tables, and a column is always compared with the team builder on the same margins.',
          '"Plain" here is the projection with the price pull alone among the first table\'s parameters. The bench is still scored as the team builder does, so it differs from the full backtest\'s "Plain" in bench scores only. Every column of these three tables changes starters\' scores only. What an idea does to the bench is measured in the Supersub section.',
          '"Plain + it" is the price pull with that one parameter, against "Plain": what it adds on top of the price pull. "Team builder without it" (first table) or "Team builder + it" (the others) is what it does among the rest, against "Team builder". A replacement (another weight) takes the place of what it replaces.',
          '"It adds" is with it minus without it: above zero, it helps. The first table\'s "Team builder without it" side reads the other way, "Without it" being without minus with: below zero, it helps. "Error · correlation" is the column\'s own: the average gap in points between prediction and result (lower is better), and how well it orders players (higher is better). The differences in correlation and in points a round come with a 95% range from resampling whole rounds: green or red when the whole range is on one side of zero, anything else could be luck. With fewer than three rounds, or a gap that shows as zero, neither colour.',
          '"Measure accuracy" solves nothing and measures every column. "Run experiments" solves only the columns ticked under "Solve", with "Team builder", and "Plain" when a "Plain + it" is ticked. "It adds: points a round" is the solved teams\' real score with it minus without it, and "Rounds better with it" how many rounds it beat ("Without it: points a round" and "Rounds better without it" say the same of removing it), over the rounds of the last run; under it is how many rounds it did worse, the rest scoring the same.',
          'Choose on past rounds, judge on later ones: set "From round" after the rounds an idea was drawn from, then press the buttons again. The tables show what you last measured and ran. A gain that comes from one round, or flips sign, is luck.',
          'Neither the supersub nor the captain\'s bonus is counted in any team score, the leaders\' and the league\'s included (the captain scores once): both are mostly luck and hid the rest. The supersub and captain picks have their own sections.',
          'Nothing here changes the team builder or the round solver. An idea that proves itself still has to be added there.',
        ]}
      />
      <ExperimentChoice
        group={group}
        setGroup={setGroup}
        chosen={chosen}
        setChosen={setChosen}
        disabled={running || accuracyState.measuring}
      />
      <p className="max-w-2xl text-gray-600">
        A round has up to {variants.length * sources.length + 1} scores, and
        only those not saved yet are solved
        {running ? '' : `: a run now needs ${solves} solves`}. Measuring
        accuracy solves nothing.
      </p>
      {progress && <p className="text-gray-600">{progress}</p>}
      <div className="flex gap-2">
        <button
          onClick={accuracyState.measure}
          disabled={accuracyState.measuring || rounds.length === 0}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {accuracyState.measuring ? 'Measuring…' : 'Measure accuracy'}
        </button>
        <button
          onClick={run}
          disabled={running || lastSeason.running || rounds.length === 0}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {running
            ? `Solving round ${results.length + 1}/${rounds.length}…`
            : 'Run experiments'}
        </button>
      </div>
      {sources.length > 1 && (
        <SourceComparison
          sources={sources}
          solved={results}
          measured={accuracyState.measured}
          group={group}
          groupLabel={
            SECTION_GROUPS.find(({ key }) => key === group)!.label
          }
        />
      )}
      {sources.map((source) => (
        <ParameterSections
          key={source.key}
          source={source}
          measured={accuracyState.measured[source.key]}
          group={group}
          results={results}
          chosen={chosen}
          setChosen={setChosen}
          disabled={running || accuracyState.measuring}
          past={source.key === pastHost ? lastSeason.past : undefined}
        />
      ))}
      <LastSeasonControls
        season={lastSeason}
        variants={variants}
        busy={running || backtestRunning}
      />
    </section>
    {children}
    {sources.map((source) => {
      const rows = results.flatMap(({ round, scores, best, error }) => {
        const own = scores[source.key];
        return own ? [{ round, scores: own, best, error }] : [];
      });
      const measured = accuracyState.measured[source.key];
      if (!rows.length && !measured) return null;
      return (
        <section key={source.key} className="flex flex-col gap-2 items-start">
          <h2 className="font-bold">
            Experiments: results in detail{source.suffix}
          </h2>
          {rows.length > 0 && (
            <SolvedTeams
              results={rows}
              ran={ran}
              leaders={leaders}
              league={league}
            />
          )}
          {measured && <AccuracyTables measured={measured} />}
        </section>
      );
    })}
    </>
  );
};

export default ExperimentRunner;

// --- helpers ---

// The last run's solved teams on one margin source, round by round
const SolvedTeams = ({
  results,
  ran,
  leaders,
  league,
}: {
  results: {
    round: number;
    scores: Record<string, number>;
    best?: number;
    error?: string;
  }[];
  ran: Variant[];
  leaders: Record<string, number>;
  league: Record<string, number>;
}) => {
  const complete = results.filter(
    (r) => r.best && ran.every(({ key }) => r.scores[key] !== undefined),
  );
  const averageShare = (key: string) =>
    percent(mean(complete.map((r) => r.scores[key] / r.best!)));
  const averageGain = (key: string) => {
    const gain = mean(
      complete.map((r) => r.scores[key] - r.scores[REFERENCE.key]),
    );
    return gain === null ? '-' : formatDifference(gain, 1);
  };
  const wins = (key: string) =>
    complete.filter((r) => r.scores[key] > r.scores[REFERENCE.key]).length;

  return (
    <>
      <h3 className="font-bold">Solved teams, round by round</h3>
      <p className="max-w-2xl text-gray-600">
        The real score of each column&apos;s solved team. &quot;Best
        possible&quot; is the team the solver picks knowing the results, scored
        the same way. &quot;Gain&quot; and &quot;Rounds won&quot; are against
        &quot;Team builder&quot;.
      </p>
      <TableScroll>
        <table className="text-right">
          <thead>
            <tr>
              <th className="text-left">Round</th>
              {ran.map(({ key, label }) => (
                <th
                  key={key}
                  className={key === REFERENCE.key ? REFERENCE_COLUMN : undefined}
                >
                  {label}
                </th>
              ))}
              <th className={COLUMN_GROUP}>Best possible</th>
              <th className="pl-4">Leaders (average)</th>
              <th className="pl-4">League best</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.round}>
                <td className="text-left">
                  {r.round} {r.error}
                </td>
                {ran.map(({ key }) => (
                  <td
                    key={key}
                    className={key === REFERENCE.key ? REFERENCE_COLUMN : undefined}
                  >
                    {format(r.scores[key])}
                  </td>
                ))}
                <td className={COLUMN_GROUP}>{format(r.best)}</td>
                <td>{format(leaders[String(r.round)])}</td>
                <td>{format(league[String(r.round)])}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="text-left">
                Average share of best ({complete.length} rounds)
              </td>
              {ran.map(({ key }) => (
                <td key={key}>{averageShare(key)}</td>
              ))}
              <td></td>
              <td>
                {percent(
                  mean(
                    complete.flatMap((r) =>
                      leaders[String(r.round)] === undefined
                        ? []
                        : [leaders[String(r.round)] / r.best!],
                    ),
                  ),
                )}
              </td>
              <td>
                {percent(
                  mean(
                    complete.flatMap((r) =>
                      league[String(r.round)] === undefined
                        ? []
                        : [league[String(r.round)] / r.best!],
                    ),
                  ),
                )}
              </td>
            </tr>
            <tr>
              <td className="text-left">Gain on reference, per round</td>
              {ran.map(({ key }) => (
                <td key={key}>
                  {key === REFERENCE.key ? '' : averageGain(key)}
                </td>
              ))}
              <td></td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td className="text-left">Rounds won against reference</td>
              {ran.map(({ key }) => (
                <td key={key}>
                  {key === REFERENCE.key
                    ? ''
                    : `${wins(key)}/${complete.length}`}
                </td>
              ))}
              <td></td>
              <td></td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </>
  );
};
