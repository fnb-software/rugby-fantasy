'use client';
import { useState } from 'react';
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

// Whose predictions are compared with what they really scored. The players are
// each column's own best, the ones it would pick.
const GROUPS: Group[] = [
  { key: 'starters', label: 'All starters', role: 'starter' },
  { key: 'topStarters', label: 'Top 30 starters', role: 'starter', top: 30 },
  { key: 'top60Starters', label: 'Top 60 starters', role: 'starter', top: 60 },
  { key: 'topBench', label: 'Top 15 bench players', role: 'sub', top: 15 },
];

// Starters of each position, all of them and each column's own best of each round
const POSITIONS: { id: number; label: string }[] = [
  { id: 5, label: 'Fullback' },
  { id: 6, label: 'Wing' },
  { id: 7, label: 'Centre' },
  { id: 8, label: 'Fly-half' },
  { id: 9, label: 'Scrum-half' },
  { id: 10, label: 'Back row' },
  { id: 11, label: 'Lock' },
  { id: 12, label: 'Prop' },
  { id: 13, label: 'Hooker' },
];
const POSITION_TOP = 8;

// Starters by the shirt number they wore, which says where they really played
const SHIRT_TOP = 5;
const SHIRT_GROUPS: Group[] = Array.from({ length: 15 }, (_, i) => i + 1).flatMap(
  (number) => [
    { key: `n${number}`, label: `#${number}, all starters`, role: 'starter', shirt: number },
    {
      key: `n${number}top`,
      label: `#${number}, top ${SHIRT_TOP}`,
      role: 'starter',
      shirt: number,
      top: SHIRT_TOP,
    },
  ],
) as Group[];
const POSITION_GROUPS: Group[] = POSITIONS.flatMap(({ id, label }) => [
  { key: `p${id}`, label: `${label}, all starters`, role: 'starter', positionId: id },
  {
    key: `p${id}top`,
    label: `${label}, top ${POSITION_TOP}`,
    role: 'starter',
    positionId: id,
    top: POSITION_TOP,
  },
]);
const ALL_KEYS = EXPERIMENTS.map(({ key }) => key);

// The full backtest's methods, predicted there, shown first in the accuracy
// tables to see what the experiments are compared with
const PROVEN: { key: string; label: string }[] = [
  { key: 'current', label: 'Plain' },
];
export type ProvenPredictions = Record<
  number,
  Record<string, Prediction[] | null>
