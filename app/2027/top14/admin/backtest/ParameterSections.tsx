'use client';
import {
  Fragment,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  getRemovalGain,
  getScoreGain,
  getSides,
  PLAIN,
  REFERENCE,
  SECTIONS,
  type Row,
  type ScoreGain,
  type SectionKey,
  type Side,
} from './experiments';
import {
  getAccuracy,
  getCorrelationGap,
  reverseGap,
  type Gap,
} from './accuracy';
import { POINTS_DIGITS } from './tone';
import {
  keepFor,
  SECTION_GROUPS,
  type Measured,
} from './ExperimentAccuracy';
import { GapCell, RoundsCell } from './AccuracyCells';
import Explanation from './Explanation';
import TableScroll, { COLUMN_GROUP } from './TableScroll';
import {
  getColumnUnavailable,
  LAST_SEASON,
  type RoundScores as SeasonScores,
} from './lastSeason';
import type { Source, SourceKey } from './marginSources';
import {
  SLUMP_WEIGHT_TEXT,
  STARTER_FORMULA,
} from '../../team-builder/builderSettings';
import { WET_POINTS } from '../../matchHints';
import { REFEREE_POINTS } from '../../referees';

const TEXTS: Record<
  SectionKey,
  { builderHeading: string; why: string; read: string[] }
