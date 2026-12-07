'use client';
import { useMemo, useState } from 'react';
import { mean, type Margins, type Match, type Prediction } from './backtest';
import {
  getAccuracy,
  getCorrelationGap,
  getPairs,
  getRankPairs,
  getTopActual,
  type Group,
} from './accuracy';
import {
  getBenchChecks,
  getBuilderPriceOrder,
  getChecklistOrder,
} from './picks';
import { AccuracyCells, GapCell } from './AccuracyCells';
import Explanation from './Explanation';
import TableScroll from './TableScroll';

type Predicted =
  | 'current'
  | 'all'
  | 'oneTry'
  | 'minutes'
  | 'noStarts'
  | 'benchPrice';
// these are orders only: they predict no points
type Order = 'checklist' | 'builderPrice';
type Key = Predicted | Order;
const isOrder = (key: Key) => key === 'checklist' || key === 'builderPrice';

// shared names match the supersub picks
const COLUMNS: { key: Key; label: string }[] = [
  { key: 'current', label: 'Plain' },
  { key: 'all', label: 'Builder' },
  { key: 'builderPrice', label: 'Builder and price' },
  { key: 'oneTry', label: 'Bench: 1 try' },
  { key: 'minutes', label: 'Starts by minutes' },
  { key: 'noStarts', label: 'No bench starts' },
  { key: 'benchPrice', label: 'With price' },
  { key: 'checklist', label: 'Checklist' },
];
const REFERENCE: Key = 'all';

const GROUPS: Group[] = [
  { key: 'bench', label: 'All bench players', role: 'sub' },
  { key: 'topBench', label: 'Top 15 bench players', role: 'sub', top: 15 },
];

export type BenchRound = { round: number } & Record<
  Predicted,
  Prediction[] | null
>;

// how many of each column's first choices the "as supersub" row averages
const TOP_PICKS = 5;
// a supersub who comes off the bench counts three times
const SUPERSUB_WEIGHT = 3;

// How far each way of scoring the bench is from the real points. Every bench
// player counts, so it settles sooner than one supersub pick a round.
const BenchAccuracy = ({
  tested,
  players,
  fixtures,
  margins,
}: {
  tested: BenchRound[];
  players: any[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, for the rounds that have odds
  margins: Record<string, Margins>;
}) => {
  const [fromRound, setFromRound] = useState(4);
  const withChecklist = useMemo(
    () =>
      tested.map((t) => {
        const roundMargins = margins[String(t.round)];
        return {
          ...t,
          builderPrice: t.all
            ? getBuilderPriceOrder({
                predictions: t.all,
                players,
                round: t.round,
              })
            : null,
          checklist:
            t.current && roundMargins
              ? getChecklistOrder(
                  t.current,
                  getBenchChecks({
                    players,
                    matches: fixtures[t.round] ?? [],
                    round: t.round,
                    margins: roundMargins,
                  }),
                )
              : null,
        };
      }),
    [tested, players, fixtures, margins],
  );
  const rounds = withChecklist.filter(
    (t) => t.round >= fromRound && COLUMNS.every(({ key }) => t[key]),
  );
  const byRound = (group: Group, key: Key) =>
    rounds.map((t) =>
      getPairs({ reference: t[REFERENCE]!, variant: t[key]!, group }),
    );
  const [everyone] = GROUPS;
  const ranked = (key: Key) => byRound(everyone, key).map(getRankPairs);
  const asSupersub = (key: Key) => {
    const average = mean(
      byRound(everyone, key).flatMap(
        (pairs) => getTopActual(pairs, TOP_PICKS) ?? [],
      ),
    );
    return average === null ? '-' : (SUPERSUB_WEIGHT * average).toFixed(1);
  };

  return (
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Bench accuracy</h2>
      <Explanation
        why="A steadier test of the bench ideas than the supersub picks: one pick a round is mostly luck, while here every bench player's prediction counts."
        read={[
          'Each cell is "error · correlation": the average gap in points (lower is better), and how well the predictions order players as the results did (higher is better, and what picking cares about). The best of each row is in green.',
          '"Plain" is the basic formula: a player\'s average individual points in the role, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s settings: no home adjustment, no price pull, no cap on tries, no mix for thin records, no bench starts.',
          '"Builder" is what the team builder does by default for the bench: half a try counted a match at most, the thin-record mix and starts scaled by position. "Bench: 1 try" counts up to one. "Starts by minutes" scales them by minutes instead, "No bench starts" leaves them out, and "With price" leaves them out and mixes the bench average with what the price implies.',
          'Columns named as in the supersub picks above are the same methods. Each prediction is the expected bench score of a player who came off the bench that round, against the points the game gave him.',
          '"All bench players" are the same players for every column. "Top 15 bench players" are each column\'s own best of each round, the ones a supersub would come from.',
          'The "against Builder" rows give each column\'s correlation minus "Builder", with the 95% range from resampling whole rounds. Anything not green or red could be luck.',
          '"Builder and price" is the order of the supersub picks above. Like the checklist it predicts no points, so the first rows are empty for it. Judge it from round 12.',
          '"Checklist" is the supersub shortlist\'s "Checklist" order: checks passed, then back row, then "Plain". It predicts no points, so the first rows are empty for it. The checklist was drawn up from rounds 2–10, which flatter it: judge it from round 11.',
          '"Ordering within each round" ranks each round\'s bench players and measures how well the ranks follow the real points, which every column can be measured by. Its figures are not those of the first rows.',
          '"As supersub" is the average of what each column\'s first choices of a round would have brought, tripled. It is steadier than one pick a round, but still noisy.',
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
      {rounds.length === 0 ? (
        <p>No round with bookmaker odds.</p>
      ) : (
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Players ({rounds.length} rounds)</th>
                {COLUMNS.map(({ key, label }) => (
                  <th key={key} className="pl-4">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((group) => (
                <tr key={group.key}>
                  <td className="text-left">
                    {group.label} ({byRound(group, REFERENCE).flat().length})
                  </td>
                  <AccuracyCells
                    pairs={COLUMNS.map(({ key }) =>
                      isOrder(key) ? [] : byRound(group, key).flat(),
                    )}
                  />
                </tr>
              ))}
              {GROUPS.map((group) => (
                <tr key={`${group.key}:gap`}>
                  <td className="text-left">
                    {group.label}: against Builder
                  </td>
                  {COLUMNS.map(({ key }) =>
                    key === REFERENCE || isOrder(key) ? (
                      <td key={key}></td>
                    ) : (
                      <GapCell
                        key={key}
                        gap={getCorrelationGap(
                          byRound(group, key),
                          byRound(group, REFERENCE),
                        )}
                      />
                    ),
                  )}
                </tr>
              ))}
              <tr className="border-t">
                <td className="text-left">Ordering within each round</td>
                {COLUMNS.map(({ key }) => (
                  <td key={key}>
                    {getAccuracy(ranked(key).flat())?.correlation?.toFixed(2) ??
                      '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="text-left">Ordering: against Builder</td>
                {COLUMNS.map(({ key }) =>
                  key === REFERENCE ? (
                    <td key={key}></td>
                  ) : (
                    <GapCell
                      key={key}
                      gap={getCorrelationGap(ranked(key), ranked(REFERENCE))}
                    />
                  ),
                )}
              </tr>
              <tr>
                <td className="text-left">
                  First {TOP_PICKS} of each round, as supersub
                </td>
                {COLUMNS.map(({ key }) => (
                  <td key={key}>{asSupersub(key)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
};

export default BenchAccuracy;