>;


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
}) => {
  const [fromRound, setFromRound] = useState(4);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  // the solve under way: a row only appears once its whole round is done
  const [progress, setProgress] = useState('');
  const [accuracy, setAccuracy] = useState<Record<number, Record<string, Pair[]>>>();
  const [measuring, setMeasuring] = useState(false);
  const [chosen, setChosen] = useState<string[]>(ALL_KEYS);
  // what each table was filled with: ticking boxes afterwards leaves it as it is
  const [ran, setRan] = useState<Variant[]>([]);
  const [measured, setMeasured] = useState<Variant[]>([]);
  // the reference always runs, to compare with
  const variants = [
    REFERENCE,
    ...EXPERIMENTS.filter(({ key }) => chosen.includes(key)),
  ];
  const accuracyColumns = [...PROVEN, ...measured];

  const rounds = getTestableRounds(players).filter(
    (round) => round >= fromRound && clubMargins[String(round)],
  );

  const run = async () => {
    setRunning(true);
    setResults([]);
    setRan(variants);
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
        show(1, 'Best possible');
        result.best = await solveAndScore(withHindsight(everyone), everyone);
        for (const [i, variant] of variants.entries()) {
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
          result.scores[variant.key] = await solveAndScore(
            predictions,
            predictions,
          );
        }
      } catch (e) {
        console.error(`Experiment on round ${round} failed`, e);
        result.error = 'No team found';
      }
      setResults((previous) => [...previous, result]);
    }
    setRunning(false);
    setProgress('');
  };

  // No solving: how far each variant's predictions are from the real points
  const measure = async () => {
    setMeasuring(true);
    setAccuracy(undefined);
    setMeasured(variants);
    const pairs: Record<number, Record<string, Pair[]>> = {};
    for (const round of rounds) {
      const matches = fixtures[round] ?? [];
      const margins = clubMargins[String(round)];
      const venueModel = getVenueModel(players, fixtures, round);
      const lineupModel = getPlayedLineupModel(players, fixtures, round);
      const backModel = getPlayedBackModel(players, fixtures, round);
      const byVariant: Record<string, Prediction[]> = Object.fromEntries(
        variants.map((variant) => [
          variant.key,
          predictVariant({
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
          }),
        ]),
      );
      for (const { key } of PROVEN) {
        const predictions = proven[round]?.[key];
        if (predictions) byVariant[key] = predictions;
      }
      const numbers = new Map(
        shirtStarts.filter((s) => s.round === round).map((s) => [s.playerId, s.number]),
      );
      pairs[round] = Object.fromEntries(
        [...GROUPS, ...POSITION_GROUPS, ...SHIRT_GROUPS].flatMap((group) =>
          [...PROVEN, ...variants].filter(({ key }) => byVariant[key]).map(({ key }) => [
            `${group.key}:${key}`,
            getPairs({
              reference: byVariant[REFERENCE.key],
              variant: byVariant[key],
              group,
              numbers,
            }),
          ]),
        ),
      );
      // lets the page breathe between rounds
      await new Promise((resolve) => setTimeout(resolve));
    }
    setAccuracy(pairs);
    setMeasuring(false);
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
      <fieldset
        className="flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-1"
        disabled={running || measuring}
      >
        <legend className="font-bold">
          Experiments to run ({chosen.length} of {ALL_KEYS.length})
        </legend>
        {EXPERIMENTS.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={chosen.includes(key)}
              onChange={(e) =>
                setChosen((keys) =>
                  e.target.checked
                    ? [...keys, key]
                    : keys.filter((other) => other !== key),
                )
              }
            />
            {label}
          </label>
        ))}
        <button
          type="button"
          onClick={() => setChosen(ALL_KEYS)}
          className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300"
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setChosen([])}
          className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300"
        >
          None
        </button>
      </fieldset>
      <p className="max-w-2xl text-gray-600">
        Each round needs {variants.length + 1} solves; the accuracy check below solves nothing.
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

      <h3 className="font-bold mt-4">Prediction accuracy</h3>
      <Explanation
        why="A steadier test than team scores: one different pick can swing a round by 50 points, but every player's prediction counts here. It shows whether an idea predicts individual players better, whatever team the solver then picks."
        read={[
          'The first column is the full backtest’s "Plain", to compare the experiments with.',
          '"Plain" is the basic formula: a player\'s average individual points in the role, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s settings: no home adjustment, no price pull, no cap on tries, no mix for thin records, no bench starts.',
          'Each cell is "error · correlation", by round and overall; the lowest error and the highest correlation of each row are highlighted in green. Each prediction is the expected points of a player in the role he played that round (individual and team points), against the points the game gave him. Rounds start at "From round" above.',
          '"Error" is the average gap in points: lower is better. "Correlation" is how well the predictions order players the way the results did: higher is better, and it is what picking cares about, since only the ranking matters.',
          '"Top 30 starters" and "Top 15 bench players" are each column\'s own best predictions of each round, the players it would pick, so no column is handicapped by another\'s choice. "All starters" are the same players for every column.',
          'Differences in the second decimal of the correlation, or a point of error, are noise.',
        ]}
      />
      <button
        onClick={measure}
        disabled={measuring || rounds.length === 0}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {measuring ? 'Measuring…' : 'Measure accuracy'}
      </button>
      {accuracy && (
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Players</th>
                {accuracyColumns.map(({ key, label }) => (
                  <th key={key} className="pl-4">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GROUPS.flatMap((group) => {
                const id = (key: string) => `${group.key}:${key}`;
                return [
                  <tr key={group.key} className="font-bold">
                    <td className="text-left pt-2" colSpan={accuracyColumns.length + 1}>
                      {group.label}
                    </td>
                  </tr>,
                  ...rounds
                    .filter((round) => accuracy[round])
                    .map((round) => (
                      <tr key={`${group.key}:${round}`}>
                        <td className="text-left">Round {round}</td>
                        <AccuracyCells
                          pairs={accuracyColumns.map(
                            ({ key }) => accuracy[round][id(key)],
                          )}
                        />
                      </tr>
                    )),
                  <tr key={`${group.key}:all`} className="font-bold">
                    <td className="text-left">
                      Overall (
                      {
                        rounds.flatMap(
                          (round) => accuracy[round]?.[id(REFERENCE.key)] ?? [],
                        ).length
                      }
                      )
                    </td>
                    <AccuracyCells
                      pairs={accuracyColumns.map(({ key }) =>
                        rounds.flatMap(
                          (round) => accuracy[round]?.[id(key)] ?? [],
                        ),
                      )}
                    />
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </TableScroll>
      )}
      {accuracy && (
        <>
          <h3 className="font-bold mt-4">Is the difference real?</h3>
          <p className="max-w-2xl text-gray-600">
            Correlation of each column minus the Team builder&apos;s, with the
            95% range from resampling whole rounds. Green: the range is above
            zero, so the column ranks better. Red: below zero, worse. Anything
            else could be luck. Rows are the pooled groups above, which have the
            most players.
          </p>
          <TableScroll>
            <table className="text-right">
              <thead>
                <tr>
                  <th className="text-left">Players</th>
                  {accuracyColumns.filter(({ key }) => key !== REFERENCE.key).map(
                    ({ key, label }) => (
                      <th key={key} className="pl-4">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {GROUPS.map((group) => {
                  const played = rounds.filter((round) => accuracy[round]);
                  const byRound = (key: string) =>
                    played.map((round) => accuracy[round][`${group.key}:${key}`] ?? []);
                  return (
                    <tr key={group.key}>
                      <td className="text-left">{group.label}</td>
                      {accuracyColumns.filter(
                        ({ key }) => key !== REFERENCE.key,
                      ).map(({ key }) => {
                        return (
                          <GapCell
                            key={key}
                            gap={getCorrelationGap(
                              byRound(key),
                              byRound(REFERENCE.key),
                            )}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
          <h3 className="font-bold mt-4">Prediction accuracy by position</h3>
          <p className="max-w-2xl text-gray-600">
            Starters only, all rounds together, cells as above. &quot;Top{' '}
            {POSITION_TOP}&quot; is each column&apos;s own best {POSITION_TOP} of
            the position in each round.
          </p>
          <PooledTable
            groups={POSITION_GROUPS}
            accuracy={accuracy}
            rounds={rounds}
            columns={accuracyColumns}
          />
          <h3 className="font-bold mt-4">
            Prediction accuracy by shirt number
          </h3>
          <p className="max-w-2xl text-gray-600">
            The number a starter really wore (1 to 8 forwards, 9 to 15 backs),
            from the lineups, so a back row at 6, 7 or 8 or a centre at 12 or 13
            is told apart. Rounds without a lineup are missing. &quot;Top{' '}
            {SHIRT_TOP}&quot; is each column&apos;s own best {SHIRT_TOP} of the
            number in each round.
          </p>
          <PooledTable
            groups={SHIRT_GROUPS}
            accuracy={accuracy}
            rounds={rounds}
            columns={accuracyColumns}
          />
        </>
      )}
    </section>
  );
};

// Rows of "error · correlation" per group, all rounds together
const PooledTable = ({
  groups,
  accuracy,
  rounds,
  columns,
}: {
  groups: Group[];
  accuracy: Record<number, Record<string, Pair[]>>;
  rounds: number[];
  columns: { key: string; label: string }[];
}) => (
  <TableScroll>
    <table className="text-right">
      <thead>
        <tr>
          <th className="text-left">Players</th>
          {columns.map(({ key, label }) => (
            <th key={key} className="pl-4">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => {
          const pooled = (key: string) =>
            rounds.flatMap(
              (round) => accuracy[round]?.[`${group.key}:${key}`] ?? [],
            );
          return (
            <tr key={group.key}>
              <td className="text-left">
                {group.label} ({pooled(REFERENCE.key).length})
              </td>
              <AccuracyCells
                pairs={columns.map(({ key }) => pooled(key))}
              />
            </tr>
          );
        })}
      </tbody>
    </table>
  </TableScroll>
);

export default ExperimentRunner;
