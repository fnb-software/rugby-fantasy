'use client';
import { Fragment } from 'react';
import type { Match, Prediction } from './backtest';
import { GapCell } from './AccuracyCells';
import Explanation from './Explanation';
import {
  BENCH_CANDIDATE,
  BENCH_PLAIN,
  BENCH_REFERENCE,
  type BenchColumn,
} from './benchExperiments';
import {
  BENCH_MIN_RANGE_ROUNDS,
  BENCH_RESAMPLES,
  getBenchMissingRounds,
  type BenchFormulaAccuracy,
  type BenchFormulaComparison,
  type BenchFormulaFigures,
} from './benchFormulaComparison';
import { getBenchUnavailable } from './benchLastSeason';
import { LAST_SEASON, type SeasonInputs } from './lastSeason';
import type { Source } from './marginSources';
import {
  getPickStats,
  type Pick,
  type PickStats,
} from './picks';
import type { Lineups } from './shirtNumbers';
import type { RoundStatus } from './savedResults';
import TableScroll from './TableScroll';
import { formatDifference } from './tone';

const DIGITS = 3;
const THIS_SEASON = '2026/27';

type FormulaRound = {
  round: number;
  predictions: Record<string, Prediction[]>;
  picks: Record<string, Pick | null>;
};

// The whole-formula comparison lives under the existing Compute supersub
// button. Its figures and rounds are supplied by BenchSections, so this view
// does not replay a round or resample again.
const BenchFormulaComparisonSection = ({
  source,
  rounds,
  figures,
  pastRounds,
  pastFigures,
  pastInputs,
  showPast,
  statuses,
  fixtures,
  lineups,
}: {
  source: Source;
  rounds: FormulaRound[];
  figures: BenchFormulaFigures;
  pastRounds?: FormulaRound[];
  pastFigures?: BenchFormulaFigures;
  pastInputs?: SeasonInputs;
  showPast: boolean;
  statuses: Record<number, RoundStatus>;
  fixtures: Record<number, Match[]>;
  lineups: Lineups;
}) => {
  const missing = getBenchMissingRounds(
    figures.comparison.map(({ round }) => round),
    statuses,
    fixtures,
    lineups,
  );
  const pastMissing =
    showPast && pastRounds && pastInputs
      ? getBenchMissingRounds(
          pastRounds.map(({ round }) => round),
          pastInputs.statuses,
          pastInputs.fixtures,
          pastInputs.lineups,
        )
      : undefined;
  return (
    <section className="flex flex-col gap-2 items-start w-full">
      <h2 className="font-bold">Bench: formula comparison{source.suffix}</h2>
      <Explanation
        why="The bench formulas are judged as a whole on all bench players. This is information only: it changes no live score, shortlist order, solver input or saved team."
        read={[
          '"Team builder" has the four bench parameters (price pull, half-try cap, thin records and bench starts). "Plain" is the price pull alone. "Candidate" is the backtest-only Team builder plus carries, wet and referee; it is not adopted by the team builder.',
          `Accuracy uses the same full, unfiltered bench population for every formula. Correlation is higher when it orders players like the results; error is the average absolute gap in points. A gain is the first formula minus the second, with 95% and 99% ranges from resampling whole rounds (${BENCH_RESAMPLES} times). Ranges appear from ${BENCH_MIN_RANGE_ROUNDS} rounds only.`,
          'The periods start at round 4 and at the candidate review round 12, and do not follow "From round" or "Accuracy on". Round 4 includes the rounds used to find the ideas; round 12 is the review period.',
          '"One change at a time" is Team builder without each of its four parameters, or with each candidate addition separately. "Against Team builder" is the changed column minus Team builder. Wet and referee rows are "Not available" on 2025/26 rather than measured zeroes.',
          'Supersub points use the game weights (three for a bench appearance, half for a start). Top 10 uses the pick\'s actual rank among the full round\'s bench scorers, with ties. Both are information only: one pick a round is mostly luck.',
          `${LAST_SEASON} is shown separately on line-up price margins, never pooled with this season. It has no wet or referee data and different substitution rules; its overall candidate therefore uses carries only and is labelled accordingly.`,
        ]}
      />
      <MissingNotes missing={missing} />
      {showPast && pastRounds && (
        <p role="status" className="max-w-2xl text-amber-800">
          {LAST_SEASON} weather and referees are missing for round{' '}
          {pastRounds.map(({ round }) => round).join(', ')}: both effects are
          absent, not measured zeroes.
        </p>
      )}
      {pastMissing && pastMissing.lineups.length > 0 && (
        <p role="status" className="max-w-2xl text-amber-800">
          {LAST_SEASON} lineups are missing for round{' '}
          {pastMissing.lineups.join(', ')}.
        </p>
      )}
      <div className="flex flex-col xl:flex-row gap-4 items-start w-full">
        <SeasonComparison
          title={`${THIS_SEASON} (${source.margins})`}
          figures={figures}
          rounds={rounds}
        />
        {showPast && pastRounds && pastFigures && (
          <SeasonComparison
            title={`${LAST_SEASON} (line-up price margins; no wet/referee data; different substitution rules)`}
            figures={pastFigures}
            rounds={pastRounds}
            past
          />
        )}
      </div>
    </section>
  );
};

