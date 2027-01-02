"use client";
import { Fragment, useMemo } from "react";
import type { Match, Prediction } from "./backtest";
import { GapCell } from "./AccuracyCells";
import Explanation from "./Explanation";
import { keepFor } from "./ExperimentAccuracy";
import {
  CHANGES,
  COLUMNS,
  compareAccuracy,
  comparePoints,
  COMPARISON_STARTS,
  getChange,
  getComparisonRound,
  getMissingRounds,
  getPointsRange,
  MIN_RANGE_ROUNDS,
  RESAMPLES,
  STARTERS,
  type ComparisonRound,
} from "./formulaComparison";
import { PLAIN, predictVariant, REFERENCE } from "./experiments";
import { LAST_SEASON } from "./lastSeason";
import { getPastHost, onSource, type Source } from "./marginSources";
import {
  experimentColumn,
  type ResultsCache,
  type RoundStatus,
} from "./savedResults";
import TableScroll, { COLUMN_GROUP, REFERENCE_COLUMN } from "./TableScroll";
import { formatDifference, POINTS_DIGITS } from "./tone";
import { getPlayedBackModel } from "./unitStrength";
import type { PastSeason } from "./ParameterSections";
import { getVenueModel } from "../../team-builder/venueModifier";

// the decimals of a correlation and of its gain: the gains are thousandths
const DIGITS = 3;

export const THIS_SEASON = "2026/27";