> = {
  builder: {
    builderHeading: 'Team builder without it',
    why: 'The parameters the team builder has on by default, adopted and reviewed together as one formula: one can start doing worse while the others make up for it. "Team builder" is made of exactly these, and "Plain" is the price pull alone. The one-change columns inform that review; they do not require each modifier to prove itself alone.',
    read: [
      `They were adopted together, as one formula, first to be reviewed from round ${STARTER_FORMULA.reviewRound}. "Not proven alone" is not a reason to remove a modifier; review the candidate as a whole.`,
      '"Price pull" pulls a starter\'s average toward what their price implies for their position, counted as 5 matches. "Plain" is this alone, so it has no "Plain + it".',
      '"Home" adjusts a starter for playing at home or away, and "Margin effect on individual points" for what the predicted margin does to their own points beyond the team points, both from their earlier starts. "Team builder" fits the two together; where only one is there ("Plain + it", or "Team builder without" the other) it is fitted on its own, and then also takes what it shares with the other, home sides winning more often.',
      `"Slump: ${SLUMP_WEIGHT_TEXT.fraction}" changes only starters who are in the best tenth of their position by average (4 starts or more) and whose last 2 starts average 60% of it or less: their average becomes ${SLUMP_WEIGHT_TEXT.complement} the season and ${SLUMP_WEIGHT_TEXT.prose} those 2, before the price pull. It was chosen on matches up to round 12; rounds 12 and 13 flatter slump, so read its own figure from round 14, mostly on the "slumping outliers" accuracy table below, and consider it in the whole-formula review.`,
      '"Blending for thin records" mixes the average and expected minutes of a starter with 0 or 1 earlier start with the position\'s typical ones. With the price pull on, the average is mixed this way only where there is no price, so expect small differences.',
      `"Wet" takes ${-WET_POINTS} points off the starter score of everyone in a wet match. It needs the round's weather saved from the admin page, and only wet matches can differ. Its size was measured on matches up to round 11, so consider it in the whole-formula review from round 12.`,
      `"Referee" adds ${REFEREE_POINTS} points to the starter score of everyone in a match refereed by Benoit Rousselet, whose matches produced more points than projected (more carries and tackles, fewer penalties). It needs the referees saved from the admin page, and only rounds he refereed can differ. He was picked on matches up to round 11, so consider it in the whole-formula review from round 12.`,
      'On the "Team builder without it" side, the figures are what removing the parameter does, without minus with, like "Gain on reference" in the solved teams below: below zero is good for the parameter (green), above zero bad (red). "Without it: correlation" and "Without it: points a round" are coloured only when their whole 95% range is on one side of zero, and never with fewer than three rounds or when the figure shows as zero. "Rounds better without it" is green when the team did better without it in fewer rounds than it did worse, red when in more: it is not tested for luck, however small the gap.',
    ],
  },
  promising: {
    builderHeading: 'Team builder + it',
    why: 'Ideas not adopted that are worth testing further, picked by hand. Review them as part of a candidate built from the whole formula, not as standalone proof requirements.',
    read: [
      '"Backs: pack and backline" changes backs only: instead of home and margin, each earlier start is corrected for what their back line and their pack were worth against the other side\'s (average price) and home or away, and the coming match\'s is added back; who played stands in for the teamsheets. Forwards keep home and margin in the team builder, and get neither in "Plain + it". It was chosen on matches up to round 11, so consider it in the whole-formula review from round 12.',
      '"Try cap" counts at most one try a match in a starter\'s average. Team points and the game\'s real scores are untouched, and the bench keeps its own cap of half a try on both sides. The team builder had it on until it showed no measurable difference here; it has no setting there now.',
      '"Rest" takes a point from a starter for each 80 minutes above 120 played in the 28 days before the match, in all competitions, and gives it for fewer (Europe and internationals once "Import matches" has run on the admin page). It was drawn from matches up to round 11, so consider it in the whole-formula review from round 12.',
    ],
  },
  other: {
    builderHeading: 'Team builder + it',
    why: 'Every other idea tried, kept for comparison. Review them with the whole formula; an idea need not prove itself alone.',
    read: [
      '"First card forgiven": with a red or orange card earlier in the season, the first such match is left out of the player\'s average; otherwise the first yellow card\'s 10 points are given back. It was chosen on matches up to round 11, so consider it in the whole-formula review from round 12.',
      '"Bench games at half" adds a starter\'s bench games to their average, scaled up by the position\'s typical start score over its typical bench score, each counted as half a game. Only starter rows can differ. It was chosen on matches up to round 11, so consider it in the whole-formula review from round 12.',
      `"Slump: half" replaces the "Slump: ${SLUMP_WEIGHT_TEXT.fraction}" of the team builder's parameters, the same players, with half the season and half those 2 starts. Consider it in the whole-formula review; rounds 12 and 13 flatter slump, so read its own figure from round 14, on the same table.`,
      '"Fade 0.9" weights each earlier start by that factor per appearance since: the latest counts 1, the one before 0.9, then 0.81. Someone who plays every week fades fast; someone who rarely plays barely does.',
      '"Last 3 flat, then halving" counts the latest three appearances almost equally (1, 0.98, 0.95), then each older one half as much: 0.48, 0.24, 0.12 for the sixth back.',
      '"Win bonus by chance of winning" averages a starter\'s team points over the likely spread of the result instead of taking them at the predicted margin.',
      '"Price pull, weight 8" replaces the price pull: the price counts as 8 matches instead of 5.',
      '"Form" mixes in the average of the latest 3 starts: half and half, or those 3 only.',
      '"Margins capped at ±5" holds every margin within 5 points either way, so a big favourite counts no more than a modest one. This row is a retained experimental/comparison column, not a bench or team adoption rule. The cap remains a captain-only second opinion and is never for the team; see the captain review notes under "Team builder against Plain" for the round 14 and after-round-21 checks.',
    ],
  },
};

// on each side of every table, whose first row has no name
const FIRST_ROW =
  'The first row has no name: its figures are "Plain"\'s on the left and "Team builder"\'s on the right.';

type RoundScores = { scores: Record<string, number> };
// a run's row, with each margin source's scores
type RunScores = { scores: Partial<Record<SourceKey, Record<string, number>>> };
// last season beside this one: its accuracy and its solved scores
export type PastSeason = {
  measured: Pick<Measured, 'pairs' | 'rounds'>;
  results: SeasonScores[];
};
type Measure = { text: string; gaps: Map<Side, Gap | null> };

