'use client';
import { Fragment, memo, useEffect, useMemo, useState } from 'react';
import { mean, type Margins, type Match, type Prediction } from './backtest';
import {
  getAccuracy,
  getCorrelationGap,
  getTopActual,
  reverseGap,
  type Gap,
  type Group,
} from './accuracy';
import {
  BENCH_COLUMNS,
  BENCH_GROUPS,
  BENCH_PLAIN,
  BENCH_REFERENCE,
  BENCH_SECTIONS,
  getBenchPairs,
  predictBench,
  type BenchRow,
} from './benchExperiments';
import { getRemovalGain, getScoreGain, type Side } from './experiments';
import {
  getBenchUnavailable,
  predictBenchPastRound,
} from './benchLastSeason';
import { LAST_SEASON, type SeasonInputs } from './lastSeason';
import { WET_POINTS } from '../../matchHints';
import { REFEREE_POINTS } from '../../referees';
import {
  comparePicks,
  getBestChosenPick,
  getChosenPick,
  getSupersubRank,
  getTopPick,
  type Pick,
} from './picks';
import type { LeaderTeamList, MyTeams } from '../../myTeam';
import type { Lineups } from './shirtNumbers';
import {
  formatDifference,
  getRemovalPointsTone,
  getRemovalRoundsTone,
  getToneClass,
} from './tone';
import { GapCell } from './AccuracyCells';
import Explanation from './Explanation';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';

// a supersub this high in the round's bench scorers is highlighted
const TOP_RANK = 10;
// how many of each column's first choices the "as supersub" row averages
const TOP_PICKS = 5;
// a supersub who comes off the bench counts three times
const SUPERSUB_WEIGHT = 3;

type SectionKey = (typeof BENCH_SECTIONS)[number]['key'];

const TEXTS: Record<
  SectionKey,
  { builderHeading: string; why: string; read: string[] }
> = {
  builder: {
    builderHeading: 'Team builder without it',
    why: 'A supersub\'s points count three times if they come off the bench, and half if they start: it is one of the two deciding picks. These are the parameters the team builder has on by default for bench players, each on its own.',
    read: [
      '"Team builder" is what the team builder does by default for bench players: the four parameters below. "Plain" has none of them: a player\'s average individual points off the bench, plus the team points of the predicted margin for the minutes they usually play. There is no home adjustment in either: it changes starters only, so it has no row here.',
      '"Price pull" pulls a bench player\'s average toward what their price implies for a bench player of their position, counted as 5 matches.',
      '"Try cap (half a try)" counts at most half a try a match in the average.',
      '"Blending for thin records" mixes the average and expected minutes of a player with 0 or 1 earlier appearance with the position\'s typical ones. With the price pull on, the average is mixed this way only where there is no price.',
      '"Bench starts" takes a bench player\'s starts into the average too, each scaled by the position\'s typical bench score over its typical start score.',
      '"Error · correlation" is the column\'s own, over the players who came off the bench (who did stands in for the teamsheet), in the rounds from "From round" with bookmaker odds: the average gap in points between prediction and result (lower is better), and how well it orders players (higher is better). "Top 15 bench players" are each column\'s own best of each round.',
      '"It adds" is with it minus without it: above zero, it helps. The "Team builder without it" side reads the other way, without minus with: below zero, it helps. Correlations come with a 95% range from resampling whole rounds: green or red when the whole range is on one side of zero, anything else could be luck. With fewer than three measured rounds, or a gap shown as 0.00, neither colour. The first row\'s "Team builder" side is what all four add together, against "Plain".',
      '"Points a round" and "Rounds better" are about the supersub each column picks, multiplier included, over the same rounds. One pick a round is mostly luck, so they swing far more than the correlations. On the "without" side they are coloured as in the starters\' table: by sign and by count, with no test for luck.',
    ],
  },
  promising: {
    builderHeading: 'Team builder + it',
    why: 'Bench ideas not adopted whose "It adds: correlation" was green on at least one side and group of bench players, on rounds 4 to 13 of 2026/27. They were sorted once: the list does not follow later figures. With this many ideas and figures, a green can be luck.',
    read: [
      '"Starts by minutes" replaces bench starts: a start is scaled by the player\'s bench minutes over their start minutes. Its green is on "Plain + it", where most of what it adds is counting starts at all.',
      '"Bench split" adds half a point to a forward on a bench of five forwards or fewer, and takes it off on a bench of six or more, from the saved lineups. Its green was only just above zero, on the top 15 of "Team builder + it". It comes from rounds 4 to 11, so judge it from round 12; 2025/26, under other substitution rules, did not show it.',
      '"Carries" adds a point for each standard deviation of carries per 80 minutes above the round\'s other bench players (and takes it off below). It was found among 25 stats on matches up to round 11, so judge it from round 12.',
      `"Referee" adds ${REFEREE_POINTS} points to the bench score of everyone in a match refereed by Benoit Rousselet. It needs the referees saved from the admin page, and only rounds he refereed can differ. Its green is on "Plain + it", only just above zero, and he was picked on matches up to round 11, so judge it from round 12.`,
    ],
  },
  other: {
    builderHeading: 'Team builder + it',
    why: 'Every other bench idea tried: none had a green "It adds: correlation" on rounds 4 to 13 of 2026/27.',
    read: [
      '"Try cap of one" counts up to one try a match in the average instead of half, as the builder did before.',
      '"Shirts #18-#20" picks only among bench players wearing shirts 18 to 20 (the second wave of forwards), a bench whose numbers the saved lineups do not give left as it is. "#16, #18-#20" keeps the hooker\'s shirt too. They change who may be picked, not any score, so they have no error or correlation. With #18 to #20 the builder\'s first pick finished in the round\'s top 10 more often in both seasons (2 to 4 of 10 rounds in 2026/27, 9 to 11 of 17 in 2025/26), but the numbers were picked after seeing them: judge them from round 12.',
      'The hooker\'s shirt has its own column because hookers often score a diamond, and without #16 the builder\'s top 8 held fewer of the round\'s top scorers, but its first pick finished lower with #16 in 2025/26. Compare the two from round 12.',
      'The starters\' ideas of the same names, here on the bench score only. "Margins half way to line-up price", "Margins capped at ±5" and "Win bonus by chance of winning" change its team points. "Fade" and "Form" weigh a bench player\'s latest appearances more, the starts that bench starts count included.',
      `"Wet" takes ${-WET_POINTS} points off the bench score of everyone in a wet match, where the round's weather is saved. "First card forgiven" is the team builder's "Forgive the first card (bench)". Both were chosen on matches up to round 11: judge them from round 12, and the margin cap from round 13.`,
      '"Checklist" picks the player passing the most checks of the supersub shortlist, then a back row, then the higher score: "Plain\'s" in "Plain + checklist", the team builder\'s in "Team builder + checklist", as the shortlist\'s "Checklist" order does. It is an order without points: its correlation, and the one it is compared with, are of the ranks within each round. The checklist was drawn up from rounds 2 to 10, which flatter it: judge it from round 11.',
    ],
  },
};

