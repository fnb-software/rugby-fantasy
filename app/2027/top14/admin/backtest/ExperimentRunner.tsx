'use client';
import { memo, useState } from 'react';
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
  EXPERIMENTS,
  predictVariant,
  REFERENCE,
  type Variant,
} from './experiments';
import {
  getAccuracy,
  getCorrelationGap,
  getPairs,
  type Group,
  type Pair,
} from './accuracy';
import Explanation from './Explanation';
import { AccuracyCells, GapCell } from './AccuracyCells';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';
import { format, percent, solveAndScore } from './teamScore';
import ExperimentChoice, { ALL_KEYS, getVariants } from './ExperimentChoice';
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
}) => {
  const [fromRound, setFromRound] = useState(4);
  const [chosen, setChosen] = useState<string[]>(ALL_KEYS);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  // the solve under way: a row only appears once its whole round is done
  const [progress, setProgress] = useState('');
  // what the table was filled with: ticking boxes afterwards leaves it as it is
  const [ran, setRan] = useState<Variant[]>([]);
  // the reference always runs, to compare with
  const variants = getVariants(chosen);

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
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Experiments: solver team score</h2>
      <Explanation
        why="Tries new ideas against the settled strategy without running the whole backtest. Only the ideas listed here are replayed, each with the team builder's defaults (bookmaker margins, home adjustment, price pull for starters, thin records, max 1 try a match (half for bench scores), bench starts scaled by position, the bench price pull) underneath."
        read={[
          '"Team builder" is the reference, the same column as in the full backtest above. Each other column changes one thing about the individual points projected.',
          'The team builder counts no more than one try per match when averaging a player\'s points, as does every column here except "No try cap", which shows what that setting adds. Team points and the game\'s real scores are untouched.',
          '"No price pull" leaves starters\' averages as they are (thin records still mixed), to show what the pull adds. "Weight 8" counts the price as 8 matches instead of 5.',
          '"Wet" takes the fixture card\'s rain hint off the expected points of everyone in a wet match. It needs the round\'s weather saved from the admin page, and only wet matches can differ. Its size was measured on matches up to round 11, so judge it from round 12.',
          '"Referee" adds a few points to everyone in a match refereed by Benoit Rousselet, whose matches produced more points than projected (more carries and tackles, fewer penalties). It needs the referees saved from the admin page, and only rounds he refereed can differ. He was picked on matches up to round 11, so judge it from round 12.',
          '"Backs: pack and backline" changes backs only: instead of home and margin, each earlier start is corrected for what their back line and their pack were worth against the other side\'s (average price) and home or away, and the coming match\'s is added back; who played stands in for the teamsheets. It was chosen on matches up to round 11, so judge it from round 12.',
          '"First card forgiven" is the team builder\'s "Forgive the first card" setting: with a red or orange card earlier in the season, the first such match is left out of the player\'s average; otherwise the first yellow card\'s 10 points are given back. It was chosen on matches up to round 11, so judge it from round 12.',
          '"Slump" changes only starters who are in the best tenth of their position by average (4 starts or more) and whose last 2 starts average 60% of it or less: their average becomes half the season and half those 2, before the price pull. It was chosen on matches up to round 12, so judge it from round 13, mostly on the "slumping outliers" accuracy table below. "3/4" is the same players with three quarters on those 2 starts.',
          '"Bench games at half" adds a starter\'s bench games to their average, scaled up by the position\'s typical start score over its typical bench score, each counted as half a game. Bench scores are as the team builder\'s, so only starter rows can differ. It was chosen on matches up to round 11, so judge it from round 12.',
          `"Line-up price" and "No home or margin" are the other two choices of the team builder's match modifier; "Team builder" has home and margin. "Line-up price" corrects each earlier start for what the two line-ups of that match were worth, and adds back the coming match's, for starters only; who played stands in for the teamsheets. It was chosen on matches up to round 11, so judge it from round 12.`,
          '"Fade 0.9" weights each earlier appearance in a role by that factor per appearance since: the latest counts 1, the one before 0.9, then 0.81. Someone who plays every week fades fast; someone who rarely plays barely does.',
          '"Last 3 flat, then halving" counts the latest three appearances almost equally (1, 0.98, 0.95), then each older one half as much: 0.48, 0.24, 0.12 for the sixth back.',
          '"Rest" takes a point from a starter for each 80 minutes above 120 played in the 28 days before the match, in all competitions, and gives it for fewer (Europe and internationals once "Import matches" has run on the admin page). It was drawn from matches up to round 11, so judge it from round 12.',
          'Neither the supersub nor the captain\'s bonus is counted anywhere in this table, the leaders\' and the league\'s scores included (the captain scores once): both are mostly luck and hid the rest. Captain picks have their own table.',
          '"Best possible" is the team the solver picks knowing the results, then scored the same way.',
          '"Gain" is the average points per round against the reference, and "Rounds won" how many rounds beat it. A gain that comes from one round, or flips sign, is luck.',
          'Nothing here changes the team builder or the round solver. An idea that proves itself still has to be switched on there.',
        ]}
      />
      <ExperimentChoice
        fromRound={fromRound}
        setFromRound={setFromRound}
        chosen={chosen}
        setChosen={setChosen}
        disabled={running || accuracyState.measuring}
      />
      <p className="max-w-2xl text-gray-600">
        A round needs {variants.length + 1} scores, and only those not saved
        yet are solved; the accuracy check below solves nothing.
      </p>
      {progress && <p className="text-gray-600">{progress}</p>}
      <button
        onClick={run}
        disabled={running || rounds.length === 0}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {running
          ? `Solving round ${results.length + 1}/${rounds.length}…`
          : 'Run experiments'}
      </button>
      {results.length > 0 && (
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
      )}

      <AccuracyTables
        accuracy={accuracyState.accuracy}
        measured={accuracyState.measured}
        rounds={rounds}
        measure={accuracyState.measure}
        measuring={accuracyState.measuring}
        variants={variants}
        fromRound={fromRound}
      />
    </section>
  );
};

export default memo(ExperimentRunner);
