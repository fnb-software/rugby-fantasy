import { Fragment, useMemo } from 'react';
import {
  CAP_STARTS,
  compareCaptainPeriods,
  compareCaptains,
  type CapRound,
  type CaptainComparison,
} from './captainCap';
import { GapCell } from './AccuracyCells';
import Explanation from './Explanation';
import { LAST_SEASON } from './lastSeason';
import { formatDifference, POINTS_DIGITS } from './tone';
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from './TableScroll';

const COLUMNS = [
  'Captain points a round',
  'Without its best round',
  'Against Team builder',
  'Against, without its best round',
  'Pick in the top 10',
  'First five',
  'Correlation, 30 starters',
  'Another captain than Team builder',
];

// The three ways to choose a captain on this season's rounds under one margin
// source, and beside them, in the same table, on last season
const CaptainCapSection = ({
  rounds,
  past,
  suffix,
  margins,
}: {
  rounds: CapRound[];
  // last season's rounds, once worked out; undefined until then, null where it
  // is shown in another source's table
  past: CapRound[] | undefined | null;
  suffix: string;
  margins: string;
}) => {
  const periods = useMemo(
    () =>
      compareCaptainPeriods(rounds).map(({ from, comparison }) => ({
        title: `2026/27, from round ${from}`,
        comparison,
        none: 'no round yet',
      })),
    [rounds],
  );
  const pastPeriod = useMemo(
    () =>
      past !== null
        ? [
            {
              title: `${LAST_SEASON} (line-up price margins, no wet or referee data)`,
              comparison: past ? compareCaptains(past) : null,
              none: past
                ? 'no round'
                : `not worked out: press "Show ${LAST_SEASON}" above and wait`,
            },
          ]
        : [],
    [past],
  );
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-bold">Captain: margins capped at ±5{suffix}</h2>
      <Explanation
        why="With big margins held back, the formula picked a better captain on average, which may be luck. Nothing picks with the cap."
        read={[
          `Each way chooses from every starter, as in "Captain, chosen from everyone", and uses ${margins}. The capped way is "Team builder" with no margin above 5 points either way.`,
          `"Captain points a round" is the way's own average, doubled, with the 95% range of that average from resampling whole rounds. "Against Team builder" is the difference in that average, with the 95% range of the difference: green or red when the whole range is on one side of zero. With few rounds both ranges say little.`,
          '"Without its best round" leaves out the highest round of that column: of the way\'s points, or of its difference.',
          '"Pick in the top 10" counts the rounds where the captain was among the ten best actual scores of that round\'s starters, ties included.',
          '"First five" is the average actual score, not doubled, of the five starters the way rates highest.',
          '"Correlation, 30 starters" says how well the way ranks the 30 starters "Plain" rates highest each round, the same 30 for all three.',
          `"From round" does not change this table. Round 4 on includes the rounds that suggested the cap; round ${CAP_STARTS[1]} on does not. ${LAST_SEASON} starts at round 4 and is never pooled.`,
        ]}
      />
      <TableScroll>
        <table className="text-right">
          <thead>
            <tr>
              <th className="text-left">Way</th>
              {COLUMNS.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...periods, ...pastPeriod].map(({ title, comparison, none }) => (
              <Fragment key={title}>
                <tr className="font-bold">
                  <td className="text-left" colSpan={COLUMNS.length + 1}>
                    {title}:{' '}
                    {comparison ? `${comparison.rounds} rounds` : none}
                  </td>
                </tr>
                {comparison && <WayRows comparison={comparison} />}
              </Fragment>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
};

const WayRows = ({ comparison }: { comparison: CaptainComparison }) => {
  const { rounds, ways, differing } = comparison;
  return (
    <>
      {ways.map((way) => (
        <tr key={way.key}>
          <td
            className={way.key === 'builder' ? REFERENCE_COLUMN : undefined}
          >
            {way.label}
          </td>
          <td>
            <span className="block">{show(way.points.difference)}</span>{' '}
            <span className="block text-xs opacity-60">
              [{show(way.points.low)}, {show(way.points.high)}]
            </span>
          </td>
          <td>{show(way.withoutBest)}</td>
          {way.key === 'builder' ? (
            <td>-</td>
          ) : (
            <GapCell gap={way.against} digits={POINTS_DIGITS} />
          )}
          <td>
            {way.againstWithoutBest === null
              ? '-'
              : formatDifference(way.againstWithoutBest, POINTS_DIGITS)}
          </td>
          <td className={COLUMN_GROUP}>
            {way.topTen} of {rounds}
          </td>
          <td>{show(way.firstFive)}</td>
          <td>{way.correlation?.toFixed(3) ?? '-'}</td>
          <td className={COLUMN_GROUP}>
            {way.key === 'capped' ? (
              <>
                <span className="block">
                  {differing.rounds} of {rounds} rounds
                </span>{' '}
                <span className="block text-xs opacity-60">
                  capped better in {differing.better}, worse in{' '}
                  {differing.worse}
                  {differing.same > 0 && `, the same in ${differing.same}`}
                </span>
              </>
            ) : (
              '-'
            )}
          </td>
        </tr>
      ))}
    </>
  );
};

// --- helpers ---

const show = (value: number | null) => value?.toFixed(POINTS_DIGITS) ?? '-';

export default CaptainCapSection;
