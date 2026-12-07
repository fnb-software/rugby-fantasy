import { POSITION_LABELS } from '../statsUtil';
import {
  getPositionShortlist,
  getShortlistSize,
  getSlotCount,
  POSITION_ORDER,
} from './positionRanks';
import { useShortlistRow, type ShortlistProps } from './shortlistRows';
import { StarterTable } from './ShortlistTables';

// The best teamsheet starters of each position, as many as its slots need: 5 for
// one slot, 8 for two, 10 for three. Information only. The backtest found the
// position's best scorers outside such a list a third of the time or more: the
// top scorer of a round is mostly luck.
const PositionShortlists = (
  props: ShortlistProps & {
    // those the owner filter and the exclusions allow
    availablePlayers: any[];
    // in the squad, highlighted
    selectedIds: (number | null)[];
  },
) => {
  const { availablePlayers, selectedIds } = props;
  const toRow = useShortlistRow(props);
  return (
    <details className="rounded border border-slate-200 p-2 text-xs">
      <summary className="cursor-pointer text-base font-bold">
        Shortlist by position
      </summary>
      <p className="mt-1 text-slate-500">
        Teamsheet starters by expected points: the top 5 for a position with one
        slot, 8 with two, 10 with three. In the squad: highlighted. The columns
        are those of the captain list, with scores before any multiplier. The
        checks are to judge by, not a ranking: none beat the expected points
        consistently in the backtest.
      </p>
      <div className="mt-2 flex flex-col gap-4">
        {POSITION_ORDER.map((position) => {
          const slots = getSlotCount(position);
          const list = getPositionShortlist(availablePlayers, position);
          return (
            <div key={position}>
              <h3 className="mb-1 text-sm font-bold">
                {POSITION_LABELS[position]}{' '}
                <span className="text-xs font-normal text-slate-500">
                  {slots} {slots === 1 ? 'slot' : 'slots'}, top{' '}
                  {getShortlistSize(slots)}
                </span>
              </h3>
              {list.length ? (
                <StarterTable
                  {...props}
                  rows={list.map((p) => toRow(p, 'starter'))}
                  highlightIds={selectedIds}
                />
              ) : (
                <p className="text-slate-500">No starter on a teamsheet</p>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
};

export default PositionShortlists;