// "Team builder" against "Plain", one section per ticked margin source
const FormulaComparisonSections = ({
  players,
  fixtures,
  sources,
  rounds,
  wetClubs,
  refereeClubs,
  recentMinutes,
  statuses,
  cache,
  past,
}: {
  players: Parameters<typeof predictVariant>[0]["players"];
  fixtures: Record<number, Match[]>;
  sources: Source[];
  // every round that can be tested
  rounds: number[];
  wetClubs: Record<number, string[]>;
  refereeClubs: Record<number, string[]>;
  recentMinutes: Record<number, Record<number, number>>;
  statuses: Record<number, RoundStatus>;
  // read at each render: a run adds to it and re-renders the page
  cache: ResultsCache;
  // last season's pairs, once shown
  past: PastSeason["measured"] | undefined;
}) => {
  // takes a few seconds, so its inputs must keep their identity
  const perSource = useMemo(
    () =>
      sources.map((source) => {
        const measured = rounds
          .filter(
            (round) =>
              round >= COMPARISON_STARTS[0]! &&
              source.clubMargins[String(round)],
          )
          .map((round) => {
            const venueModel = getVenueModel(players, fixtures, round);
            const backModel = getPlayedBackModel(players, fixtures, round);
            return getComparisonRound(round, (variant): Prediction[] =>
              predictVariant({
                players,
                matches: fixtures[round] ?? [],
                round,
                margins: source.clubMargins[String(round)]!,
                venueModel,
                backModel,
                variant,
                wetClubs: wetClubs[round],
                refereeClubs: refereeClubs[round],
                recentMinutes: recentMinutes[round],
              }),
            );
          });
        return {
          source,
          measured,
          changes: getChangeRows(measured),
          periods: COMPARISON_STARTS.map((from) => ({
            from,
            accuracy: compareAccuracy(
              measured.filter(({ round }) => round >= from),
            ),
          })),
        };
      }),
    [players, fixtures, sources, rounds, wetClubs, refereeClubs, recentMinutes],
  );
  const pastRounds = useMemo(
    () =>
      past?.rounds.map((round) => ({
        round,
        pairs: Object.fromEntries(
          COLUMNS.flatMap(({ key }) => {
            const pairs = past.pairs[round]?.[`${STARTERS.key}:${key}`];
            return pairs ? [[key, pairs]] : [];
          }),
        ),
      })),
    [past],
  );
  const pastFigures = useMemo(
    () =>
      pastRounds && {
        accuracy: compareAccuracy(pastRounds),
        changes: getChangeRows(pastRounds),
      },
    [pastRounds],
  );
  // last season is shown once, as in the parameter tables
  const pastHost = getPastHost(sources);

  return (
    <>
      {perSource.map(({ source, measured, changes, periods }) => {
        const own = source.key === pastHost;
        const points = (from: number) =>
          comparePoints(
            measured
              .filter(({ round }) => round >= from)
              .map(({ round }) => {
                const saved = (variant: typeof REFERENCE) =>
                  cache.getSaved(
                    round,
                    onSource(experimentColumn(variant), source.key),
                  );
                return {
                  round,
                  builder: saved(REFERENCE),
                  plain: saved(PLAIN),
                };
              }),
          );
        const missing = getMissingRounds(
          measured.map(({ round }) => round),
          statuses,
        );
        return (
          <section key={source.key} className="flex flex-col gap-2 items-start">
            <h2 className="font-bold">
              Team builder against Plain{source.suffix}
            </h2>
            <Explanation
              why="Each of the formula's modifiers is too small to prove on its own, so the formula is judged as a whole: look here every few rounds. Nothing here changes it."
              read={[
                `"Team builder" is the starters' formula and "Plain" the price pull alone, both with ${source.margins} and the same bench. Accuracy is measured on all starters, the same ones for both.`,
                `"Correlation" says how well the predictions order the players (higher is better), "Error" is the average gap in points (lower is better). "Gain" is Team builder's correlation minus Plain's, with its 95% and 99% ranges from resampling whole rounds (${RESAMPLES} times). A range wholly above zero is hard to put down to luck; one that crosses zero is not settled. A gain or a points difference is green or red when its whole 95% range is on one side of zero.`,
                '"Points a round" is the real score of each round\'s solved team, supersub and captain bonus not counted, over the rounds solved for both. "Without the best round" leaves out the highest round of that row: of the column\'s points, or of the difference.',
                'Points are read from saved scores only: this section solves nothing. "Run experiments" always solves "Team builder" and "Plain", from "From round" on. A round whose score may not be saved (see the notes under "Starters") stays "not solved".',
                `This table does not follow "From round". Round ${COMPARISON_STARTS[0]} on includes the rounds the formula was chosen on, so its gain is probably flattering; round ${COMPARISON_STARTS[1]} on is the review rounds. There is no range under ${MIN_RANGE_ROUNDS} rounds.`,
                `${LAST_SEASON}, once shown, is accuracy only, on line-up price margins, and never pooled with this season. It has no data for wet, referee and rest: "Team builder" is its formula without wet and referee there.`,
                '"One change at a time" is "Team builder" without one of its modifiers, or with one it leaves out (a setting a modifier already has takes its place). "Against Team builder" is its correlation minus the formula\'s: above zero, the change ranks better.',
              ]}
            />
            <MissingInputNotes missing={missing} />
            <TableScroll>
              <table className="text-right">
                <thead>
                  <tr>
                    <th className="text-left">Formula</th>
                    <th>Correlation</th>
                    <th>Gain, 95% range</th>
                    <th>99% range</th>
                    <th>Error</th>
                    <th className={COLUMN_GROUP}>Points a round</th>
                    <th>Without the best round</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map(({ from, accuracy }) => (
                    <PeriodRows
                      key={from}
                      title={`${THIS_SEASON}, from round ${from}`}
                      accuracy={accuracy}
                      points={points(from)}
                    />
                  ))}
                  {own &&
                    (pastFigures ? (
                      <PeriodRows
                        title={`${LAST_SEASON} (line-up price margins; no wet, referee or rest data)`}
                        accuracy={pastFigures.accuracy}
                      />
                    ) : (
                      <tr>
                        <td className="text-left" colSpan={7}>
                          {LAST_SEASON}: not shown, press &quot;Show{" "}
                          {LAST_SEASON}&quot; above
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </TableScroll>
            <h3 className="font-bold">One change at a time{source.suffix}</h3>
            <ChangeTable
              seasons={[
                {
                  title: `${THIS_SEASON}, from round ${COMPARISON_STARTS[0]}`,
                  rows: changes,
                },
                ...(own && pastFigures
                  ? [{ title: LAST_SEASON, rows: pastFigures.changes }]
                  : []),
              ]}
            />
          </section>
        );
      })}
    </>
  );
};

export default FormulaComparisonSections;

// --- helpers ---

// The rounds whose saved weather or referees are not all there
export const MissingInputNotes = ({
  missing,
}: {
  missing: ReturnType<typeof getMissingRounds>;
}) =>
  (missing.weather.length > 0 || missing.referees.length > 0) && (
    <div role="status" className="max-w-2xl text-amber-800">
      {missing.weather.length > 0 && (
        <p>
          Observed weather is missing for round {missing.weather.join(", ")}: a
          match without saved weather counts as dry there.
        </p>
      )}
      {missing.referees.length > 0 && (
        <p>
          Referees are missing for round {missing.referees.join(", ")}: a match
          without one counts as another referee&apos;s there.
        </p>
      )}
    </div>
  );

// A formula's correlation and error, under "Correlation" to "Error"
export const FormulaCells = ({
  accuracy: { correlation, error },
}: {
  accuracy: NonNullable<ReturnType<typeof compareAccuracy>>["left"];
}) => (
  <>
    <td>{correlation?.toFixed(DIGITS) ?? "-"}</td>
    <td></td>
    <td></td>
    <td>{error.toFixed(2)}</td>
  </>
);

// One formula minus the other, under the same headings
export const GainCells = ({
  comparison: { left, right, gain, ranges },
}: {
  comparison: NonNullable<ReturnType<typeof compareAccuracy>>;
}) => (
  <>
    <td></td>
    {ranges ? (
      <>
        <GapCell gap={ranges} digits={DIGITS} />
        <td>
          [{formatDifference(ranges.wide.low, DIGITS)},{" "}
          {formatDifference(ranges.wide.high, DIGITS)}]
        </td>
      </>
    ) : (
      <>
        <td>{show(gain, DIGITS)}</td>
        <td>-</td>
      </>
    )}
    <td>{formatDifference(left.error - right.error, 2)}</td>
  </>
);

// A period's rows: each formula, then the difference. No points for last season.
const PeriodRows = ({
  title,
  accuracy,
  points,
}: {
  title: string;
  accuracy: ReturnType<typeof compareAccuracy>;
  points?: ReturnType<typeof comparePoints>;
}) => {
  const count = accuracy?.rounds.length ?? 0;
  const heading = (
    <tr className="font-bold">
      <td className="text-left" colSpan={7}>
        {title}:{" "}
        {accuracy
          ? `${count} ${count === 1 ? "round" : "rounds"}`
          : "no round yet"}
        {accuracy && points && `, points solved for ${points.solved}`}
        {accuracy && points && (
          <span className="font-normal text-gray-600">
            {getUnsolvedNote(points.unsolved)}
          </span>
        )}
      </td>
    </tr>
  );
  if (!accuracy) return heading;
  const pointCells = (column: "builder" | "plain") => {
    if (!points) return <NoPoints />;
    const own = points[column];
    return (
      <>
        <td className={COLUMN_GROUP}>
          {own ? own.average.toFixed(POINTS_DIGITS) : "not solved"}
        </td>
        <td>
          {own ? own.withoutBest?.toFixed(POINTS_DIGITS) ?? "-" : "not solved"}
        </td>
      </>
    );
  };
  const difference = points?.difference;
  // kept by its rounds' differences, as resampling them at each render is slow
  const range =
    points &&
    keepFor(accuracy, points.differences.join(), () =>
      getPointsRange(points.differences),
    );
  return (
    <>
      {heading}
      {(["builder", "plain"] as const).map((column) => {
        const own = column === "builder" ? accuracy.left : accuracy.right;
        return (
          <tr key={column}>
            <td
              className={`text-left ${
                column === "builder" ? REFERENCE_COLUMN : ""
              }`}
            >
              {column === "builder" ? REFERENCE.label : "Plain"}
            </td>
            <FormulaCells accuracy={own} />
            {pointCells(column)}
          </tr>
        );
      })}
      <tr>
        <td className="text-left">Team builder minus Plain</td>
        <GainCells comparison={accuracy} />
        {!points ? (
          <NoPoints />
        ) : !difference ? (
          <>
            <td className={COLUMN_GROUP}>not solved</td>
            <td>not solved</td>
          </>
        ) : (
          <>
            {range ? (
              <GapCell
                gap={range}
                digits={POINTS_DIGITS}
                className={COLUMN_GROUP}
              />
            ) : (
              <td className={COLUMN_GROUP}>
                {show(difference.average, POINTS_DIGITS)}
              </td>
            )}
            <td>{show(difference.withoutBest, POINTS_DIGITS)}</td>
          </>
        )}
      </tr>
    </>
  );
};

const NoPoints = () => (
  <>
    <td className={COLUMN_GROUP}>-</td>
    <td>-</td>
  </>
);

type ChangeRow = {
  label: string;
  key: string;
  value: ReturnType<typeof getChange>;
  // the formula the other rows change
  reference?: boolean;
  // why a season has no value
  reason?: string;
};

// A formula with one change a row, each season's accuracy beside the other
export const ChangeTable = ({
  seasons,
  reference = REFERENCE.label,
}: {
  seasons: { title: string; rows: ChangeRow[] }[];
  reference?: string;
}) => (
  <TableScroll>
    <table className="text-right">
      <thead>
        <tr>
          <th></th>
          {seasons.map(({ title }) => (
            <th key={title} className={COLUMN_GROUP} colSpan={3}>
              {title}
            </th>
          ))}
        </tr>
        <tr>
          {/* no rowSpan: "Copy results" would shift the columns */}
          <th className="text-left">Change</th>
          {seasons.map(({ title }) => (
            <Fragment key={title}>
              <th className={COLUMN_GROUP}>Correlation</th>
              <th>Against {reference}</th>
              <th>Error</th>
            </Fragment>
          ))}
        </tr>
      </thead>
      <tbody>
        {seasons[0]!.rows.map(({ label, key, reference: first }, row) => (
          <tr key={key}>
            <td
              className={`text-left ${
                first ? REFERENCE_COLUMN : ""
              }`}
            >
              {label}
            </td>
            {seasons.map(({ title, rows }) => {
              const { value, reason } = rows[row]!;
              return (
                <Fragment key={title}>
                  {value ? (
                    <>
                      <td className={COLUMN_GROUP}>
                        {value.correlation?.toFixed(DIGITS) ?? "-"}
                      </td>
                      <td>
                        {first ? "-" : show(value.gain, DIGITS)}
                      </td>
                      <td>{value.error.toFixed(2)}</td>
                    </>
                  ) : (
                    <td className={COLUMN_GROUP} colSpan={3}>
                      Not available{reason && `: ${reason}`}
                    </td>
                  )}
                </Fragment>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  </TableScroll>
);

const getChangeRows = (rounds: ComparisonRound[]) =>
  [{ label: REFERENCE.label, variant: REFERENCE }, ...CHANGES].map(
    ({ label, variant: { key } }) => ({
      label,
      key,
      value: getChange(rounds, key),
      reference: key === REFERENCE.key,
    }),
  );

// the rounds left out of the points, by the column that lacks them
const getUnsolvedNote = ({
  builder,
  plain,
}: ReturnType<typeof comparePoints>["unsolved"]) =>
  [
    { label: REFERENCE.label, rounds: builder },
    { label: "Plain", rounds: plain },
  ]
    .filter(({ rounds }) => rounds.length)
    .map(
      ({ label, rounds }) =>
        `; ${label} not solved for round ${rounds.join(", ")}`,
    )
    .join("");

const show = (value: number | null, digits: number) =>
  value === null ? "-" : formatDifference(value, digits);
