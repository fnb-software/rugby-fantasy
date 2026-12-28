'use client';
import { memo, useMemo } from 'react';
import {
  mean,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import {
  comparePicks,
  getBestChosenPick,
  getChosenPick,
  getTopPick,
  type Pick,
  type PickResult,
} from './picks';
import type { LeaderTeamList, MyTeams } from '../../myTeam';
import Explanation from './Explanation';
import { CAPTAIN_VARIANTS, predictVariant } from './experiments';
import { getVenueModel } from '../../team-builder/venueModifier';
import { getPlayedLineupModel } from '../../team-builder/lineupStrength';
import { getPlayedBackModel } from './unitStrength';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';

// an experiment column is `exp:` and the experiment's key
type Column = {
  key: keyof PickResult | `exp:${string}`;
  label: string;
};

const CAPTAIN_COLUMNS: Column[] = [
  { key: 'current', label: 'Plain' },
  { key: 'all', label: 'Builder' },
  ...CAPTAIN_VARIANTS.map(({ key, label }) => ({
    key: `exp:${key}` as const,
    label,
  })),
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];
type RoleSection = {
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
    title: 'Captain, chosen from your 18',
    fromSquad: true,
    columns: CAPTAIN_COLUMNS,
    why: "The captain's points count twice. It is one of the two picks that decide a round, and the one that can be close to safe.",
    read: [
      'Each cell is who that method would have picked from your own squad that round, and the points it brought, doubled.',
      '"You" is your real pick, "Best" the best there was in your squad, so the comparison with you is like for like.',
      '"Plain" is the formula without adjustments. "Builder" is what the team builder does by default: home and the average pulled toward the price.',
      'The columns between "Builder" and "You" are the "Team builder" side of the parameter tables below, all of them whatever is ticked except thin records, each "Builder" with one change: "No home or margin" and "No price pull" leave a setting out, "Try cap" counts at most one try a match, "Wet" counts the rain, "Price pull, weight 8" counts the price for more, the "Fade" ones weigh older games less and the "Form" ones mix in the last three.',
      'These ideas were tried on the rounds shown: judge them on later ones.',
      'The safest source of captains is a starter from a side expected to win big.',
    ],
  },
  {
    title: 'Captain, chosen from everyone',
    fromSquad: false,
    withLeague: true,
    columns: CAPTAIN_COLUMNS,
    why: 'Shows what each method would pick without being limited to your squad, next to what the leaders picked.',
    read: [
      'Each cell is who that method would have picked from every starter that round, and the points it brought, doubled.',
      'So compare the methods with each other. "You" and the leaders chose from their own squads: not like for like.',
      'The method columns are those of the table above.',
    ],
  },
];

const PicksSectionsView = ({
  players,
  rounds,
  fixtures,
  margins: byRound,
  myTeams,
  eachLeader,
  leagueTeams,
  adjusted,
  wetClubs,
  refereeClubs,
  recentMinutes,
}: {
  players: any[];
  rounds: number[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, for the rounds that have odds
  margins: Record<string, Margins>;
  myTeams: MyTeams;
  eachLeader: LeaderTeamList[];
  leagueTeams: MyTeams[];
  // by round, for the "Wet" experiment
  wetClubs: Record<number, string[]>;
  refereeClubs: Record<number, string[]>;
  // by round and player id, for the "Rest" experiment
  recentMinutes: Record<number, Record<number, number>>;
  // predictions with modifiers, by round, with the same margins
  adjusted: Record<number, Record<'all', Prediction[] | null>>;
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
            all: adjusted[round]?.all ?? current,
            experiments: predictExperiments({
              players,
              fixtures,
              round,
              margins,
              wetClubs: wetClubs[round],
              refereeClubs: refereeClubs[round],
              recentMinutes: recentMinutes[round],
            }),
          },
        ];
      }),
    [players, rounds, fixtures, byRound, myTeams, adjusted, wetClubs, refereeClubs, recentMinutes],
  );

  const table = ({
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
    const results = perRound.flatMap(({ round, mine, experiments, ...predictions }) => {
      if (fromSquad && !mine) return [];
      const squad = fromSquad ? mine!.teamIds : undefined;
      const result: Record<string, Pick | null> = comparePicks({
        role: 'captain',
        ...predictions,
        yourId: mine?.captainId,
        squad,
      });
      for (const [key, predicted] of Object.entries(experiments)) {
        result[`exp:${key}`] = getTopPick(predicted, 'captain', squad);
      }
      for (const { rank, teams } of leaders) {
        result[`leader${rank}`] = getChosenPick(
          predictions.current,
          teams[String(round)]?.captainId,
          'captain',
        );
      }
      if (league.length) {
        result.league = getBestChosenPick(
          predictions.current,
          league.flatMap((teams) => teams[String(round)]?.captainId ?? []),
          'captain',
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
      {ROLES.map(table)}
    </>
  );
};

// --- helpers ---

// Each experiment's predictions of a round, by its key
const predictExperiments = ({
  players,
  fixtures,
  round,
  margins,
  wetClubs,
  refereeClubs,
  recentMinutes,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  round: number;
  margins: Margins;
  wetClubs?: string[];
  refereeClubs?: string[];
  recentMinutes?: Record<number, number>;
}): Record<string, Prediction[]> => {
  const venueModel = getVenueModel(players, fixtures, round);
  const lineupModel = getPlayedLineupModel(players, fixtures, round);
  const backModel = getPlayedBackModel(players, fixtures, round);
  return Object.fromEntries(
    CAPTAIN_VARIANTS.map((variant) => [
      variant.key,
      predictVariant({
        players,
        matches: fixtures[round] ?? [],
        round,
        margins,
        venueModel,
        lineupModel,
        backModel,
        variant,
        wetClubs,
        refereeClubs,
        recentMinutes,
      }),
    ]),
  );
};

// props are stable between renders, so typing elsewhere doesn't redo this
export const PicksSections = memo(PicksSectionsView);
