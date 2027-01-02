'use client';
import { Fragment } from 'react';
import type { Match, Prediction } from './backtest';
import Explanation from './Explanation';
import {
  BENCH_CANDIDATE,
  BENCH_PLAIN,
  BENCH_REFERENCE,
} from './benchExperiments';
import {
  BENCH_COMPARISON_STARTS,
  getMissingLineupRounds,
  type BenchFormulaFigures,
} from './benchFormulaComparison';
import {
  getMissingRounds,
  MIN_RANGE_ROUNDS,
  RESAMPLES,
} from './formulaComparison';
import {
  ChangeTable,
  FormulaCells,
  GainCells,
  MissingInputNotes,
  THIS_SEASON,
} from './FormulaComparisonSection';
import { LAST_SEASON, type SeasonInputs } from './lastSeason';
import type { Source } from './marginSources';
import { getPickStats, type Pick } from './picks';
import type { Lineups } from './shirtNumbers';
import type { RoundStatus } from './savedResults';
import TableScroll from './TableScroll';

type FormulaRound = {
  round: number;
  predictions: Record<string, Prediction[]>;
  picks: Record<string, Pick | null>;
};

const PAST_CANDIDATE = 'Candidate (carries only; wet/referee absent)';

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
  const past =
    showPast && pastRounds && pastFigures && pastInputs
      ? { rounds: pastRounds, figures: pastFigures, inputs: pastInputs }
      : undefined;
  const missingLineups = getMissingLineupRounds(
    figures.rounds,
    fixtures,
    lineups,
  );
  const pastMissingLineups = past
    ? getMissingLineupRounds(
        past.figures.rounds,
        past.inputs.fixtures,
        past.inputs.lineups,
      )
    : [];
  const first = BENCH_COMPARISON_STARTS[0];
  return (
    <section className="flex flex-col gap-2 items-start w-full">
      <h2 className="font-bold">Bench: formula comparison{source.suffix}</h2>
      <Explanation
        why="The bench formula is judged as a whole on all bench players, with Plain, the price pull alone, as the fixed baseline. Review manually in the same order as the starters' guide; this is information only and changes no live score, shortlist order, solver input or saved team."
        read={[
          `"Team builder" has the four bench parameters (price pull, half-try cap, thin records and bench starts). "Plain" is the price pull alone. "Candidate" is the backtest-only Team builder plus carries, wet and referee; it is not adopted by the team builder. ${THIS_SEASON} uses ${source.margins}.`,
          `Bench follows the starters' full three-step review every four rounds on its own formula and all bench players: 1. Compare Team builder with Plain only on review rounds (round ${BENCH_CANDIDATE.reviewRound} on for first formulas; later formulas only on rounds played after it was chosen): before 8 review rounds (after round 17), Plain at least as accurate means warn and inspect losing modifiers but change nothing; with 8 or more (after round 21), Plain at least as accurate means return to Plain. 2. Build from Team builder: add the most helpful modifier that improves average accuracy both this season and on rounds since the idea, recheck overlaps, and once there are 8 review rounds remove one when both this season and review rounds are at least as accurate without it; "Not proven alone" is not a removal reason. 3. Bench adoption is accuracy-only, with no points-a-round gate: adopt only if accuracy beats Team builder with the whole 99% range above zero this season from round ${first}; otherwise stay. A clear ${LAST_SEASON} gain can save a close parameter but never lowers the 99% gate to 95%. Do not wait for new rounds because steps 1/2 can undo the candidate.`,
          `Accuracy uses the same full, unfiltered bench population for every formula. Correlation is higher when it orders players like the results; error is the average absolute gap in points. A gain is the first formula minus the second, with 95% and 99% ranges from resampling whole rounds (${RESAMPLES} times): green or red when the whole 95% range is on one side of zero. Ranges appear from ${MIN_RANGE_ROUNDS} rounds only.`,
          `The periods start at round ${first} and, for ${THIS_SEASON}, at round ${BENCH_CANDIDATE.reviewRound}, the candidate's first review round. They do not follow "From round" or "Accuracy on". ${THIS_SEASON} from round ${first} includes the rounds used to find the ideas.`,
          `"One change at a time" is from round ${first}. One table changes Team builder: without one of its four parameters, or with one of the candidate's additions. The other takes one of the candidate's seven parts out of it. "Against" is the changed row's correlation minus that of the table's first row: below zero on a "Without" row, the part helps.`,
          'Supersub points use the game weights (three for a bench appearance, half for a start). Top 10 uses the pick\'s actual rank among the full round\'s bench scorers, with ties. Both are information only: one pick a round is mostly luck.',
          `Bench adoption uses accuracy only, with no points-a-round gate: one supersub pick's points are information, not a decision. Because substitution rules changed, a clear ${LAST_SEASON} gain counts less: it can save a close parameter but does not lower the 99% requirement to 95%. The supersub follows the bench formula: shirts 18–20 and the checklist are eligibility hints, followed by points and full-bench top-10 finishes, and all stay hints. Last season can only help: a poor result or missing data (wet, referee, rest) never counts against a modifier; an omitted modifier stays in the backtest for a later review.`,
          `${LAST_SEASON} is never pooled with this season. It is replayed on line-up price margins, under different substitution rules, and has no wet or referee data: its candidate uses carries only, and a row that adds or takes out wet or referee is "Not available" rather than a measured zero.`,
        ]}
      />
      <MissingInputNotes
        missing={getMissingRounds(figures.rounds, statuses)}
      />
      <LineupNote season={THIS_SEASON} rounds={missingLineups} />
      {past && (
        <p role="status" className="max-w-2xl text-amber-800">
          {LAST_SEASON} weather and referees are missing for round{' '}
          {past.figures.rounds.join(', ')}: both effects are absent, not
          measured zeroes.
        </p>
      )}
      <LineupNote season={LAST_SEASON} rounds={pastMissingLineups} />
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
            {figures.periods.map((period) => (
              <PeriodRows
                key={period.from}
                title={`${THIS_SEASON}, from round ${period.from}`}
                period={period}
                rounds={rounds}
              />
            ))}
            {past?.figures.periods.map((period) => (
              <PeriodRows
                key={`past${period.from}`}
                title={`${LAST_SEASON}, from round ${period.from} (line-up price margins; no wet/referee data; different substitution rules)`}
                period={period}
                rounds={past.rounds}
                candidate={PAST_CANDIDATE}
              />
            ))}
          </tbody>
        </table>
      </TableScroll>
      {figures.changes.map(({ reference, rows }, i) => (
        <section key={reference} className="flex flex-col gap-2 items-start">
          <h2 className="font-semibold">
            Bench: {reference}, one change at a time{source.suffix}
          </h2>
          <ChangeTable
            reference={reference}
            seasons={[
              { title: `${THIS_SEASON}, from round ${first}`, rows },
              ...(past
                ? [
                    {
                      title: `${LAST_SEASON}, from round ${first}${
                        reference === BENCH_CANDIDATE.label
                          ? ' (candidate: carries only)'
                          : ''
                      }`,
                      rows: past.figures.changes[i]!.rows,
                    },
                  ]
                : []),
            ]}
          />
        </section>
      ))}
    </section>
  );
};

