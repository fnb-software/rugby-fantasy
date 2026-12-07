'use client';
import { useState } from 'react';
import {
  getTestableRounds,
  getTypicalScores,
  mean,
  predictRound,
  withHindsight,
  type Prediction,
  type Margins,
  type Match,
} from './backtest';
import { getVenueModel, getVenueModifier } from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import type { ShirtStart } from './shirtNumbers';
import { getPriceModels } from '../../team-builder/priceShrink';
import {
  MAX_TRIES,
  type Fade,
  type Form,
} from '../../team-builder/projectPlayer';
import {
  getAccuracy,
  getCorrelationGap,
  getPairs,
  type Group,
  type Pair,
} from './accuracy';
import Explanation from './Explanation';
import { HINT_POINTS, type Hint } from '../../matchHints';
import TableScroll from './TableScroll';
import { format, percent, solveAndScore } from './teamScore';

// New ideas are tried here against the settled strategy, so the proven backtest
// above doesn't need to run each time. Once an idea has proved itself, move it to
// the team builder's defaults and drop it from this list.
type Variant = {
  key: string;
  label: string;
  // the team builder's cap unless a column sets its own (0 or more) or `uncapped`
  maxTries?: number;
  uncapped?: boolean;
  fade?: Fade;
  form?: Form;
  // thin records: how many earlier appearances still blend, and the weight
  thin?: { maxCount: number; weight: number };
  // a starter's average pulled toward what his price implies, counted as that
  // many matches (replaces the thin blend for starters)
  price?: { weight: number };
  // the fixture card's hint, applied as points (HINT_POINTS)
  hint?: Hint;
  // bars bench players of wet matches from the supersub. It changes the solve
  // only, not the predictions, so the accuracy tables leave it out.
  noWetSupersub?: boolean;
};

// Clubs each hint applies to, by round
export type HintClubs = Record<number, Record<Hint, string[]>>;

// The latest three results weigh almost the same, then each older one halves:
// 1, .98, .95, .48, .24, .12 (the sixth back counts a ninth of the latest)
const PLATEAU_FADE: Fade = (ago) =>
  ago < 3 ? 1 - 0.025 * ago : 0.95 * 0.5 ** (ago - 2);

const REFERENCE: Variant = { key: 'reference', label: 'Team builder' };
const EXPERIMENTS: Variant[] = [
  // the team builder counts one try a match: this is how it did without
  { key: 'uncapped', label: 'No try cap', uncapped: true },
  { key: 'wet', label: `Wet: ${HINT_POINTS.wet}`, hint: 'wet' },
  { key: 'noWetSupersub', label: 'No wet supersub', noWetSupersub: true },
  {
    key: 'synthetic',
    label: `Synthetic visitors: +${HINT_POINTS.syntheticVisitor}`,
    hint: 'syntheticVisitor',
  },
  { key: 'price5', label: 'Price: average pulled toward the price, weight 5', price: { weight: 5 } },
  { key: 'price8', label: 'Price: average pulled toward the price, weight 8', price: { weight: 8 } },
  { key: 'fade90', label: 'Fade 0.9', fade: 0.9 },
  { key: 'plateau', label: 'Fade: last 3 flat, then halving', fade: PLATEAU_FADE },
  { key: 'form50', label: 'Form: half last 3', form: { games: 3, weight: 0.5 } },
  { key: 'form100', label: 'Form: only last 3', form: { games: 3, weight: 1 } },
];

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
const VARIANTS = [REFERENCE, ...EXPERIMENTS];

// The full backtest's methods, predicted there, shown first in the accuracy
// tables to see what the experiments are compared with
const PROVEN: { key: string; label: string }[] = [
  { key: 'current', label: 'Plain' },
];
export type ProvenPredictions = Record<
  number,
  Record<string, Prediction[] | null>
