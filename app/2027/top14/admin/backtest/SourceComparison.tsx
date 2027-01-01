'use client';
import type { Measured } from './ExperimentAccuracy';
import { compareSources, type Source, type SourceKey } from './marginSources';
import TableScroll from './TableScroll';

// The team builder itself under each ticked margin source
const SourceComparison = ({
  sources,
  solved,
  measured,
  group,
  groupLabel,
}: {
  sources: Source[];
  // the last run's scores
  solved: Parameters<typeof compareSources>[0]['solved'];
  measured: Partial<Record<SourceKey, Measured>>;
  group: string;
  groupLabel: string;
}) => {
  const { solvedRounds, measuredRounds, figures } = compareSources({
    keys: sources.map(({ key }) => key),
    solved,
    measured,
    group,
  });
  return (
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Team builder by margin source</h2>
      <p className="max-w-2xl text-gray-600">
        From the last &quot;Run experiments&quot; and &quot;Measure
        accuracy&quot;, each over the rounds every ticked source has.
      </p>
      <TableScroll>
        <table className="text-right">
          <thead>
            <tr>
              <th className="text-left">Margins</th>
              <th className="pl-4">
                Solved points a round
                {solvedRounds.length > 0 &&
                  `, rounds ${solvedRounds.join(', ')}`}
              </th>
              <th className="pl-4">
                Error · correlation on {groupLabel.toLowerCase()}
                {measuredRounds.length > 0 &&
                  `, rounds ${measuredRounds.join(', ')}`}
              </th>
            </tr>
          </thead>
          <tbody>
            {figures.map(({ key, points, accuracy }) => (
              <tr key={key}>
                <td className="text-left">
                  {sources.find((source) => source.key === key)!.label}
                </td>
                <td className="pl-4">{points?.toFixed(1) ?? '-'}</td>
                <td className="pl-4">
                  {accuracy
                    ? `${accuracy.meanAbsError.toFixed(1)} · ${accuracy.correlation?.toFixed(2) ?? '-'}`
                    : '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
};

export default SourceComparison;
