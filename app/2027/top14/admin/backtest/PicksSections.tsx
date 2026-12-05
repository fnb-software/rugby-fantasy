import { useMemo } from 'react';
import { POSITION_LABELS } from '../../statsUtil';
import type { MyTeams } from '../../myTeam';
import {
  mean,
  predictRound,
  scoreTeam,
  getTypicalScores,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import {
  comparePicks,
  getRateEstimates,
  type PickResult,
  type PickRole,
} from './picks';
import { getShirtNumberStats, type Lineups } from './shirtNumbers';
import TableScroll from './TableScroll';

// fewer starts than this say nothing
const MIN_STARTS = 5;
const BLEND_WEIGHT = 3;
const COLUMNS: { key: keyof PickResult; label: string }[] = [
  { key: 'current', label: 'Current' },
  { key: 'blended', label: 'Blended' },
  { key: 'shirt', label: '+ shirt' },
  { key: 'venue', label: '+ home' },
  { key: 'thin', label: '+ thin' },
  { key: 'all', label: 'Builder' },
  { key: 'rate', label: 'By rate' },
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];

export const PicksSections = ({
  players,
  rounds,
  fixtures,
  savedMargins,
  myTeams,
  adjusted,
}: {
  players: any[];
  rounds: number[];
  fixtures: Record<number, Match[]>;
  savedMargins: Record<string, Margins>;
  myTeams: MyTeams;
  // predictions with modifiers, by round, with your saved margins
  adjusted: Record<
    number,
    Record<'shirt' | 'venue' | 'thin' | 'all', Prediction[] | null>
  >;
}) => {
  const names = useMemo(
    () => new Map<number, string>(players.map((p) => [p.id, p.nom])),
    [players],
  );
  const perRound = useMemo(
    () =>
      rounds.flatMap((round) => {
        const margins = savedMargins[String(round)];
        if (!margins) return [];
        const matches = fixtures[round] ?? [];
        const args = { players, matches, round, margins };
        return [
          {
            round,
            mine: myTeams[String(round)],
            current: predictRound(args),
            blended: predictRound({
              ...args,
              blend: {
                typical: getTypicalScores(players, round),
                weight: BLEND_WEIGHT,
              },
            }),
            shirt: adjusted[round]?.shirt ?? predictRound(args),
            venue: adjusted[round]?.venue ?? predictRound(args),
            thin: adjusted[round]?.thin ?? predictRound(args),
            all: adjusted[round]?.all ?? predictRound(args),
            rate: getRateEstimates(args),
          },
        ];
      }),
    [players, rounds, fixtures, savedMargins, myTeams, adjusted],
  );

  const table = (role: PickRole, fromSquad: boolean) => {
    const results = perRound.flatMap(({ round, mine, ...predictions }) => {
      if (fromSquad && !mine) return [];
      return [
        {
          round,
          result: comparePicks({
            role,
            ...predictions,
            yourId:
              role === 'captain' ? mine?.captainId : mine?.teamIds[15],
            squad: fromSquad ? mine!.teamIds : undefined,
          }),
        },
      ];
    });
    const title = `${role === 'captain' ? 'Captain' : 'Supersub'}, ${
      fromSquad ? 'chosen from your 18' : 'chosen from everyone'
    }`;
    // average only rounds where every column has a pick, to compare like with like
    const complete = results.filter(({ result }) =>
      COLUMNS.every(({ key }) => result[key]),
    );
    return (
      <section key={title}>
        <h2 className="font-bold">{title}</h2>
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Round</th>
                {COLUMNS.map(({ key, label }) => (
                  <th key={key} className="pl-4">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map(({ round, result }) => (
                <tr key={round}>
                  <td className="text-left">{round}</td>
                  {COLUMNS.map(({ key }) => {
                    const pick = result[key];
                    return (
                      <td key={key} className="pl-4">
                        {pick
                          ? `${names.get(pick.id) ?? pick.id} ${pick.points.toFixed(0)}`
                          : '-'}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="font-bold">
                <td className="text-left">Average ({complete.length} rounds)</td>
                {COLUMNS.map(({ key }) => (
                  <td key={key} className="pl-4">
                    {mean(
                      complete.map(({ result }) => result[key]!.points),
                    )?.toFixed(1) ?? '-'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </TableScroll>
      </section>
    );
  };

  const teams = rounds.flatMap((round) => {
    const mine = myTeams[String(round)];
    if (!mine) return [];
    const predictions = predictRound({
      players,
      matches: fixtures[round] ?? [],
      round,
      margins: {},
    });
    return [{ round, mine, score: scoreTeam({ ...mine, predictions }) }];
  });

  return (
    <>
      <section>
        <h2 className="font-bold">Your real teams</h2>
        {teams.length === 0 && (
          <p>No saved teams. Use "Save my picks" in the extension.</p>
        )}
        {teams.length > 0 && (
          <>
            <p className="text-gray-600">
              The two columns should agree. If not, the app weighs slots
              differently from the game.
            </p>
            <TableScroll>
              <table className="text-right">
                <thead>
                  <tr>
                    <th className="text-left">Round</th>
                    <th className="pl-4">App scoring</th>
                    <th className="pl-4">Game total</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map(({ round, mine, score }) => (
                    <tr key={round}>
                      <td className="text-left">{round}</td>
                      <td>{score.toFixed(1)}</td>
                      <td>{mine.gamePoints.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </>
        )}
      </section>
      <p className="max-w-2xl text-gray-600">
        Captain and supersub points include the ×2, ×3 or ×0.5. Methods use
        your saved margins and know who started. &quot;From your 18&quot; is the
        fair comparison with you: &quot;everyone&quot; ignores who you could
        own.
      </p>
      {(['captain', 'supersub'] as const).flatMap((role) => [
        table(role, true),
        table(role, false),
      ])}
    </>
  );
};

export const ShirtNumberSection = ({
  players,
  lineups,
}: {
  players: any[];
  lineups: Lineups;
}) => {
  const { rows, unmatched } = useMemo(
    () => getShirtNumberStats(players, lineups),
    [players, lineups],
  );
  return (
    <section>
      <h2 className="font-bold">Shirt number effect (starts only)</h2>
      {rows.length === 0 && <p>No lineups. Run npm run update:lineups.</p>}
      {rows.length > 0 && (
        <>
          <p className="max-w-2xl text-gray-600">
            Individual points per 80 minutes by registered position and shirt
            worn, with {MIN_STARTS}+ starts. &quot;Same players&quot; compares
            with what those players did under other numbers, so it isn&apos;t
            just better players wearing a number. {unmatched} starts could not be matched to
            a lineup.
          </p>
          <TableScroll>
            <table className="text-right">
              <thead>
                <tr>
                  <th className="text-left">Position</th>
                  <th className="pl-4">Shirt</th>
                  <th className="pl-4">Starts</th>
                  <th className="pl-4">Players</th>
                  <th className="pl-4">Points /80</th>
                  <th className="pl-4">Same players</th>
                  <th className="pl-4">Their starts</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((r) => r.starts >= MIN_STARTS)
                  .map((r) => (
                    <tr key={`${r.position}:${r.number}`}>
                      <td className="text-left">
                        {POSITION_LABELS[r.position] ?? r.position}
                      </td>
                      <td>{r.number}</td>
                      <td>{r.starts}</td>
                      <td>{r.players}</td>
                      <td>{r.per80.toFixed(1)}</td>
                      <td>
                        {r.versusOwn === null
                          ? '-'
                          : `${r.versusOwn > 0 ? '+' : ''}${r.versusOwn.toFixed(1)}`}
                      </td>
                      <td>{r.versusOwnStarts}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}
    </section>
  );
};