export default BenchFormulaComparisonSection;

// One season's three tables. The caller puts this season and last season beside
// each other; neither set of figures is ever pooled.
const SeasonComparison = ({
  title,
  figures,
  rounds,
  past = false,
}: {
  title: string;
  figures: BenchFormulaFigures;
  rounds: FormulaRound[];
  past?: boolean;
}) => (
  <div className="flex flex-col gap-3 items-start min-w-0">
    <h3 className="font-semibold">{title}</h3>
    <OverallTable figures={figures} rounds={rounds} past={past} />
    <h4 className="font-semibold">One change at a time</h4>
    <ChangeTable figures={figures} past={past} />
    <h4 className="font-semibold">Supersub picks (information only)</h4>
    <PickTable figures={figures} rounds={rounds} past={past} />
  </div>
);

const OverallTable = ({
  figures,
  rounds,
  past,
}: {
  figures: BenchFormulaFigures;
  rounds: FormulaRound[];
  past: boolean;
}) => (
  <TableScroll>
    <table className="text-right">
      <thead>
        <tr>
          <th className="text-left">Formula</th>
          <th>Correlation</th>
          <th>Gain, 95% range</th>
          <th>99% range</th>
          <th>Error</th>
          <th>Points a round</th>
          <th>Actual top 10</th>
        </tr>
      </thead>
      <tbody>
        {figures.periods.map((period) => {
          const { from, builderPlain, candidateBuilder } = period;
          const count =
            builderPlain?.rounds.length ?? candidateBuilder?.rounds.length ?? 0;
          return (
            <Fragment key={from}>
              <tr className="font-bold">
                <td className="text-left" colSpan={7}>
                  From round {from}: {count}{' '}
                  {count === 1 ? 'round' : 'rounds'}
                </td>
              </tr>
              <FormulaRow
                label={columnLabel(BENCH_REFERENCE, past)}
                accuracy={builderPlain?.left ?? candidateBuilder?.right}
                stats={pickStats(rounds, BENCH_REFERENCE.key, from)}
              />
              <FormulaRow
                label={columnLabel(BENCH_PLAIN, past)}
                accuracy={builderPlain?.right}
                stats={pickStats(rounds, BENCH_PLAIN.key, from)}
              />
              <GainRow
                label="Team builder minus Plain"
                comparison={builderPlain}
              />
              <FormulaRow
                label={columnLabel(BENCH_CANDIDATE, past)}
                accuracy={candidateBuilder?.left}
                stats={pickStats(rounds, BENCH_CANDIDATE.key, from)}
              />
              <GainRow
                label={
                  past
                    ? 'Candidate (carries only; wet/referee absent) minus Team builder'
                    : 'Candidate minus Team builder'
                }
                comparison={candidateBuilder}
              />
            </Fragment>
          );
        })}
      </tbody>
    </table>
  </TableScroll>
);

const FormulaRow = ({
  label,
  accuracy,
  stats,
}: {
  label: string;
  accuracy?: BenchFormulaAccuracy;
  stats: PickStats | null;
}) => (
  <tr>
    <td className="text-left">{label}</td>
    <td>{accuracy?.correlation?.toFixed(DIGITS) ?? '-'}</td>
    <td></td>
    <td></td>
    <td>{accuracy ? accuracy.error.toFixed(2) : '-'}</td>
    <td>{stats ? stats.points.toFixed(1) : '-'}</td>
    <td>{stats ? `${stats.top10} of ${stats.rounds}` : '-'}</td>
  </tr>
);