const BENCH_ROWS = BENCH_SECTIONS.flatMap(({ rows }) => rows);

// the columns of the ordering table: the references, the "without" columns, each
// idea beside the team builder, and the checklist as it stood alone
const ORDERED = [
  BENCH_PLAIN.key,
  BENCH_REFERENCE.key,
  ...BENCH_ROWS.filter((row) => !row.picksOnly).map(
    (row) => row.builder.variant.key,
  ),
  ...BENCH_ROWS.filter((row) => row.ordinal).map(
    (row) => row.alone.variant.key,
  ),
];

const LABELS = new Map(BENCH_COLUMNS.map(({ key, label }) => [key, label]));

type RoundBench = {
  round: number;
  predictions: Record<string, Prediction[]>;
  // the supersub each column would have picked
  picks: Record<string, Pick | null>;
};
type Measure = { text: string; gap?: Gap | null };

// The bench: one row per parameter or idea, seen from Plain and from the team
// builder, then the supersub each column would have picked, round by round
const BenchSections = ({
  players,
  rounds,
  fixtures,
  margins,
  lineups,
  myTeams,
  eachLeader,
  leagueTeams,
  wetClubs,
  refereeClubs,
  past,
  pastProgress,
  pastMessage,
  onShowPast,
}: {
  players: Parameters<typeof predictBench>[0]['players'];
  rounds: number[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, for the rounds that have odds
  margins: Record<string, Margins>;
  lineups: Lineups;
  myTeams: MyTeams;
  eachLeader: LeaderTeamList[];
  leagueTeams: MyTeams[];
  // by round; rounds without saved weather have none
  wetClubs: Record<number, string[]>;
  // clubs under a high-scoring referee, where referees are saved
  refereeClubs: Record<number, string[]>;
  // last season, once shown: read by the same button as the starters'
  past?: SeasonInputs;
  // what is being read, empty when idle, and why it could not be
  pastProgress: string;
  pastMessage: string;
  onShowPast: () => void;
}) => {
  const [fromRound, setFromRound] = useState(4);
  const [groupKey, setGroupKey] = useState(BENCH_GROUPS[0]!.key);
  const group = BENCH_GROUPS.find(({ key }) => key === groupKey)!;
  const names = useMemo(
    () => new Map<number, string>(players.map((p) => [p.id, p.nom])),
    [players],
  );
  const perRound = useMemo(
    () =>
      rounds.flatMap((round): RoundBench[] => {
        const roundMargins = margins[String(round)];
        if (!roundMargins) return [];
        const predictions = predictBench({
          players,
          fixtures,
          round,
          margins: roundMargins,
          lineups,
          wetClubs: wetClubs[round],
          refereeClubs: refereeClubs[round],
        });
        const picks = Object.fromEntries(
          BENCH_COLUMNS.map(({ key }) => [
            key,
            getTopPick(predictions[key]!, 'supersub'),
          ]),
        );
        return [{ round, predictions, picks }];
      }),
    [players, rounds, fixtures, margins, lineups, wetClubs, refereeClubs],
  );
  const tested = useMemo(
    () => perRound.filter(({ round }) => round >= fromRound),
    [perRound, fromRound],
  );
  // resampling takes a moment: not on every render
  const measures = useMemo(() => getMeasures(tested, group), [tested, group]);
  const scores = useMemo(() => toScores(tested), [tested]);

  // last season: every round of it, whatever "From round" says
  const pastRounds = usePastRounds(past);
  const pastMeasures = useMemo(
    () =>
      pastRounds
        ? getMeasures(pastRounds, group, getBenchUnavailable)
        : undefined,
    [pastRounds, group],
  );
  const pastScores = useMemo(
    () => (pastRounds ? toScores(pastRounds) : []),
    [pastRounds],
  );
  const span = pastRounds ? 8 : 4;

  // the four figures of a side in a season
  const seasonFigures = (
    side: Side,
    measured: Map<Side, Measure> | undefined,
    scores: ReturnType<typeof toScores>,
  ) => {
    const removed = side.removal ? getRemovalGain(scores, side) : null;
    const gain = side.removal ? removed : getScoreGain(scores, side);
    const points = gain
      ? formatDifference(gain.points, 1)
      : '-';
    const measure = measured?.get(side);
    return (
      <>
        <td className={COLUMN_GROUP}>{measure?.text ?? '-'}</td>
        <GapCell gap={measure?.gap ?? null} lowerIsBetter={side.removal} />
        <td
          className={
            removed ? getToneClass(getRemovalPointsTone(points)) : undefined
          }
        >
          {points}
        </td>
        <td
          className={
            removed
              ? getToneClass(getRemovalRoundsTone(removed))
              : undefined
          }
        >
          {gain ? `${gain.better}/${gain.rounds}` : '-'}
        </td>
      </>
    );
  };

  // this season's figures, then last season's once shown
  const figures = (side: Side, isAll = false) => {
    const reason = pastRounds && getBenchUnavailable(side.variant.key);
    return (
      <>
        {seasonFigures(side, measures.sides, scores)}
        {reason ? (
          <td
            className={`${COLUMN_GROUP} !text-center text-gray-500`}
            colSpan={4}
          >
            Not available: {reason}
          </td>
        ) : (
          pastRounds &&
          seasonFigures(
            isAll ? pastMeasures!.all : side,
            pastMeasures!.sides,
            pastScores,
          )
        )}
      </>
    );
  };

  const figuresTable = (rows: BenchRow[], builderHeading: string) => {
    const removal = rows.every(({ builder }) => builder.removal);
    return (
      <TableScroll>
        <table className="text-right">
          <thead>
            <tr>
              <th className="text-left">
                {group.label} ({measures.players}), rounds{' '}
                {tested.map((t) => t.round).join(', ')}
              </th>
              <th className={`${COLUMN_GROUP} text-left`} colSpan={span}>
                Plain + it
              </th>
              <th className={`${COLUMN_GROUP} text-left`} colSpan={span}>
                {builderHeading}
              </th>
            </tr>
            {pastRounds && (
              <tr>
                <th></th>
                {[0, 1].map((side) => (
                  <Fragment key={side}>
                    <th className={`${COLUMN_GROUP} text-left`} colSpan={4}>
                      This season
                    </th>
                    <th className={`${COLUMN_GROUP} text-left`} colSpan={4}>
                      {LAST_SEASON} ({pastMeasures!.players}), rounds{' '}
                      {pastRounds[0]?.round} to {pastRounds.at(-1)?.round}
                    </th>
                  </Fragment>
                ))}
              </tr>
            )}
            <tr>
              <th className="text-left">Parameter</th>
              <FigureHeadings />
              {pastRounds && <FigureHeadings />}
              <FigureHeadings removal={removal} />
              {pastRounds && <FigureHeadings removal={removal} />}
            </tr>
          </thead>
          <tbody>
            <tr className="font-bold">
              <td></td>
              {[measures, ...(pastMeasures ? [pastMeasures] : [])].map(
                (season, i) => (
                  <Fragment key={i}>
                    <td className={COLUMN_GROUP}>{season.plain}</td>
                    <td></td>
                    <td></td>
                    <td></td>
                  </Fragment>
                ),
              )}
              {figures(measures.all, true)}
            </tr>
            {rows.map(({ name, alone, builder }) => (
              <tr key={name}>
                <td className="text-left">{name}</td>
                {figures(alone)}
                {figures(builder)}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    );
  };

  const picksTable = (rows: BenchRow[], withPeople: boolean) => {
    // the real people, only beside the team builder's parameters
    const leaders = withPeople ? eachLeader : [];
    const league = withPeople ? leagueTeams : [];
    const people = withPeople
      ? [
          { key: 'you', label: 'You' },
          ...leaders.map(({ rank }) => ({
            key: `leader${rank}`,
            label: `Leader #${rank}`,
          })),
          ...(league.length
            ? [{ key: 'league', label: 'League best' }]
            : []),
          { key: 'best', label: 'Best' },
        ]
      : [];
    const shown = [
      BENCH_PLAIN.key,
      BENCH_REFERENCE.key,
      ...rows.flatMap(({ alone, builder }) => [
        alone.variant.key,
        builder.variant.key,
      ]),
    ]
      .map((key) => ({ key, label: LABELS.get(key)! }))
      .concat(people);
    const results = perRound.map(({ round, predictions, picks }) => {
      const plain = predictions[BENCH_PLAIN.key]!;
      const result: Record<string, Pick | null> = { ...picks };
      if (withPeople) {
        const { you, best } = comparePicks({
          role: 'supersub',
          current: plain,
          all: predictions[BENCH_REFERENCE.key]!,
          yourId: myTeams[String(round)]?.teamIds[15],
        });
        Object.assign(result, { you, best });
      }
      for (const { rank, teams } of leaders) {
        result[`leader${rank}`] = getChosenPick(
          plain,
          teams[String(round)]?.teamIds[15],
          'supersub',
        );
      }
      if (league.length) {
        result.league = getBestChosenPick(
          plain,
          league.flatMap((teams) => teams[String(round)]?.teamIds[15] ?? []),
          'supersub',
        );
      }
      return { round, result, plain };
    });
    // average only rounds where every column has a pick, to compare like with
    // like
    const complete = results.filter(({ result }) =>
      shown.every(({ key }) => result[key]),
    );
    const later = complete.filter(({ round }) => round >= fromRound);
    const averages = [
      { title: 'Average', over: complete },
      ...(later.length < complete.length
        ? [{ title: `Average from round ${fromRound}`, over: later }]
        : []),
    ];
    const columnClass = (key: string) =>
      key === BENCH_REFERENCE.key
        ? REFERENCE_COLUMN
        : key === 'you' || key === 'best' || key.startsWith('plain:')
        ? COLUMN_GROUP
        : undefined;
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
            {results.map(({ round, result, plain }) => (
              <tr key={round}>
                <td className="text-left">{round}</td>
                {shown.map(({ key }) => {
                  const pick = result[key];
                  const place = pick ? getSupersubRank(plain, pick.id) : null;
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
                          {place && (
                            <span
                              className={`mx-auto block w-fit rounded px-1 text-xs ${
                                place.rank <= TOP_RANK
                                  ? 'bg-emerald-100 font-medium text-emerald-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              #{place.rank}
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
            {averages.map(({ title, over }) => (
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

  if (!perRound.length) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Bench (supersub)</h2>
        <p>No round with bookmaker odds.</p>
      </section>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="font-bold">Bench (supersub)</h2>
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
        <label>
          Accuracy on{' '}
          <select
            value={groupKey}
            onChange={(e) => setGroupKey(e.target.value)}
            className="border rounded px-2 py-1"
          >
            {BENCH_GROUPS.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!past && (
          <button
            onClick={onShowPast}
            disabled={!!pastProgress}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
          >
            Show {LAST_SEASON}
          </button>
        )}
      </div>
      {pastProgress && !past && (
        <p className="text-gray-600">{pastProgress}</p>
      )}
      {past && !pastRounds && (
        <p className="text-gray-600">
          Working out {LAST_SEASON}&apos;s bench figures…
        </p>
      )}
      {pastMessage && !past && (
        <p role="status" className="text-amber-800">
          {pastMessage}
        </p>
      )}
      {past && (
        <p className="max-w-2xl text-gray-600">
          {LAST_SEASON} is replayed on line-up price margins and never pooled
          with this season: bench players&apos; time on the pitch differs
          between them. &quot;From round&quot; does not change it, the picks and
          ordering tables show this season only, and the sections stay sorted on
          2026/27.
        </p>
      )}
      {BENCH_SECTIONS.map(({ key, title, rows }) => {
        const { builderHeading, why, read } = TEXTS[key];
        const heading = <h2 className="font-bold inline">{title}</h2>;
        const content = (
          <div className="flex flex-col gap-2 items-start w-full pt-2">
            <Explanation why={why} read={read} />
            {figuresTable(rows, builderHeading)}
            <section className="flex flex-col gap-2 w-full">
              <h2 className="font-semibold">{title}: supersub picks</h2>
              <p className="max-w-2xl text-gray-600">
                Who each column would have picked from every bench player that
                round, and the points he brought, multiplier included. Under
                them is where he finished among that round&apos;s bench players
                who came on: #1 is the best, #10 or better (in green) a good
                result. A real pick who did not come off the bench has no
                place. Every round is listed: &quot;From round&quot; changes only
                the figures and the second average line.
                {key === 'builder' &&
                  ' "You" is your real pick, from a much smaller choice, and "Leader #1" to "#3" those of the top of the general ranking at your last "Save my picks", you left out: not like for like. "League best" is the pick that paid most that round among your friends\' league\'s saved top players, chosen after the fact, so it flatters.'}
              </p>
              {picksTable(rows, key === 'builder')}
            </section>
          </div>
        );
        return (
          <section key={key} className="w-full">
            {key === 'builder' ? (
              <>
                {heading}
                {content}
              </>
            ) : (
              // folded, but still in the page, so "Copy results" has it
              <details>
                <summary className="cursor-pointer">{heading}</summary>
                {content}
              </details>
            )}
          </section>
        );
      })}
      <OrderingSection tested={tested} />
    </>
  );
};

// --- helpers ---

const FigureHeadings = ({ removal }: { removal?: boolean }) => (
  <Fragment>
    <th className={COLUMN_GROUP}>Error · correlation</th>
    <th>{removal ? 'Without it' : 'It adds'}: correlation</th>
    <th>{removal ? 'Without it' : 'It adds'}: points a round</th>
    <th>Rounds better {removal ? 'without' : 'with'} it</th>
  </Fragment>
);

// Each side's "error · correlation" on the group, all rounds together, and the
// correlation its parameter adds. `all` is the team builder against Plain.
const getMeasures = (
  tested: RoundBench[],
  group: Group,
  // the columns a season cannot measure are not looked at
  unavailable: (key: string) => string | undefined = () => undefined,
) => {
  const predictions = tested.map((t) => t.predictions);
  const pairs = (key: string, ranks?: boolean) =>
    getBenchPairs(predictions, key, group, ranks);
  const text = (key: string, { ordinal, picksOnly }: Partial<BenchRow>) => {
    if (picksOnly) return '-';
    const a = getAccuracy(pairs(key, ordinal).flat());
    if (!a) return '-';
    const correlation = a.correlation?.toFixed(2) ?? '-';
    return ordinal
      ? `order · ${correlation}`
      : `${a.meanAbsError.toFixed(1)} · ${correlation}`;
  };
  const measure = (side: Side, row: Partial<BenchRow>): Measure => {
    const gap = row.picksOnly
      ? null
      : getCorrelationGap(
          pairs(side.having, row.ordinal),
          pairs(side.lacking, row.ordinal),
        );
    return {
      text: text(side.variant.key, row),
      gap: gap && side.removal ? reverseGap(gap) : gap,
    };
  };
  const all: Side = {
    variant: BENCH_REFERENCE,
    having: BENCH_REFERENCE.key,
    lacking: BENCH_PLAIN.key,
  };
  const sides = new Map<Side, Measure>([[all, measure(all, {})]]);
  for (const row of BENCH_ROWS) {
    for (const side of [row.alone, row.builder]) {
      if (!unavailable(side.variant.key)) sides.set(side, measure(side, row));
    }
  }
  return {
    sides,
    all,
    plain: text(BENCH_PLAIN.key, {}),
    // the group's players measured, over the rounds in the header
    players: pairs(BENCH_REFERENCE.key).flat().length,
  };
};

// Last season's rounds, worked out one at a time once it has been read
const usePastRounds = (past: SeasonInputs | undefined) => {
  const [rounds, setRounds] = useState<RoundBench[]>();
  useEffect(() => {
    if (!past) return;
    let cancelled = false;
    const run = async () => {
      const done: RoundBench[] = [];
      for (const round of past.rounds) {
        // lets the page repaint between rounds
        await new Promise((resolve) => setTimeout(resolve));
        if (cancelled) return;
        done.push(predictBenchPastRound(past, round));
      }
      setRounds(done);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [past]);
  return rounds;
};

// each round's supersub points by column, as the gains are worked out from
const toScores = (rounds: RoundBench[]) =>
  rounds.map(({ picks }) => ({
    scores: Object.fromEntries(
      Object.entries(picks).flatMap(([key, pick]) =>
        pick ? [[key, pick.points]] : [],
      ),
    ),
  }));

// What every column, the checklist included, can be measured by: the order of
// each round's bench players, and what its first choices brought
const OrderingSection = ({ tested }: { tested: RoundBench[] }) => {
  const [everyone] = BENCH_GROUPS;
  const columns = useMemo(() => {
    const predictions = tested.map((t) => t.predictions);
    const ranked = (key: string) =>
      getBenchPairs(predictions, key, everyone!, true);
    const reference = ranked(BENCH_REFERENCE.key);
    return ORDERED.map((key) => {
      const ranks = ranked(key);
      const best = mean(
        getBenchPairs(predictions, key, everyone!).flatMap(
          (pairs) => getTopActual(pairs, TOP_PICKS) ?? [],
        ),
      );
      return {
        key,
        correlation: getAccuracy(ranks.flat())?.correlation,
        gap:
          key === BENCH_REFERENCE.key
            ? undefined
            : getCorrelationGap(ranks, reference),
        supersub: best === null ? null : SUPERSUB_WEIGHT * best,
      };
    });
  }, [tested, everyone]);

  return (
    <section className="w-full">
      <details>
        <summary className="cursor-pointer">
          <h2 className="font-bold inline">Bench: ordering within each round</h2>
        </summary>
        <div className="flex flex-col gap-2 items-start w-full pt-2">
          <Explanation
            why="What every column can be measured by, the checklist included: it orders players without predicting points."
            read={[
              '"Ordering within each round" ranks each round\'s bench players and measures how well the ranks follow the real points, over the rounds from "From round". Its figures are not those of "Error · correlation" above.',
              'The "against Team builder" row is each column\'s figure minus the Team builder\'s, with the 95% range from resampling whole rounds: anything not green or red could be luck. With fewer than three measured rounds, or a gap shown as 0.00, neither colour.',
              '"As supersub" is the average of what each column\'s first choices of a round would have brought, tripled. It is steadier than one pick a round, but still noisy.',
            ]}
          />
          <TableScroll>
            <table className="text-right">
              <thead>
                <tr>
                  <th className="text-left">
                    All bench players ({tested.length} rounds)
                  </th>
                  {columns.map(({ key }) => (
                    <th key={key} className="pl-4">
                      {LABELS.get(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="text-left">Ordering within each round</td>
                  {columns.map(({ key, correlation }) => (
                    <td key={key}>{correlation?.toFixed(2) ?? '-'}</td>
                  ))}
                </tr>
                <tr>
                  <td className="text-left">
                    Ordering: against Team builder
                  </td>
                  {columns.map(({ key, gap }) =>
                    gap === undefined ? (
                      <td key={key}></td>
                    ) : (
                      <GapCell key={key} gap={gap} />
                    ),
                  )}
                </tr>
                <tr>
                  <td className="text-left">
                    First {TOP_PICKS} of each round, as supersub
                  </td>
                  {columns.map(({ key, supersub }) => (
                    <td key={key}>{supersub?.toFixed(1) ?? '-'}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </TableScroll>
        </div>
      </details>
    </section>
  );
};

// props are stable between renders, so typing elsewhere doesn't redo this
export default memo(BenchSections);
