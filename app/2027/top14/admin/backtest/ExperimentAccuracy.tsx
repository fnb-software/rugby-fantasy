'use client';
import { memo, useState } from 'react';
import {
  mean,
  type Prediction,
  type Match,
} from './backtest';
import type { Source, SourceKey } from './marginSources';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedBackModel } from './unitStrength';
import { getShirtStarts, type Lineups } from './shirtNumbers';
import { getSlumpModifiers, SLUMP_GAMES } from '../../team-builder/slump';
import {
  PLAIN,
  predictPlain,
  predictVariant,
  REFERENCE,
  VARIANTS,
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
import { format, percent } from './teamScore';

// Whose predictions are compared with what they really scored. The players are
// each column's own best, the ones it would pick.
const GROUPS: Group[] = [
  { key: 'starters', label: 'All starters', role: 'starter' },
  { key: 'topStarters', label: 'Top 30 starters', role: 'starter', top: 30 },
  { key: 'top60Starters', label: 'Top 60 starters', role: 'starter', top: 60 },
  { key: 'topBench', label: 'Top 15 bench players', role: 'sub', top: 15 },
];

// Those the parameter tables can show: the parameters only change starters
export const SECTION_GROUPS = GROUPS.filter(({ role }) => role === 'starter');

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

// The full backtest's "Plain", shown first in the accuracy tables to see what
// the experiments are compared with
const PROVEN = { key: 'current', label: 'Plain' };

type Accuracy = Record<number, Record<string, Pair[]>>;

// What "Measure accuracy" found: every column's pairs by round, the rounds, and
// the columns ticked then, which the detailed tables show
export type Measured = {
  pairs: Accuracy;
  rounds: number[];
  columns: Variant[];
};

// Resampling takes seconds: what was worked out from a measurement's or last
// season's pairs is kept, so that a table shown again after a change of the
// margin ticks, or moved to another source, does not freeze the page
const resampled = new WeakMap<object, Map<string, unknown>>();
export const keepFor = <T,>(pairs: object, key: string, work: () => T): T => {
  let kept = resampled.get(pairs);
  if (!kept) resampled.set(pairs, (kept = new Map()));
  if (!kept.has(key)) kept.set(key, work());
  return kept.get(key) as T;
};

// No solving: how far each variant's predictions are from the real points. The
// state lives here so the button can sit with the others that start work.
export const useAccuracy = ({
  players,
  fixtures,
  sources,
  lineups,
  wetClubs,
  refereeClubs,
  recentMinutes,
  rounds,
  variants,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  // the ticked margin sources
  sources: Source[];
  // for the shirt numbers worn
  lineups: Lineups;
  wetClubs: Record<number, string[]>;
  refereeClubs: Record<number, string[]>;
  recentMinutes: Record<number, Record<number, number>>;
  // those any of the sources has
  rounds: number[];
  // the ticked columns
  variants: Variant[];
}) => {
  // ticking boxes or changing the round afterwards leaves it as it is
  const [measured, setMeasured] = useState<
    Partial<Record<SourceKey, Measured>>
  >({});
  const [measuring, setMeasuring] = useState(false);

  const measure = async () => {
    setMeasuring(true);
    setMeasured({});
    const everything = [REFERENCE, PLAIN, ...VARIANTS];
    const pairs: Partial<Record<SourceKey, Accuracy>> = {};
    const shirtStarts = getShirtStarts(players, lineups).starts;
    for (const round of rounds) {
      // lets the page breathe between rounds
      await new Promise((resolve) => setTimeout(resolve));
      const matches = fixtures[round] ?? [];
      const venueModel = getVenueModel(players, fixtures, round);
      const backModel = getPlayedBackModel(players, fixtures, round);
      const numbers = new Map(
        shirtStarts.filter((s) => s.round === round).map((s) => [s.playerId, s.number]),
      );
      // as the "Slump" columns find them
      const slumping = getSlumpModifiers(players, round, {
        maxTries: REFERENCE.maxTries,
      });
      for (const source of sources) {
        const margins = source.clubMargins[String(round)];
        if (!margins) continue;
        const byVariant: Record<string, Prediction[]> = Object.fromEntries(
          everything.map((variant) => [
            variant.key,
            predictVariant({
              players,
              matches,
              round,
              margins,
              venueModel,
              backModel,
              variant,
              wetClubs: wetClubs[round],
              refereeClubs: refereeClubs[round],
              recentMinutes: recentMinutes[round],
            }),
          ]),
        );
        byVariant[PROVEN.key] = predictPlain({
          players,
          matches,
          round,
          margins,
        });
        (pairs[source.key] ??= {})[round] = Object.fromEntries(
          [...GROUPS, ...SLUMP_GROUPS, ...POSITION_GROUPS, ...SHIRT_GROUPS].flatMap((group) =>
            Object.keys(byVariant).map((key) => [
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
      }
    }
    setMeasured(
      Object.fromEntries(
        sources.flatMap(({ key, clubMargins }) => {
          const own = rounds.filter((round) => clubMargins[String(round)]);
          return own.length
            ? [[key, { pairs: pairs[key]!, rounds: own, columns: variants }]]
            : [];
        }),
      ),
    );
    setMeasuring(false);
  };

  return { measured, measuring, measure };
};

// The detailed tables of the measured accuracy: a subsection of the experiments
export const AccuracyTables = memo(function AccuracyTables({
  measured,
}: {
  measured: Measured;
}) {
  const { pairs: accuracy, rounds } = measured;
  const accuracyColumns = [PROVEN, ...measured.columns];
  return (
    <div className="flex flex-col gap-2 items-start w-full border-t pt-4 mt-4">
      <h3 className="font-bold">Experiments: prediction accuracy</h3>
      <Explanation
        why="A steadier test than team scores: one different pick can swing a round by 50 points, but every player's prediction counts here. It shows whether an idea predicts individual players better, whatever team the solver then picks."
        read={[
          'The columns are the full backtest’s "Plain", then "Team builder", "Plain, builder\'s bench" and whatever was ticked under "Solve" above when you last pressed "Measure accuracy".',
          'The full backtest\'s "Plain" is the price pull alone: a player\'s average individual points in the role, pulled toward what their price implies for starters, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s other settings. "Plain, builder\'s bench" differs from it in bench scores only, which it takes from the team builder.',
          'Each cell is "error · correlation", by round and overall; the lowest error and the highest correlation of each row are highlighted in green. Each prediction is the expected points of a player in the role he played that round (individual and team points), against the points the game gave him. Rounds start at "From round" above.',
          '"Error" is the average gap in points: lower is better. "Correlation" is how well the predictions order players the way the results did: higher is better, and it is what picking cares about, since only the ranking matters.',
          '"Top 30 starters" and "Top 15 bench players" are each column\'s own best predictions of each round, the players it would pick, so no column is handicapped by another\'s choice. "All starters" are the same players for every column.',
          'Differences in the second decimal of the correlation, or a point of error, are noise.',
        ]}
      />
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
                ...rounds.map((round) => (
                  <tr key={`${group.key}:${round}`}>
                    <td className="text-left">Round {round}</td>
                    <AccuracyCells
                      pairs={accuracyColumns.map(
                        ({ key }) => accuracy[round][id(key)] ?? [],
                      )}
                    />
                  </tr>
                )),
                <tr key={`${group.key}:all`} className="font-bold">
                  <td className="text-left">
                    Overall (
                    {
                      rounds.flatMap(
                        (round) => accuracy[round][id(REFERENCE.key)] ?? [],
                      ).length
                    }
                    )
                  </td>
                  <AccuracyCells
                    pairs={accuracyColumns.map(({ key }) =>
                      rounds.flatMap((round) => accuracy[round][id(key)] ?? []),
                    )}
                  />
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </TableScroll>
      <h3 className="font-bold mt-4">Is the difference real?</h3>
      <p className="max-w-2xl text-gray-600">
        Correlation of each column minus the Team builder&apos;s, with the 95%
        range from resampling whole rounds. Green: the range is above zero, so
        the column ranks better. Red: below zero, worse. Anything else could be
        luck. With fewer than three measured rounds, or a gap shown as 0.00,
        neither colour. Rows are the pooled groups above, which have the most
        players.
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
              const byRound = (key: string) =>
                rounds.map(
                  (round) => accuracy[round][`${group.key}:${key}`] ?? [],
                );
              return (
                <tr key={group.key}>
                  <td className="text-left">{group.label}</td>
                  {accuracyColumns.filter(
                    ({ key }) => key !== REFERENCE.key,
                  ).map(({ key }) => (
                    <GapCell
                      key={key}
                      gap={keepFor(accuracy, `${group.key}:${key}`, () =>
                        getCorrelationGap(byRound(key), byRound(REFERENCE.key)),
                      )}
                    />
                  ))}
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
        Only the starters the slump rule changes, all rounds
        together: in the best tenth of their position by average, with their
        last {SLUMP_GAMES} starts far below it. The same players for every
        column, with their number in brackets. There are few, so compare the
        error and ignore the correlation.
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
        {POSITION_TOP}&quot; is each column&apos;s own best {POSITION_TOP} of the
        position in each round.
      </p>
      <PooledTable
        groups={POSITION_GROUPS}
        accuracy={accuracy}
        rounds={rounds}
        columns={accuracyColumns}
      />
      <h3 className="font-bold mt-4">Prediction accuracy by shirt number</h3>
      <p className="max-w-2xl text-gray-600">
        The number a starter really wore (1 to 8 forwards, 9 to 15 backs), from
        the lineups, so a back row at 6, 7 or 8 or a centre at 12 or 13 is told
        apart. Rounds without a lineup are missing. &quot;Top {SHIRT_TOP}&quot;
        is each column&apos;s own best {SHIRT_TOP} of the number in each round.
      </p>
      <PooledTable
        groups={SHIRT_GROUPS}
        accuracy={accuracy}
        rounds={rounds}
        columns={accuracyColumns}
      />
    </div>
  );
});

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

