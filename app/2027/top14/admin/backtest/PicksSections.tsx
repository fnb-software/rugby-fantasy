'use client';
import { memo, useMemo } from 'react';
import {
  mean,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { getPastHost, type Source } from './marginSources';
import { CAPPED } from './captainCap';
import CaptainCapSection from './CaptainCapSection';
import {
  comparePicks,
  getAverageLines,
  getBestChosenPick,
  getChosenPick,
  getTopPick,
  type Pick,
  type PickResult,
} from './picks';
import type { LeaderTeamList, MyTeams } from '../../myTeam';
import Explanation from './Explanation';
import {
  CAPTAIN_VARIANTS,
  predictPlain,
  predictVariant,
} from './experiments';
import {
  CAPTAIN_PAST_UNAVAILABLE,
  predictCaptainPastRound,
} from './captainLastSeason';
import { LAST_SEASON, type SeasonInputs } from './lastSeason';
import { usePastRounds } from './useLastSeason';
import { getVenueModel } from '../../team-builder/venueModifier';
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
// no real picks of last season are saved
const PAST_COLUMNS = CAPTAIN_COLUMNS.filter(
  ({ key }) =>
    key !== 'you' &&
    !CAPTAIN_PAST_UNAVAILABLE.some((column) => key === `exp:${column.key}`),
);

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
      '"Plain" is the formula with the price pull alone. "Builder" is what the team builder does by default: home and margin, the price pull, slump, thin records, wet and referee.',
      'The columns between "Builder" and "You" are the "Team builder" side of the parameter tables above, in Starters, all of them whatever is ticked except thin records, each "Builder" with one change: the "No" ones leave a setting out, "Try cap" counts at most one try a match, "Price pull, weight 8" counts the price for more, the "Fade" ones weigh older games less and the "Form" ones mix in the last three.',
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
  sources,
  myTeams,
  eachLeader,
  leagueTeams,
  wetClubs,
  refereeClubs,
  recentMinutes,
  fromRound,
  past,
  pastProgress,
  pastMessage,
  onShowPast,
}: {
  players: any[];
  rounds: number[];
  fixtures: Record<number, Match[]>;
  // the ticked margin sources, each with its predictions with modifiers
  sources: (Source & {
    adjusted: Record<number, Record<'all', Prediction[] | null>>;
  })[];
  myTeams: MyTeams;
  eachLeader: LeaderTeamList[];
  leagueTeams: MyTeams[];
  // by round, for the "Wet" experiment
  wetClubs: Record<number, string[]>;
  refereeClubs: Record<number, string[]>;
  // by round and player id, for the "Rest" experiment
  recentMinutes: Record<number, Record<number, number>>;
  // shared with the starters' and supersub's sections
  fromRound: number;
  // last season, once shown: one read for every section
  past?: SeasonInputs;
  // what is being read, empty when idle, and why it could not be
  pastProgress: string;
  pastMessage: string;
  onShowPast: () => void;
}) => {
  const names = useMemo(
    () => new Map<number, string>(players.map((p) => [p.id, p.nom])),
    [players],
  );
  const perSource = useMemo(
    () =>
      sources.map((source) => ({
        source,
        perRound: rounds.flatMap((round) => {
          const margins = source.clubMargins[String(round)];
          const mine = myTeams[String(round)];
          if (!margins) return [];
          const matches = fixtures[round] ?? [];
          const current = predictPlain({ players, matches, round, margins });
          return [
            {
              round,
              mine,
              current,
              all: source.adjusted[round]?.all ?? current,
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
      })),
    [players, rounds, fixtures, sources, myTeams, wetClubs, refereeClubs, recentMinutes],
  );

  // the captains of the cap's comparison, from the predictions above
  const capRounds = useMemo(
    () =>
      perSource.map(({ source, perRound }) => ({
        source,
        rounds: perRound.map(({ round, current, all, experiments }) => ({
          round,
          plain: current,
          builder: all,
          capped: experiments[CAPPED.key]!,
        })),
      })),
    [perSource],
  );

  // last season: every round of it, whatever "From round" says
  const pastRounds = usePastRounds(past, predictCaptainPastRound);
  const pastWays = useMemo(
    () => pastRounds?.map(({ ways }) => ways),
    [pastRounds],
  );
  // last season is shown once in the cap's comparison, as in the parameter tables
  const pastHost = getPastHost(sources);
  const pastNames = useMemo(
    () =>
      new Map<number, string>(past?.players.map((p) => [p.id, p.nom ?? ''])),
    [past],
  );

  const table = (
    { title, fromSquad, withLeague, columns, why, read }: RoleSection,
    { source, perRound }: (typeof perSource)[number],
  ) => {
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
    return (
      <section key={`${source.key}:${title}`} className="flex flex-col gap-2">
        <h2 className="font-bold">
          {title}
          {source.suffix}
        </h2>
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
            `Methods know who started and use ${source.margins}. Compare the averages at the bottom.`,
            'Every round is listed. "Average" is over every round where each column has a pick; "Average from round" is over those from "From round".',
            'A method is only ahead if it wins over many rounds: one big score can carry an average.',
          ]}
        />
        {results.length === 0 && (
          <p>
            {fromSquad
              ? 'No saved teams. Use "Save my picks" in the extension.'
              : source.none}
          </p>
        )}
        {results.length > 0 && (
          <PicksTable
            shown={shown}
            results={results}
            names={names}
            fromRound={fromRound}
          />
        )}
      </section>
    );
  };

  return (
    <>
      {perSource.flatMap((season) => ROLES.map((role) => table(role, season)))}
      <section className="flex flex-col gap-2 items-start">
        <h2 className="font-bold">
          Captain, chosen from everyone, {LAST_SEASON} (line-up price margins)
        </h2>
        <p className="max-w-2xl text-gray-600">
          The same methods on last season, from every starter: there are no
          saved teams of then, so no choice from your own squad. It is replayed
          on line-up price margins only, whatever is ticked, and never pooled
          with this season, and &quot;From round&quot; does not change it.{' '}
          {CAPTAIN_PAST_UNAVAILABLE.map(
            ({ label, reason }) => `"${label}" is not available: ${reason}.`,
          ).join(' ')}
        </p>
        {!past && (
          <button
            onClick={onShowPast}
            disabled={!!pastProgress}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
          >
            Show {LAST_SEASON}
          </button>
        )}
        {pastProgress && !past && (
          <p className="text-gray-600">{pastProgress}</p>
        )}
        {past && !pastRounds && (
          <p className="text-gray-600">
            Working out {LAST_SEASON}&apos;s captain picks…
          </p>
        )}
        {pastMessage && !past && (
          <p role="status" className="text-amber-800">
            {pastMessage}
          </p>
        )}
        {pastRounds && (
          <PicksTable
            shown={PAST_COLUMNS}
            results={pastRounds}
            names={pastNames}
          />
        )}
      </section>
      {capRounds.map(({ source, rounds }) => (
        <CaptainCapSection
          key={source.key}
          rounds={rounds}
          past={source.key === pastHost ? pastWays : null}
          suffix={source.suffix}
          margins={source.margins}
        />
      ))}
    </>
  );
};

// Each round's picks by column, and their averages
const PicksTable = ({
  shown,
  results,
  names,
  fromRound,
}: {
  shown: { key: string; label: string }[];
  results: { round: number; result: Record<string, Pick | null> }[];
  names: Map<number, string>;
  // adds the average from that round
  fromRound?: number;
}) => {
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
          {getAverageLines(complete, fromRound).map(({ title, over }) => (
            <tr key={title} className="font-bold">
              <td className="text-left">
                {title} ({over.length} rounds)
              </td>
              {shown.map(({ key }) => (
                <td key={key} className={columnClass(key)}>
                  {mean(
                    over.map(({ result }) => result[key]!.points),
                  )?.toFixed(1) ?? '-'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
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
