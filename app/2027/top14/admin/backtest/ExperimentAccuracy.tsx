'use client';
import { useState } from 'react';
import {
  mean,
  type Prediction,
  type Margins,
  type Match,
} from './backtest';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedLineupModel } from '../../team-builder/lineupStrength';
import { getPlayedBackModel } from './unitStrength';
import type { ShirtStart } from './shirtNumbers';
import { getSlumpModifiers, SLUMP_GAMES } from '../../team-builder/slump';
import { MAX_TRIES } from '../../team-builder/projectPlayer';
import { predictVariant, REFERENCE, type Variant } from './experiments';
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
import { format, percent } from './teamScore';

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

// The few players the "Slump" experiment changes, too few to show in the
// pooled groups
const SLUMP_GROUPS: Group[] = [
  { key: 'slump', label: 'Slumping outliers', role: 'starter', slump: true },
];

// The full backtest's methods, predicted there, shown first in the accuracy
// tables to see what the experiments are compared with
const PROVEN: { key: string; label: string }[] = [
  { key: 'current', label: 'Plain' },
];
export type ProvenPredictions = Record<
  number,
  Record<string, Prediction[] | null>
>;



type Accuracy = Record<number, Record<string, Pair[]>>;

// No solving: how far each variant's predictions are from the real points. The
// state lives here so the button can sit with the others that start work.
export const useAccuracy = ({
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
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  clubMargins: Record<string, Margins>;
  shirtStarts: ShirtStart[];
  // the full backtest's predictions per round, by method
  proven: ProvenPredictions;
  wetClubs: Record<number, string[]>;
  refereeClubs: Record<number, string[]>;
  recentMinutes: Record<number, Record<number, number>>;
  rounds: number[];
  variants: Variant[];
}) => {
  const [accuracy, setAccuracy] = useState<Accuracy>();
  const [measuring, setMeasuring] = useState(false);
  // what the table was filled with: ticking boxes afterwards leaves it as it is
  const [measured, setMeasured] = useState<Variant[]>([]);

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
      const slumping = getSlumpModifiers(players, round, {
        maxTries: MAX_TRIES,
      });
      pairs[round] = Object.fromEntries(
        [...GROUPS, ...SLUMP_GROUPS, ...POSITION_GROUPS, ...SHIRT_GROUPS].flatMap((group) =>
          [...PROVEN, ...variants].filter(({ key }) => byVariant[key]).map(({ key }) => [
            `${group.key}:${key}`,
            getPairs({
              reference: byVariant[REFERENCE.key],
              variant: byVariant[key],
              group,
              numbers,
              slumping,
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

  return { accuracy, measuring, measured, measure };
};

// The explanation, button and tables of the measured accuracy: a subsection of
// the experiments
export const AccuracyTables = function AccuracyTables({
  accuracy,
  measured,
  rounds,
  measure,
  measuring,
  variants,
  fromRound,
}: {
  accuracy?: Accuracy;
  measured: Variant[];
  rounds: number[];
  measure: () => void;
  measuring: boolean;
  // what is ticked above now: the reference and the chosen experiments
  variants: Variant[];
  fromRound: number;
}) {
  const accuracyColumns = [...PROVEN, ...measured];
  return (
    <div className="flex flex-col gap-2 items-start w-full border-t pt-4 mt-4">
      <h3 className="font-bold">Experiments: prediction accuracy</h3>
      <p className="max-w-2xl">
        Part of the experiments above: it measures whatever is ticked in the
        experiment boxes (now {variants.length - 1} ticked, beside{' '}
        {REFERENCE.label}), from round {fromRound}, the same inputs as
        &quot;Run experiments&quot;. The tables show what was ticked when you
        last pressed &quot;Measure accuracy&quot;: change the ticks, then press it
        again.
      </p>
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
          <h3 className="font-bold mt-4">
            Prediction accuracy: slumping outliers
          </h3>
          <p className="max-w-2xl text-gray-600">
            Only the starters the &quot;Slump&quot; experiments change, all
            rounds together: in the best tenth of their position by average,
            with their last {SLUMP_GAMES} starts far below it. The same players
            for every column, with their number in brackets. There are few, so
            compare the error and ignore the correlation.
          </p>
          <PooledTable
            groups={SLUMP_GROUPS}
            accuracy={accuracy}
            rounds={rounds}
            columns={accuracyColumns}
          />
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
    </div>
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