// The three parameter tables: one row per parameter or idea, seen from Plain and
// from the team builder, on one margin source
const ParameterSections = ({
  source,
  measured,
  group,
  results,
  chosen,
  setChosen,
  disabled,
  past,
}: {
  source: Source;
  measured?: Measured;
  group: string;
  // the last run's scores, a row per round
  results: RunScores[];
  chosen: string[];
  setChosen: Dispatch<SetStateAction<string[]>>;
  disabled: boolean;
  past?: PastSeason;
}) => {
  // resampling takes a moment: not on every solve
  const accuracy = useMemo(
    () => (measured ? getSideAccuracy(measured, group) : undefined),
    [measured, group],
  );
  const pastMeasured = past?.measured;
  const pastAccuracy = useMemo(
    () =>
      pastMeasured ? getSideAccuracy(pastMeasured, group) : undefined,
    [pastMeasured, group],
  );
  // the points ranges are resampled too: not on every tick or progress update
  const gains = useMemo(
    () =>
      getSideGains(
        results.map(({ scores }) => ({ scores: scores[source.key] ?? {} })),
      ),
    [results, source.key],
  );
  const pastResults = past?.results;
  const pastGains = useMemo(
    () => (pastResults ? getSideGains(pastResults) : undefined),
    [pastResults],
  );
  // columns under one side's heading: this season's, then last season's
  const span = past ? 9 : 5;
  const groupLabel = SECTION_GROUPS.find(({ key }) => key === group)!.label;
  // beside last season's columns, say which season the caption is about
  const caption = measured
    ? `${past ? "This season's accuracy" : 'Accuracy'} on ${groupLabel.toLowerCase()}, rounds ${measured.rounds.join(', ')}`
    : past
      ? "This season's accuracy not measured yet"
      : 'Accuracy not measured yet';

  const toggle = (key: string) =>
    setChosen((keys) =>
      keys.includes(key)
        ? keys.filter((other) => other !== key)
        : [...keys, key],
    );

  // the four figures of a season, after the "Solve" box
  const figures = (
    side: Side,
    measures: Map<string, Measure> | undefined,
    sideGains: Map<Side, ScoreGain | null> | undefined,
    first?: string,
  ) => {
    const gain = sideGains?.get(side) ?? null;
    const { key } = side.variant;
    return (
      <>
        <td className={first}>{measures?.get(key)?.text ?? '-'}</td>
        <GapCell
          gap={measures?.get(key)?.gaps.get(side) ?? null}
          lowerIsBetter={side.removal}
        />
        <GapCell
          gap={gain?.points ?? null}
          lowerIsBetter={side.removal}
          digits={POINTS_DIGITS}
        />
        <RoundsCell gain={gain} removal={side.removal} />
      </>
    );
  };

  const pastCells = (side: Side) => {
    if (!past) return null;
    const reason = getColumnUnavailable(side.variant);
    return reason ? (
      <td className={`${COLUMN_GROUP} !text-center text-gray-500`} colSpan={4}>
        Not available: {reason}
      </td>
    ) : (
      figures(side, pastAccuracy, pastGains, COLUMN_GROUP)
    );
  };

  const sideCells = (side: Side) => {
    const { key, label } = side.variant;
    return (
      <>
        <td className={`${COLUMN_GROUP} !text-center`}>
          <input
            type="checkbox"
            aria-label={`Solve ${label}`}
            checked={chosen.includes(key)}
            disabled={disabled}
            onChange={() => toggle(key)}
          />
        </td>
        {figures(side, accuracy, gains)}
        {pastCells(side)}
      </>
    );
  };

  const referenceCells = (key: string) => (
    <>
      <td className={COLUMN_GROUP}></td>
      <td>{accuracy?.get(key)?.text ?? '-'}</td>
      <td></td>
      <td></td>
      <td></td>
      {past && (
        <>
          <td className={COLUMN_GROUP}>
            {pastAccuracy?.get(key)?.text ?? '-'}
          </td>
          <td></td>
          <td></td>
          <td></td>
        </>
      )}
    </>
  );

  const row = ({ name, alone, builder }: Row) => (
    <tr key={name}>
      <td className="text-left">{name}</td>
      {alone ? (
        sideCells(alone)
      ) : (
        <td
          className={`${COLUMN_GROUP} !text-center text-gray-500`}
          colSpan={span}
        >
          In &quot;Plain&quot;
        </td>
      )}
      {sideCells(builder)}
    </tr>
  );

  return (
    <>
      {SECTIONS.map(({ key, title, rows }) => {
        const { builderHeading, why, read } = TEXTS[key];
        const heading = (
          <h2 className="font-bold inline">
            {title}
            {source.suffix}
          </h2>
        );
        const content = (
          <div className="flex flex-col gap-2 items-start w-full pt-2">
            <Explanation why={why} read={[...read, FIRST_ROW]} />
            <TableScroll>
              <table className="text-right">
                <thead>
                  <tr>
                    <th className="text-left">{caption}</th>
                    <th className={`${COLUMN_GROUP} text-left`} colSpan={span}>
                      Plain + it
                    </th>
                    <th className={`${COLUMN_GROUP} text-left`} colSpan={span}>
                      {builderHeading}
                    </th>
                  </tr>
                  {past && (
                    <tr>
                      <th></th>
                      {[0, 1].map((side) => (
                        <Fragment key={side}>
                          <th
                            className={`${COLUMN_GROUP} text-left`}
                            colSpan={5}
                          >
                            This season
                          </th>
                          <th
                            className={`${COLUMN_GROUP} text-left`}
                            colSpan={4}
                          >
                            {LAST_SEASON} (line-up price margins), rounds{' '}
                            {past.measured.rounds[0]} to{' '}
                            {past.measured.rounds.at(-1)}
                          </th>
                        </Fragment>
                      ))}
                    </tr>
                  )}
                  <tr>
                    <th className="text-left">Parameter</th>
                    <SideHeadings past={!!past} />
                    <SideHeadings
                      past={!!past}
                      removal={rows.every(({ builder }) => builder.removal)}
                    />
                  </tr>
                </thead>
                <tbody>
                  <tr className="font-bold">
                    <td></td>
                    {referenceCells(PLAIN.key)}
                    {referenceCells(REFERENCE.key)}
                  </tr>
                  {rows.map(row)}
                </tbody>
              </table>
            </TableScroll>
          </div>
        );
        return (
          <section key={key} className="w-full mt-2">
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
    </>
  );
};

export default ParameterSections;

// --- helpers ---

const SideHeadings = ({
  past,
  removal,
}: {
  past: boolean;
  removal?: boolean;
}) => (
  <>
    <th className={COLUMN_GROUP}>Solve</th>
    <FigureHeadings removal={removal} />
    {past && <FigureHeadings first={COLUMN_GROUP} removal={removal} />}
  </>
);

const FigureHeadings = ({
  first,
  removal,
}: {
  first?: string;
  removal?: boolean;
}) => (
  <>
    <th className={first}>Error · correlation</th>
    <th>{removal ? 'Without it' : 'It adds'}: correlation</th>
    <th>{removal ? 'Without it' : 'It adds'}: points a round</th>
    <th>Rounds better {removal ? 'without' : 'with'} it</th>
  </>
);

// The points a round each side's parameter adds, or its removal does
const getSideGains = (scores: RoundScores[]): Map<Side, ScoreGain | null> =>
  new Map(
    SECTIONS.flatMap(({ rows }) => rows)
      .flatMap(getSides)
      .map((side) => [
        side,
        side.removal
          ? getRemovalGain(scores, side)
          : getScoreGain(scores, side),
      ]),
  );

// Each column's "error · correlation" on the group, all rounds together, and
// the correlation each side's parameter adds
const getSideAccuracy = (
  measured: Pick<Measured, 'pairs' | 'rounds'>,
  group: string,
): Map<string, Measure> =>
  keepFor(measured.pairs, `sides:${group}`, () =>
    measureSides(measured, group),
  );

const measureSides = (
  { pairs, rounds }: Pick<Measured, 'pairs' | 'rounds'>,
  group: string,
): Map<string, Measure> => {
  const byRound = (key: string) =>
    rounds.map((round) => pairs[round]?.[`${group}:${key}`] ?? []);
  const measures = new Map<string, Measure>();
  const measure = (key: string) => {
    let found = measures.get(key);
    if (!found) {
      const a = getAccuracy(byRound(key).flat());
      found = {
        text: a
          ? `${a.meanAbsError.toFixed(1)} · ${a.correlation?.toFixed(2) ?? '-'}`
          : '-',
        gaps: new Map(),
      };
      measures.set(key, found);
    }
    return found;
  };
  measure(PLAIN.key);
  measure(REFERENCE.key);
  for (const side of SECTIONS.flatMap(({ rows }) => rows).flatMap(getSides)) {
    const gap = getCorrelationGap(byRound(side.having), byRound(side.lacking));
    measure(side.variant.key).gaps.set(
      side,
      gap && side.removal ? reverseGap(gap) : gap,
    );
  }
  return measures;
};