>;
const PREDICTING = VARIANTS.filter((v) => !v.noWetSupersub);
const ACCURACY_COLUMNS = [...PROVEN, ...PREDICTING];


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
  hintClubs,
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
  // rounds without saved weather have no wet clubs
  hintClubs: HintClubs;
}) => {
  const [fromRound, setFromRound] = useState(4);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [accuracy, setAccuracy] = useState<Record<number, Record<string, Pair[]>>>();
  const [measuring, setMeasuring] = useState(false);

  const rounds = getTestableRounds(players).filter(
    (round) => round >= fromRound && clubMargins[String(round)],
  );

  const run = async () => {
    setRunning(true);
    setResults([]);
    for (const round of rounds) {
      const result: Result = { round, scores: {} };
      try {
        const matches = fixtures[round] ?? [];
        const margins = clubMargins[String(round)];
        const venueModel = getVenueModel(players, fixtures, round);
        const everyone = predictRound({ players, matches, round, margins: {} });
        result.best = await solveAndScore(withHindsight(everyone), everyone);
        for (const variant of VARIANTS) {
          const predictions = predictVariant({
            players,
            matches,
            round,
            margins,
            venueModel,
            variant,
            hintClubs: hintClubs[round],
          });
          const barred = variant.noWetSupersub
            ? getClubPlayerIds(players, hintClubs[round]?.wet)
            : [];
          result.scores[variant.key] = await solveAndScore(
            predictions,
            predictions,
            barred,
          );
        }
      } catch (e) {
        console.error(`Experiment on round ${round} failed`, e);
        result.error = 'No team found';
      }
      setResults((previous) => [...previous, result]);
    }
    setRunning(false);
  };

  // No solving: how far each variant's predictions are from the real points
  const measure = async () => {
    setMeasuring(true);
    setAccuracy(undefined);
    const pairs: Record<number, Record<string, Pair[]>> = {};
    for (const round of rounds) {
      const matches = fixtures[round] ?? [];
      const margins = clubMargins[String(round)];
      const venueModel = getVenueModel(players, fixtures, round);
      const byVariant: Record<string, Prediction[]> = Object.fromEntries(
        PREDICTING.map((variant) => [
          variant.key,
          predictVariant({
            players,
            matches,
            round,
            margins,
            venueModel,
            variant,
            hintClubs: hintClubs[round],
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
          ACCURACY_COLUMNS.filter(({ key }) => byVariant[key]).map(({ key }) => [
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
    (r) => r.best && VARIANTS.every(({ key }) => r.scores[key] !== undefined),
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
        why="Tries new ideas against the settled strategy without running the whole backtest. Only the ideas listed here are replayed, each with the team builder's defaults (bookmaker margins, home adjustment, thin records, max 1 try a match) underneath."
        read={[
          '"Team builder" is the reference, the same column as in the full backtest above. Each other column changes one thing about the individual points projected.',
          'The team builder counts no more than one try per match when averaging a player\'s points, as does every column here except "No try cap", which shows what that setting adds. Team points and the game\'s real scores are untouched.',
          '"Wet" and "Synthetic visitors" add the fixture card hints to the expected points of the players concerned. Wet needs the round\'s weather saved from the admin page. Only matches with rain or a synthetic pitch can differ. Their sizes were measured on matches up to round 11, so judge them from round 12.',
          '"No wet supersub" predicts as the Team builder but does not let a bench player of a wet match be the supersub. It only differs in a round where the builder picked one, and is not in the accuracy tables, which it cannot change.',
          '"Fade 0.9" weights each earlier appearance in a role by that factor per appearance since: the latest counts 1, the one before 0.9, then 0.81. Someone who plays every week fades fast; someone who rarely plays barely does.',
          '"Last 3 flat, then halving" counts the latest three appearances almost equally (1, 0.98, 0.95), then each older one half as much: 0.48, 0.24, 0.12 for the sixth back.',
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
      <p className="max-w-2xl text-gray-600">
        Each round needs {VARIANTS.length + 1} solves; the accuracy check below solves nothing.
      </p>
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
                {VARIANTS.map(({ key, label }) => (
                  <th key={key} className="pl-4">
                    {label}
                  </th>
                ))}
                <th className="pl-4">Best possible</th>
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
                  {VARIANTS.map(({ key }) => (
                    <td key={key}>{format(r.scores[key])}</td>
                  ))}
                  <td>{format(r.best)}</td>
                  <td>{format(leaders[String(r.round)])}</td>
                  <td>{format(league[String(r.round)])}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="text-left">
                  Average share of best ({complete.length} rounds)
                </td>
                {VARIANTS.map(({ key }) => (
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
                {VARIANTS.map(({ key }) => (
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
                {VARIANTS.map(({ key }) => (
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
          'The first four columns are the full backtest’s methods, to compare the experiments with. Each cell is "error · correlation", by round and overall; the lowest error and the highest correlation of each row are highlighted in green. Each prediction is the expected points of a player in the role he played that round (individual and team points), against the points the game gave him. Rounds start at "From round" above.',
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
                {ACCURACY_COLUMNS.map(({ key, label }) => (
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
                    <td className="text-left pt-2" colSpan={ACCURACY_COLUMNS.length + 1}>
                      {group.label}
                    </td>
                  </tr>,
                  ...rounds
                    .filter((round) => accuracy[round])
                    .map((round) => (
                      <tr key={`${group.key}:${round}`}>
                        <td className="text-left">Round {round}</td>
                        <AccuracyCells
                          pairs={ACCURACY_COLUMNS.map(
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
                      pairs={ACCURACY_COLUMNS.map(({ key }) =>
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
                  {ACCURACY_COLUMNS.filter(({ key }) => key !== REFERENCE.key).map(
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
                      {ACCURACY_COLUMNS.filter(
                        ({ key }) => key !== REFERENCE.key,
                      ).map(({ key }) => {
                        const gap = getCorrelationGap(
                          byRound(key),
                          byRound(REFERENCE.key),
                        );
                        const sign = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;
                        return (
                          <td
                            key={key}
                            className={
                              gap && gap.low > 0
                                ? 'bg-emerald-100 text-emerald-900'
                                : gap && gap.high < 0
                                ? 'bg-red-100 text-red-900'
                                : undefined
                            }
                          >
                            {gap
                              ? `${sign(gap.difference)} [${sign(gap.low)}, ${sign(gap.high)}]`
                              : '-'}
                          </td>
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
          />
        </>
      )}
    </section>
  );
};

// One cell per column, "error · correlation". In each row the lowest error and
// the highest correlation are highlighted, as shown (ties included), unless every
// column shows the same.
const AccuracyCells = ({ pairs }: { pairs: Pair[][] }) => {
  const accuracies = pairs.map(getAccuracy);
  const errors = accuracies.map((a) =>
    a ? a.meanAbsError.toFixed(1) : undefined,
  );
  const correlations = accuracies.map((a) =>
    a?.correlation == null ? undefined : a.correlation.toFixed(2),
  );
  const best = (shown: (string | undefined)[], better: 'low' | 'high') => {
    const values = shown.flatMap((s) => (s === undefined ? [] : [parseFloat(s)]));
    if (new Set(values).size < 2) return undefined;
    return better === 'low' ? Math.min(...values) : Math.max(...values);
  };
  const lowestError = best(errors, 'low');
  const highestCorrelation = best(correlations, 'high');
  const highlight = 'rounded bg-emerald-100 px-1 font-semibold text-emerald-900';
  return (
    <>
      {accuracies.map((a, i) => (
        <td key={i}>
          {a ? (
            <>
              <span
                className={
                  errors[i] !== undefined && parseFloat(errors[i]!) === lowestError
                    ? highlight
                    : undefined
                }
              >
                {errors[i]}
              </span>
              {' · '}
              <span
                className={
                  correlations[i] !== undefined &&
                  parseFloat(correlations[i]!) === highestCorrelation
                    ? highlight
                    : undefined
                }
              >
                {correlations[i] ?? '-'}
              </span>
            </>
          ) : (
            '-'
          )}
        </td>
      ))}
    </>
  );
};

// Rows of "error · correlation" per group, all rounds together
const PooledTable = ({
  groups,
  accuracy,
  rounds,
}: {
  groups: Group[];
  accuracy: Record<number, Record<string, Pair[]>>;
  rounds: number[];
}) => (
  <TableScroll>
    <table className="text-right">
      <thead>
        <tr>
          <th className="text-left">Players</th>
          {ACCURACY_COLUMNS.map(({ key, label }) => (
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
                pairs={ACCURACY_COLUMNS.map(({ key }) => pooled(key))}
              />
            </tr>
          );
        })}
      </tbody>
    </table>
  </TableScroll>
);

const getClubPlayerIds = (players: any[], clubs: string[] = []): number[] =>
  players.filter((p) => clubs.includes(p.club)).map((p) => p.id);

// Same settings as the team builder (bookmaker margins, home adjustment, max 1 try, thin
// records) plus the variant's change
const predictVariant = ({
  players,
  matches,
  round,
  margins,
  venueModel,
  variant: { maxTries: variantTries, uncapped, fade, form, thin, price, hint },
  hintClubs,
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  venueModel: ReturnType<typeof getVenueModel>;
  variant: Variant;
  hintClubs?: Record<Hint, string[]>;
}): Prediction[] => {
  const maxTries = uncapped ? undefined : variantTries ?? MAX_TRIES;
  const predictions = predictRound({
    players,
    matches,
    round,
    margins,
    maxTries,
    fade,
    form,
    price: price && {
      models: getPriceModels(players, round, { maxTries }),
      weight: price.weight,
    },
    blend: {
      typical: getTypicalScores(players, round, { maxTries }),
      weight: thin?.weight ?? THIN_WEIGHT,
      maxCount: thin?.maxCount ?? THIN_MAX_COUNT,
    },
    starterAdjustment: (p, _minutes, fixture) =>
      getVenueModifier({ model: venueModel, playerId: p.id, ...fixture }),
  });
  if (!hint) return predictions;
  const ids = new Set(getClubPlayerIds(players, hintClubs?.[hint]));
  return predictions.map((p) =>
    ids.has(p.id)
      ? {
          ...p,
          expectedStarterPoints: p.expectedStarterPoints + HINT_POINTS[hint],
          expectedSubPoints: p.expectedSubPoints + HINT_POINTS[hint],
        }
      : p,
  );
};

export default ExperimentRunner;
