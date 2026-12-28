'use client';
import { useState, type ReactNode } from 'react';
import {
  getTestableRounds,
  mean,
  predictRound,
  withHindsight,
  type Prediction,
  type Margins,
  type Match,
} from './backtest';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedLineupModel } from '../../team-builder/lineupStrength';
import { getPlayedBackModel } from './unitStrength';
import type { ShirtStart } from './shirtNumbers';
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
import ExperimentChoice from './ExperimentChoice';
import ParameterSections from './ParameterSections';
import LastSeasonControls from './LastSeasonControls';
import { useLastSeason } from './useLastSeason';
import {
  AccuracyTables,
  useAccuracy,
  type ProvenPredictions,
} from './ExperimentAccuracy';
import {
  BEST_COLUMN,
  experimentColumn,
  type ResultsCache,
} from './savedResults';

type Result = {
  round: number;
  scores: Record<string, number>;
  best?: number;
  error?: string;
};

const ExperimentRunner = ({
  players,
  fixtures,
  clubMargins,
  leaders,
  league,
  shirtStarts,
  proven,
  wetClubs,
  refereeClubs,
  recentMinutes,
  results: cache,
  backtestRunning,
  solvingPast,
  setSolvingPast,
  fromRound,
  setFromRound,
  children,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, per round (rounds without odds are missing)
  clubMargins: Record<string, Margins>;
  // average points of the leaders by round
  leaders: Record<string, number>;
  // best points of the friends' league's top players by round
  league: Record<string, number>;
  // shirt numbers worn by starters, where the lineups say
  shirtStarts: ShirtStart[];
  // the full backtest's predictions per round, by method
  proven: ProvenPredictions;
  // by round; rounds without saved weather have none
  wetClubs: Record<number, string[]>;
  // clubs under a high-scoring referee, where referees are saved
  refereeClubs: Record<number, string[]>;
  recentMinutes: Record<number, Record<number, number>>;
  // saved scores, shared with the full backtest
  results: ResultsCache;
  // the full backtest is solving
  backtestRunning: boolean;
  // last season is being solved
  solvingPast: boolean;
  setSolvingPast: (solving: boolean) => void;
  // shared with the full backtest's solver table
  fromRound: number;
  setFromRound: (round: number) => void;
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
  const lastSeason = useLastSeason({
    running: solvingPast,
    setRunning: setSolvingPast,
  });

  const rounds = getTestableRounds(players).filter(
    (round) => round >= fromRound && clubMargins[String(round)],
  );
  const accuracyState = useAccuracy({
    players,
    fixtures,
    clubMargins,
    shirtStarts,
    proven,
    wetClubs,
    refereeClubs,
    recentMinutes,
    rounds,
    variants,
  });

  const run = async () => {
    setRunning(true);
    setResults([]);
    setRan(variants);
    const saving = cache.startRun();
    for (const round of rounds) {
      const result: Result = { round, scores: {} };
      try {
        const matches = fixtures[round] ?? [];
        const margins = clubMargins[String(round)];
        const venueModel = getVenueModel(players, fixtures, round);
        const lineupModel = getPlayedLineupModel(players, fixtures, round);
        const backModel = getPlayedBackModel(players, fixtures, round);
        const everyone = predictRound({ players, matches, round, margins: {} });
        const steps = variants.length + 1;
        const show = (step: number, label: string) =>
          setProgress(`Round ${round}: ${label} (solve ${step} of ${steps})`);
        result.best = await saving.score(round, BEST_COLUMN, () => {
          show(1, 'Best possible');
          return solveAndScore(withHindsight(everyone), everyone);
        });
        for (const [i, variant] of variants.entries()) {
          result.scores[variant.key] = await saving.score(
            round,
            experimentColumn(variant),
            () => {
              show(i + 2, variant.label);
              const predictions = predictVariant({
                players,
                matches,
                round,
                margins,
                venueModel,
                lineupModel,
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

  const complete = results.filter(
    (r) => r.best && ran.every(({ key }) => r.scores[key] !== undefined),
  );
  const averageShare = (key: string) =>
    percent(mean(complete.map((r) => r.scores[key] / r.best!)));
  const averageGain = (key: string) => {
    const gain = mean(
      complete.map((r) => r.scores[key] - r.scores[REFERENCE.key]),
    );
    return gain === null ? '-' : `${gain > 0 ? '+' : ''}${gain.toFixed(1)}`;
  };
  const wins = (key: string) =>
    complete.filter((r) => r.scores[key] > r.scores[REFERENCE.key]).length;

  return (
    <>
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Experiments: starters&apos; parameters and ideas</h2>
      <Explanation
        why="Shows what each of the team builder's parameters is still worth, and whether another idea would add to them, without running the whole backtest. Three tables, one row per parameter: the team builder's own, the promising ones, and the others."
        read={[
          '"Team builder" is the same column as in "Solver team score" below: bookmaker margins, the parameters of the first table, and its bench settings (half a try a match at most, bench starts scaled by position, the bench price pull, the thin-record mix).',
          '"Plain" here is the projection with none of the first table\'s parameters: average individual points, plus the team points of the predicted margin. The bench is still scored as the team builder does, so it differs from the full backtest\'s "Plain" in bench scores only. The first table\'s parameters change starters\' scores only, and no column changes the bench settings; some ideas (fades, form, first card, wet, referee, margins, win bonus) do move bench scores.',
          '"Plain + it" is the parameter on its own, against "Plain". "Team builder without it" (first table) or "Team builder + it" (the others) is what it does among the rest, against "Team builder". A replacement (line-up price, another weight) takes the place of what it replaces.',
          '"It adds" is with it minus without it: above zero, it helps. The first table\'s "Team builder without it" side reads the other way, "Without it" being without minus with: below zero, it helps. "Error · correlation" is the column\'s own: the average gap in points between prediction and result (lower is better), and how well it orders players (higher is better). "It adds: correlation" and "Without it: correlation" come with a 95% range from resampling whole rounds: green or red when the whole range is on one side of zero, anything else could be luck.',
          '"Measure accuracy" solves nothing and measures every column. "Run experiments" solves only the columns ticked under "Solve", with "Team builder", and "Plain" when a "Plain + it" is ticked. "It adds: points a round" is the solved teams\' real score with it minus without it, and "Rounds better with it" how many rounds it beat ("Without it: points a round" and "Rounds better without it" say the same of removing it), over the rounds of the last run.',
          'Choose on past rounds, judge on later ones: set "From round" after the rounds an idea was drawn from, then press the buttons again. The tables show what you last measured and ran. A gain that comes from one round, or flips sign, is luck.',
          'Neither the supersub nor the captain\'s bonus is counted in any team score, the leaders\' and the league\'s included (the captain scores once): both are mostly luck and hid the rest. The bench and captain picks have their own tables.',
          'Nothing here changes the team builder or the round solver. An idea that proves itself still has to be switched on there.',
        ]}
      />
      <ExperimentChoice
        fromRound={fromRound}
        setFromRound={setFromRound}
        group={group}
        setGroup={setGroup}
        chosen={chosen}
        setChosen={setChosen}
        disabled={running || accuracyState.measuring}
      />
      <p className="max-w-2xl text-gray-600">
        A round needs {variants.length + 1} scores, and only those not saved
        yet are solved; measuring accuracy solves nothing.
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
      <LastSeasonControls
        season={lastSeason}
        variants={variants}
        busy={running || backtestRunning}
      />
      <ParameterSections
        measured={accuracyState.measured}
        group={group}
        results={results}
        chosen={chosen}
        setChosen={setChosen}
        disabled={running || accuracyState.measuring}
        past={lastSeason.past}
      />
    </section>
    {children}
    {(results.length > 0 || accuracyState.measured) && (
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Experiments: results in detail</h2>
      {results.length > 0 && (
        <>
          <h3 className="font-bold">Solved teams, round by round</h3>
          <p className="max-w-2xl text-gray-600">
            The real score of each column&apos;s solved team. &quot;Best
            possible&quot; is the team the solver picks knowing the results,
            scored the same way. &quot;Gain&quot; and &quot;Rounds won&quot; are
            against &quot;Team builder&quot;.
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
      )}

      {accuracyState.measured && (
        <AccuracyTables measured={accuracyState.measured} />
      )}
    </section>
    )}
    </>
  );
};

export default ExperimentRunner;
