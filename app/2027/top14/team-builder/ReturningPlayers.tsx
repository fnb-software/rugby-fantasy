import {
  BREAK_ROUNDS,
  getBreak,
  isEarlyRound,
  MIN_BREAK_PRICE,
  MIN_EARLY_PRICE,
  type Break,
} from './backAfterBreak';
import { useShortlistRow, type ShortlistProps } from './shortlistRows';
import { StarterTable, SupersubTable } from './ShortlistTables';

// Teamsheet players the shortlists can miss for lack of a recent record. Shows
// nothing when there is none.
const ReturningPlayers = (
  props: ShortlistProps & {
    // those the owner filter and the exclusions allow
    availablePlayers: any[];
    // the whole snapshot by id: the players stop before the round
    histories: Map<number, any>;
  },
) => {
  const { availablePlayers, histories, round, checkSupersub } = props;
  const toRow = useShortlistRow(props);
  const early = isEarlyRound(round);

  const breaks = new Map<number, Break>();
  for (const player of availablePlayers) {
    if (!player.isTeamsheetStarter && !player.isTeamsheetSub) continue;
    const found = getBreak(histories.get(player.id) ?? player, round);
    if (found) breaks.set(player.id, found);
  }
  if (!breaks.size) return null;

  // dearest first
  const returning = availablePlayers
    .filter((p) => breaks.has(p.id))
    .sort((a, b) => breaks.get(b.id)!.price - breaks.get(a.id)!.price);
  const starters = returning
    .filter((p) => p.isTeamsheetStarter)
    .map((p) => toRow(p, 'starter'));
  const bench = returning
    .filter((p) => !p.isTeamsheetStarter)
    .map((p) => ({ ...toRow(p, 'sub'), checks: checkSupersub(p) }));

  const note = (player: any) => (
    <div className="text-violet-700">
      {describeBreak(breaks.get(player.id)!)}
    </div>
  );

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
          <StarterTable {...props} rows={starters} note={note} />
        </div>
      )}
      {bench.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Bench</h3>
          <SupersubTable {...props} rows={bench} note={note} />
        </div>
      )}
    </section>
  );
};

const describeBreak = ({ price, lastRound }: Break): string =>
  lastRound === undefined
    ? `~${price.toFixed(1)}, no game yet`
    : `${price.toFixed(1)}, last played round ${lastRound}`;

export default ReturningPlayers;
