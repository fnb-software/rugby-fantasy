'use client';
import { memo, useMemo } from 'react';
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
  getSupersubRank,
  getTopPick,
  type Pick,
  type PickResult,
  type PickRole,
} from './picks';
import type { LeaderTeamList, MyTeam, MyTeams } from '../../myTeam';
import Explanation from './Explanation';
import { EXPERIMENTS, predictVariant } from './experiments';
import { getVenueModel } from '../../team-builder/venueModifier';
import { withBenchCarries } from './benchCarries';
import { withBenchSplit } from './benchSplitColumn';
import { WITH_HOOKER, withBenchNumbers } from './benchNumbers';
import type { Lineups } from './shirtNumbers';
import { getPlayedLineupModel } from '../../team-builder/lineupStrength';
import { getPlayedBackModel } from './unitStrength';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';

// an experiment column is `exp:` and the experiment's key
type Column = {
  key: keyof PickResult | 'carries' | 'split' | 'numbers' | 'numbersHooker' | `exp:${string}`;
  label: string;
};

// the id a real team chose for a role
const getTeamPick = (team: MyTeam | undefined, role: PickRole) =>
  role === 'captain' ? team?.captainId : team?.teamIds[15];

const CAPTAIN_COLUMNS: Column[] = [
  { key: 'current', label: 'Plain' },
  { key: 'all', label: 'Builder' },
  ...EXPERIMENTS.map(({ key, label }) => ({
    key: `exp:${key}` as const,
    label,
  })),
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];
const SUPERSUB_COLUMNS: Column[] = [
  { key: 'all', label: 'Builder' },
  { key: 'noBenchPrice', label: 'Without price' },
  { key: 'oneTry', label: 'Bench: 1 try' },
  { key: 'carries', label: 'Bench: carries' },
  { key: 'split', label: 'Bench split' },
  { key: 'numbers', label: 'Bench #18-#20' },
  { key: 'numbersHooker', label: 'Bench #16, #18-#20' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'you', label: 'You' },
  { key: 'best', label: 'Best' },
];
// a supersub this high in the round's bench scorers is highlighted
const TOP_RANK = 10;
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
      '"Plain" is the formula without adjustments. "Builder" is what the team builder does by default: home, thin records, at most one try a match and the average pulled toward the price.',
      'The columns after "Builder" are those of the experiments\' solver table below, each "Builder" with one change: "No try cap" and "No price pull" leave a setting out, "Wet" counts the rain, "Price pull, weight 8" counts the price for more, the "Fade" ones weigh older games less and the "Form" ones mix in the last three.',
      'These ideas were tried on the rounds shown: judge them on later ones.',
      'The safest source of captains is a starter from a side expected to win big.',
    ],
  },
  {
    role: 'captain',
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
      'Under each pick\'s points is where he finished among that round\'s bench players who came on, by points: #1 is the best supersub of the round, and #10 or better (highlighted in green) is a good result. Real picks that did not come off the bench have no place.',
      '"Builder" is what the team builder does for bench players: half a try a match at most, the thin-record mix, their starts scaled by position and the average pulled toward the bench price, with no home adjustment. The supersub shortlist orders by it, as "Current".',
      '"Without price" is "Builder" without the pull toward the bench price: compare the two, from round 12.',
      '"Bench: 1 try" counts up to one try a match for the bench, as the starters do and the builder did before.',
      '"Bench: carries" is "Builder" plus a point for each standard deviation of carries per 80 minutes above the round\'s other bench players (and minus below). It was found among 25 stats on matches up to round 11, so judge it from round 12.',
      '"Bench split" is "Builder" with half a point added to a forward on a bench of five forwards or fewer, and taken off on a bench of six or more. It comes from rounds 4–11, so judge it from round 12. It rarely changes the pick: "Bench accuracy" below settles sooner.',
      '"Bench #18-#20" is "Builder" limited to bench players wearing shirts 18 to 20 (the second wave of forwards), a bench whose numbers the saved lineups do not give left as it is. The builder\'s first pick finished in the round\'s top 10 more often with it in both seasons (2 to 4 of 10 rounds in 2026/27, 9 to 11 of 17 in 2025/26), but the numbers were picked after seeing them: judge it from round 12.',
      '"Bench #16, #18-#20" is the same with the hooker\'s shirt kept too: hookers often score a diamond, and without #16 the builder\'s top 8 held fewer of the round\'s top scorers, but its first pick finished lower with #16 in 2025/26. Compare the two from round 12.',
      '"Checklist" picks among the players passing the most checks (then back row, then the score of the formula without adjustments), as the shortlist\'s "Checklist" order does. The checklist was drawn up from rounds 2–10, so those rounds flatter it: judge it from round 11.',
      'Bench scores are far less predictable than starters\', so expect big swings between rounds. A big favourite still gives the best odds.',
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
  lineups,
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
  // for the bench split
  lineups: Lineups;
  // predictions with modifiers, by round, with the same margins
  adjusted: Record<
    number,
    Record<
      | 'all'
      | 'oneTry'
      | 'noBenchPrice',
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
            all: adjusted[round]?.all ?? current,
            oneTry: adjusted[round]?.oneTry ?? current,
            noBenchPrice: adjusted[round]?.noBenchPrice ?? current,
            checks: getBenchChecks({ players, matches, round, margins }),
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

  // rounds where the app's weights do not reproduce the game's total
  const mismatched = useMemo(
    () =>
      rounds.flatMap((round) => {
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
      }),
    [players, rounds, fixtures, myTeams],
  );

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
    const results = perRound.flatMap(({ round, mine, experiments, ...predictions }) => {
      if (fromSquad && !mine) return [];
      const result: Record<string, Pick | null> = comparePicks({
        role,
        ...predictions,
        yourId: getTeamPick(mine, role),
        squad: fromSquad ? mine!.teamIds : undefined,
      });
      if (columns.some(({ key }) => key === 'carries')) {
        result.carries = getTopPick(
          withBenchCarries(predictions.all, players, round),
          role,
          fromSquad ? mine!.teamIds : undefined,
        );
      }
      if (columns.some(({ key }) => key === 'split')) {
        result.split = getTopPick(
          withBenchSplit(predictions.all, players, lineups, round),
          role,
          fromSquad ? mine!.teamIds : undefined,
        );
      }
      if (columns.some(({ key }) => key === 'numbers')) {
        result.numbers = getTopPick(
          withBenchNumbers(predictions.all, players, lineups, round),
          role,
          fromSquad ? mine!.teamIds : undefined,
        );
      }
      if (columns.some(({ key }) => key === 'numbersHooker')) {
        result.numbersHooker = getTopPick(
          withBenchNumbers(
            predictions.all,
            players,
            lineups,
            round,
            WITH_HOOKER,
          ),
          role,
          fromSquad ? mine!.teamIds : undefined,
        );
      }
      for (const [key, predicted] of Object.entries(experiments)) {
        result[`exp:${key}`] = getTopPick(
          predicted,
          role,
          fromSquad ? mine!.teamIds : undefined,
        );
      }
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
      // where each supersub finished among the round's bench players
      const ranks: Record<string, { rank: number; of: number } | null> =
        role === 'supersub'
          ? Object.fromEntries(
              Object.entries(result).map(([key, pick]) => [
                key,
                pick ? getSupersubRank(predictions.current, pick.id) : null,
              ]),
            )
          : {};
      return [{ round, result, ranks }];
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
                {results.map(({ round, result, ranks }) => (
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
                              </span>{' '}
                              {ranks[key] && (
                                <span
                                  className={`mx-auto block w-fit rounded px-1 text-xs ${
                                    ranks[key]!.rank <= TOP_RANK
                                      ? 'bg-emerald-100 font-medium text-emerald-800'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  #{ranks[key]!.rank}
                                </span>
                              )}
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
    EXPERIMENTS.map((variant) => [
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