const GainRow = ({
  label,
  comparison,
}: {
  label: string;
  comparison: BenchFormulaComparison | null;
}) => (
  <tr>
    <td className="text-left">{label}</td>
    <td></td>
    {comparison?.ranges ? (
      <GapCell gap={comparison.ranges} digits={DIGITS} />
    ) : (
      <td>{show(comparison?.gain ?? null, DIGITS)}</td>
    )}
    <td>
      {comparison?.ranges
        ? `[${formatDifference(comparison.ranges.wide.low, DIGITS)}, ${formatDifference(
            comparison.ranges.wide.high,
            DIGITS,
          )}]`
        : '-'}
    </td>
    <td>
      {comparison
        ? formatDifference(comparison.left.error - comparison.right.error, 2)
        : '-'}
    </td>
    <td>-</td>
    <td>-</td>
  </tr>
);

const ChangeTable = ({
  figures,
  past,
}: {
  figures: BenchFormulaFigures;
  past: boolean;
}) => (
  <TableScroll>
    <table className="text-right">
      <thead>
        <tr>
          <th className="text-left">Change</th>
          <th>Correlation</th>
          <th>Against Team builder</th>
          <th>Error</th>
        </tr>
      </thead>
      <tbody>
        {figures.changes.map(({ label, key, value }) => {
          const reason = past ? getBenchUnavailable(key) : undefined;
          return (
            <tr key={key}>
              <td className="text-left">{label}</td>
              {reason ? (
                <td className="text-gray-500" colSpan={3}>
                  Not available: {reason}
                </td>
              ) : value ? (
                <>
                  <td>{value.correlation?.toFixed(DIGITS) ?? '-'}</td>
                  <td>
                    {key === BENCH_REFERENCE.key
                      ? '-'
                      : show(value.gain, DIGITS)}
                  </td>
                  <td>{value.error.toFixed(2)}</td>
                </>
              ) : (
                <td className="text-gray-500" colSpan={3}>
                  Not available
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  </TableScroll>
);

const PickTable = ({
  figures,
  rounds,
  past,
}: {
  figures: BenchFormulaFigures;
  rounds: FormulaRound[];
  past: boolean;
}) => {
  const columns = [BENCH_REFERENCE, BENCH_PLAIN, BENCH_CANDIDATE];
  return (
    <TableScroll>
      <table className="text-right">
        <thead>
          <tr>
            <th className="text-left">Period</th>
            {columns.map((column) => (
              <th key={column.key}>{columnLabel(column, past)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {figures.periods.map(({ from }) => (
            <tr key={from}>
              <td className="text-left">From round {from}</td>
              {columns.map((column) => {
                const stats = pickStats(rounds, column.key, from);
                return (
                  <td key={column.key}>
                    {stats ? (
                      <>
                        <span className="block">
                          {stats.points.toFixed(1)} points
                        </span>{' '}
                        <span className="block text-xs text-slate-500">
                          {stats.top10} of {stats.rounds} in actual top 10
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
        </tbody>
      </table>
    </TableScroll>
  );
};

const MissingNotes = ({
  missing,
}: {
  missing: ReturnType<typeof getBenchMissingRounds>;
}) => (
  <>
    {missing.weather.length > 0 && (
      <p role="status" className="max-w-2xl text-amber-800">
        Observed weather is missing for round {missing.weather.join(', ')}: a
        match without saved weather counts as dry there.
      </p>
    )}
    {missing.referees.length > 0 && (
      <p role="status" className="max-w-2xl text-amber-800">
        Referees are missing for round {missing.referees.join(', ')}: a match
        without one counts as another referee&apos;s there.
      </p>
    )}
    {missing.lineups.length > 0 && (
      <p role="status" className="max-w-2xl text-amber-800">
        Lineups are missing for round {missing.lineups.join(', ')}. Shirt and
        split adjustments leave those benches unchanged; accuracy still uses
        every available bench player.
      </p>
    )}
  </>
);

// --- helpers ---

const columnLabel = (column: BenchColumn, past: boolean) =>
  past && column.key === BENCH_CANDIDATE.key
    ? 'Candidate (carries only; wet/referee absent)'
    : column.label;

const pickStats = (rounds: FormulaRound[], key: string, from: number) =>
  getPickStats(
    rounds
      .filter(({ round }) => round >= from)
      .map(({ predictions, picks }) => ({
        predictions: predictions[BENCH_REFERENCE.key] ?? [],
        pick: picks[key] ?? null,
      })),
  );

const show = (value: number | null, digits: number) =>
  value === null ? '-' : formatDifference(value, digits);
