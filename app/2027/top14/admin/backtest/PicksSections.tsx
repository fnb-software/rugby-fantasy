'use client';
import { useMemo } from 'react';
import {
  mean,
  predictRound,
  scoreTeam,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import {
  comparePicks,
  getBestChosenPick,
  getBenchChecks,
  getChosenPick,
  getRateEstimates,
  type Pick,
  type PickResult,
  type PickRole,
} from './picks';
import type { LeaderTeamList, MyTeam, MyTeams } from '../../myTeam';
import Explanation from './Explanation';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';

type Column = { key: keyof PickResult; label: string };

// the id a real team chose for a role
const getTeamPick = (team: MyTeam | undefined, role: PickRole) =>
  role === 'captain' ? team?.captainId : team?.teamIds[15];

const CAPTAIN_COLUMNS: Column[] = [
  { key: 'current', label: 'Plain' },
  { key: 'venue', label: '+ home' },
  { key: 'thin', label: '+ thin' },
  { key: 'shirt', label: '+ shirt' },
  { key: 'all', label: 'Builder' },
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];
// the home and shirt adjustments only change starters
const SUPERSUB_COLUMNS: Column[] = [
  { key: 'current', label: 'Plain' },
  { key: 'all', label: 'Builder' },
  { key: 'minutes', label: 'Starts by minutes' },
  { key: 'noStarts', label: 'No bench starts' },
  { key: 'benchPrice', label: 'With price' },
  { key: 'rate', label: 'By rate' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];
// app and game totals further apart than this mean the weights differ
const SCORE_TOLERANCE = 0.5;

type RoleSection = {
  role: PickRole;
  title: string;
  // limit every method to the 18 you picked that round
  fromSquad: boolean;
  // adds the best pick among the league's top players
  withLeague?: boolean;
  columns: Column[];
  why: string;
  read: string[];
};

const ROLES: RoleSection[] = [
  {
    role: 'captain',
    title: 'Captain, chosen from your 18',
    fromSquad: true,
    columns: CAPTAIN_COLUMNS,
    why: "The captain's points count twice. It is one of the two picks that decide a round, and the one that can be close to safe.",
    read: [
      'Each cell is who that method would have picked from your own squad that round, and the points it brought, doubled.',
      '"You" is your real pick, "Best" the best there was in your squad, so the comparison with you is like for like.',
      '"Plain" is the formula without adjustments; "+ home", "+ thin" and "+ shirt" add one adjustment each; "Builder" is what the team builder does by default: home, thin records, at most one try a match and the average pulled toward the price.',
      'The safest source of captains is a starter from a side expected to win big.',
    ],
  },
  {
    role: 'captain',
    title: 'Captain, chosen from everyone',
    fromSquad: false,
    columns: CAPTAIN_COLUMNS,
    why: 'Shows what each method would pick without being limited to your squad, next to what the leaders picked.',
    read: [
      'Each cell is who that method would have picked from every starter that round, and the points it brought, doubled.',
      'So compare the methods with each other. "You" and the leaders chose from their own squads: not like for like.',
      'The method columns are those of the table above.',
    ],
  },
  {
    role: 'supersub',
    title: 'Supersub, chosen from everyone',
    fromSquad: false,
    withLeague: true,
    columns: SUPERSUB_COLUMNS,
    why: "A supersub's points count three times if they come off the bench, and half if they start. It is the other deciding pick.",
    read: [
      'Each cell is who that method would have picked from every bench player that round, and the points it brought, multiplier included.',
      'It chooses from everyone because your squad usually holds only one player who comes off the bench, leaving nothing to compare.',
      'So compare the methods with each other. "You" is your real pick, from a much smaller choice: not like for like.',
      '"Plain" is the formula without adjustments. "Builder" adds what the team builder does for bench players: one try a match at most, the thin-record mix and their starts scaled by position. The supersub shortlist orders by it, as "Current". "By rate" is points per minute over the expected minutes, also shown in the shortlist.',
      '"Starts by minutes" is "Builder" with the starts scaled by minutes instead, and "No bench starts" without them: compare those three, from round 12.',
      '"With price" mixes a player\'s bench average with what his price implies for a bench player of his position, counted as 5 matches, without starts: compare it with "No bench starts".',
      '"Checklist" picks among the players passing the most checks (then back row, then "Plain"), as the shortlist\'s "Checklist" order does. The checklist was drawn up from rounds 2–10, so those rounds flatter it: judge it from round 11.',
      'Bench scores are far less predictable than starters\', so expect big swings between rounds. A big favourite still gives the best odds.',
    ],
  },
];

export const PicksSections = ({
  players,
  rounds,
  fixtures,
  margins: byRound,
  myTeams,
  eachLeader,
  leagueTeams,
  adjusted,
}: {
  players: any[];
  rounds: number[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, for the rounds that have odds
  margins: Record<string, Margins>;
  myTeams: MyTeams;
  eachLeader: LeaderTeamList[];
  leagueTeams: MyTeams[];
  // predictions with modifiers, by round, with the same margins
  adjusted: Record<
    number,
    Record<
      | 'shirt'
      | 'venue'
      | 'thin'
      | 'all'
      | 'minutes'
      | 'noStarts'
      | 'benchPrice',
      Prediction[] | null
    >
  >;
}) => {
  const names = useMemo(
    () => new Map<number, string>(players.map((p) => [p.id, p.nom])),
    [players],
  );
  const perRound = useMemo(
    () =>
      rounds.flatMap((round) => {
        const margins = byRound[String(round)];
        const mine = myTeams[String(round)];
        if (!margins) return [];
        const matches = fixtures[round] ?? [];
        const current = predictRound({ players, matches, round, margins });
        return [
          {
            round,
            mine,
            current,
            shirt: adjusted[round]?.shirt ?? current,
            venue: adjusted[round]?.venue ?? current,
            thin: adjusted[round]?.thin ?? current,
            all: adjusted[round]?.all ?? current,
            minutes: adjusted[round]?.minutes ?? current,
            noStarts: adjusted[round]?.noStarts ?? current,
            benchPrice: adjusted[round]?.benchPrice ?? current,
            rate: getRateEstimates({ players, matches, round, margins }),
            checks: getBenchChecks({ players, matches, round, margins }),
          },
        ];
      }),
    [players, rounds, fixtures, byRound, myTeams, adjusted],
  );

  // rounds where the app's weights do not reproduce the game's total
  const mismatched = rounds.flatMap((round) => {
    const mine = myTeams[String(round)];
    if (!mine) return [];
    const predictions = predictRound({
      players,
      matches: fixtures[round] ?? [],
      round,
      margins: {},
    });
    const score = scoreTeam({ ...mine, predictions });
    return Math.abs(score - mine.gamePoints) > SCORE_TOLERANCE
      ? [`round ${round}: ${score.toFixed(1)} here, ${mine.gamePoints.toFixed(1)} in the game`]
      : [];
  });

  const table = ({
    role,
    title,
    fromSquad,
    withLeague,
    columns,
    why,
    read,
  }: RoleSection) => {
    // the leaders picked from their own squads: only where everyone is eligible
    const leaders = fromSquad ? [] : eachLeader;
    const league = withLeague ? leagueTeams : [];
    const shown: { key: string; label: string }[] = [
      ...columns.filter(({ key }) => key !== 'best'),
      ...leaders.map(({ rank }) => ({
        key: `leader${rank}`,
        label: `Leader #${rank}`,
      })),
      ...(league.length ? [{ key: 'league', label: 'League best' }] : []),
      ...columns.filter(({ key }) => key === 'best'),
    ];
    const results = perRound.flatMap(({ round, mine, ...predictions }) => {
      if (fromSquad && !mine) return [];
      const result: Record<string, Pick | null> = comparePicks({
        role,
        ...predictions,
        yourId: getTeamPick(mine, role),
        squad: fromSquad ? mine!.teamIds : undefined,
      });
      for (const { rank, teams } of leaders) {
        result[`leader${rank}`] = getChosenPick(
          predictions.current,
          getTeamPick(teams[String(round)], role),
          role,
        );
      }
      if (league.length) {
        result.league = getBestChosenPick(
          predictions.current,
          league.flatMap((teams) => getTeamPick(teams[String(round)], role) ?? []),
          role,
        );
      }
      return [{ round, result }];
    });
    // the builder stands out; the real people and the best are set apart
    const columnClass = (key: string) =>
      key === 'all'
        ? REFERENCE_COLUMN
        : key === 'you' || key === 'best'
        ? COLUMN_GROUP
        : undefined;
    // average only rounds where every column has a pick, to compare like with like
    const complete = results.filter(({ result }) =>
      shown.every(({ key }) => result[key]),
    );
    return (
      <section key={title} className="flex flex-col gap-2">
        <h2 className="font-bold">{title}</h2>
        <Explanation
          why={why}
          read={[
            ...read,
            ...(leaders.length
              ? [
                  '"Leader #1" to "#3" are the real picks of the top of the general ranking at your last "Save my picks", you left out. They lead partly because such picks came off.',
                ]
              : []),
            ...(league.length
              ? [
                  '"League best" is, each round, the pick that paid most among the saved top players of your friends\' league, you left out. It is chosen after the fact among several people, so it flatters: no one of them need have done that well.',
                ]
              : []),
            'Methods know who started and use the bookmakers\' margins. Compare the averages in the bottom line.',
            'A method is only ahead if it wins over many rounds: one big score can carry an average.',
          ]}
        />
        {results.length === 0 && (
          <p>
            {fromSquad
              ? 'No saved teams. Use "Save my picks" in the extension.'
              : 'No round with bookmaker odds.'}
          </p>
        )}
        {results.length > 0 && (
          <TableScroll>
            <table className="text-right">
              <thead>
                <tr>
                  <th className="text-left">Round</th>
                  {shown.map(({ key, label }) => (
                    <th key={key} className={columnClass(key)}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map(({ round, result }) => (
                  <tr key={round}>
                    <td className="text-left">{round}</td>
                    {shown.map(({ key }) => {
                      const pick = result[key];
                      return (
                        <td key={key} className={columnClass(key)}>
                          {pick ? (
                            <>
                              <span className="block text-xs text-slate-500">
                                {names.get(pick.id) ?? pick.id}
                              </span>{' '}
                              <span className="block font-medium">
                                {pick.points.toFixed(0)}
                              </span>
                            </>
                          ) : (
                            '-'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="text-left">
                    Average ({complete.length} rounds)
                  </td>
                  {shown.map(({ key }) => (
                    <td key={key} className={columnClass(key)}>
                      {mean(
                        complete.map(({ result }) => result[key]!.points),
                      )?.toFixed(1) ?? '-'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    );
  };

  return (
    <>
      {mismatched.length > 0 && (
        <p role="alert" className="max-w-2xl text-red-700">
          The app does not score your real team as the game does (
          {mismatched.join('; ')}). Refresh the players and save your picks
          again; if it remains, the slot weights are wrong.
        </p>
      )}
      {ROLES.map(table)}
    </>
  );
};
