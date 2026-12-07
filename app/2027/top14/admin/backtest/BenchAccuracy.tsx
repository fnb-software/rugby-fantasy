'use client';
import { useState } from 'react';
import type { Prediction } from './backtest';
import { getCorrelationGap, getPairs, type Group } from './accuracy';
import { AccuracyCells, GapCell } from './AccuracyCells';
import Explanation from './Explanation';
import TableScroll from './TableScroll';

type Key = 'current' | 'all' | 'minutes' | 'noStarts' | 'benchPrice';

// the same names as in the supersub picks
const COLUMNS: { key: Key; label: string }[] = [
  { key: 'current', label: 'Plain' },
  { key: 'all', label: 'Builder' },
  { key: 'minutes', label: 'Starts by minutes' },
  { key: 'noStarts', label: 'No bench starts' },
  { key: 'benchPrice', label: 'With price' },
];
const REFERENCE: Key = 'all';

const GROUPS: Group[] = [
  { key: 'bench', label: 'All bench players', role: 'sub' },
  { key: 'topBench', label: 'Top 15 bench players', role: 'sub', top: 15 },
];

export type BenchRound = { round: number } & Record<Key, Prediction[] | null>;

// How far each way of scoring the bench is from the real points. Every bench
// player counts, so it settles sooner than one supersub pick a round.
const BenchAccuracy = ({ tested }: { tested: BenchRound[] }) => {
  const [fromRound, setFromRound] = useState(4);
  const rounds = tested.filter(
    (t) => t.round >= fromRound && COLUMNS.every(({ key }) => t[key]),
  );
  const byRound = (group: Group, key: Key) =>
    rounds.map((t) =>
      getPairs({ reference: t[REFERENCE]!, variant: t[key]!, group }),
    );

  return (
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Bench accuracy</h2>
      <Explanation
        why="A steadier test of the bench ideas than the supersub picks: one pick a round is mostly luck, while here every bench player's prediction counts."
        read={[
          'Each cell is "error · correlation": the average gap in points (lower is better), and how well the predictions order players as the results did (higher is better, and what picking cares about). The best of each row is in green.',
          '"Plain" is the basic formula: a player\'s average individual points in the role, plus the team points of the predicted margin for the minutes they usually play. It has none of the team builder\'s settings: no home adjustment, no price pull, no cap on tries, no mix for thin records, no bench starts.',
          '"Builder" is what the team builder does by default for the bench: at most one try counted a match, the thin-record mix and starts scaled by position. "Starts by minutes" scales them by minutes instead, "No bench starts" leaves them out, and "With price" leaves them out and mixes the bench average with what the price implies.',
          'The columns are those of the supersub picks above. Each prediction is the expected bench score of a player who came off the bench that round, against the points the game gave him.',
          '"All bench players" are the same players for every column. "Top 15 bench players" are each column\'s own best of each round, the ones a supersub would come from.',
          'The last two rows give each column\'s correlation minus "Builder", with the 95% range from resampling whole rounds. Anything not green or red could be luck.',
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
                    pairs={COLUMNS.map(({ key }) => byRound(group, key).flat())}
                  />
                </tr>
              ))}
              {GROUPS.map((group) => (
                <tr key={`${group.key}:gap`}>
                  <td className="text-left">
                    {group.label}: against Builder
                  </td>
                  {COLUMNS.map(({ key }) =>
                    key === REFERENCE ? (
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
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
};

export default BenchAccuracy;