export default BenchFormulaComparisonSection;

// --- helpers ---

// A period's rows: each formula, with the supersub it picks, and the gains
const PeriodRows = ({
  title,
  period: { from, builderPlain, candidateBuilder },
  rounds,
  candidate = BENCH_CANDIDATE.label,
}: {
  title: string;
  period: BenchFormulaFigures['periods'][number];
  rounds: FormulaRound[];
  candidate?: string;
}) => {
  const count = builderPlain?.rounds.length ?? 0;
  const heading = (
    <tr className="font-bold">
      <td className="text-left" colSpan={7}>
        {title}: {count} {count === 1 ? 'round' : 'rounds'}
      </td>
    </tr>
  );
  if (!builderPlain || !candidateBuilder) return heading;
  const formulas = [
    {
      column: BENCH_REFERENCE,
      label: BENCH_REFERENCE.label,
      accuracy: builderPlain.left,
    },
    {
      column: BENCH_PLAIN,
      label: BENCH_PLAIN.label,
      accuracy: builderPlain.right,
      gain: { label: 'Team builder minus Plain', comparison: builderPlain },
    },
    {
      column: BENCH_CANDIDATE,
      label: candidate,
      accuracy: candidateBuilder.left,
      gain: {
        label: `${candidate} minus Team builder`,
        comparison: candidateBuilder,
      },
    },
  ];
  return (
    <>
      {heading}
      {formulas.map(({ column, label, accuracy, gain }) => {
        const stats = getPickStats(
          rounds
            .filter(({ round }) => round >= from)
            .map(({ predictions, picks }) => ({
              predictions: predictions[BENCH_REFERENCE.key]!,
              pick: picks[column.key] ?? null,
            })),
        );
        return (
          <Fragment key={column.key}>
            <tr>
              <td className="text-left">{label}</td>
              <FormulaCells accuracy={accuracy} />
              <td>{stats ? stats.points.toFixed(1) : '-'}</td>
              <td>{stats ? `${stats.top10} of ${stats.rounds}` : '-'}</td>
            </tr>
            {gain && (
              <tr>
                <td className="text-left">{gain.label}</td>
                <GainCells comparison={gain.comparison} />
                <td>-</td>
                <td>-</td>
              </tr>
            )}
          </Fragment>
        );
      })}
    </>
  );
};

const LineupNote = ({
  season,
  rounds,
}: {
  season: string;
  rounds: number[];
}) =>
  rounds.length > 0 && (
    <p role="status" className="max-w-2xl text-amber-800">
      {season} lineups are missing for round {rounds.join(', ')}. No formula here
      uses them; the &quot;Bench split&quot; and shirt columns below do.
    </p>
  );
