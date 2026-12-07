import {
  BREAK_ROUNDS,
  isEarlyRound,
  MIN_BREAK_PRICE,
  MIN_EARLY_PRICE,
} from './backAfterBreak';
import { useShortlistRow, type ShortlistProps } from './shortlistRows';
import { StarterTable, SupersubTable } from './ShortlistTables';

// Teamsheet players the shortlists can miss for lack of a recent record. Shows
// nothing when there is none.
const ReturningPlayers = (
  props: ShortlistProps & {
    // those the owner filter and the exclusions allow
    availablePlayers: any[];
  },
) => {
  const { availablePlayers, breaks, round, checkSupersub } = props;
  const toRow = useShortlistRow(props);
  const early = isEarlyRound(round);

  // dearest first
  const returning = availablePlayers
    .filter(
      (p) => breaks.has(p.id) && (p.isTeamsheetStarter || p.isTeamsheetSub),
    )
    .sort((a, b) => breaks.get(b.id)!.price - breaks.get(a.id)!.price);
  if (!returning.length) return null;
  const starters = returning
    .filter((p) => p.isTeamsheetStarter)
    .map((p) => toRow(p, 'starter'));
  const bench = returning
    .filter((p) => !p.isTeamsheetStarter)
    .map((p) => ({ ...toRow(p, 'sub'), checks: checkSupersub(p) }));

  return (
    <section className="flex flex-col gap-2 rounded border border-violet-200 bg-violet-50 p-2 text-xs">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h2 className="text-base font-bold">
          {early ? 'Expensive players, not seen yet' : 'Back after a break'}
        </h2>
        <span className="text-slate-500">
          {early
            ? `Priced ${MIN_EARLY_PRICE} or more with no game yet.`
            : `Priced ${MIN_BREAK_PRICE} or more and no game in the last ${BREAK_ROUNDS} rounds.`}{' '}
          ~ marks an estimated opening price. A reminder: their scores rest on
          little or old record.
        </span>
      </div>
      {starters.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Starters</h3>
          <StarterTable {...props} rows={starters} />
        </div>
      )}
      {bench.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Bench</h3>
          <SupersubTable {...props} rows={bench} />
        </div>
      )}
    </section>
  );
};

export default ReturningPlayers;
