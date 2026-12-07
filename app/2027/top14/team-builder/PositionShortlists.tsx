import MarginBadge from '../MarginBadge';
import ActualResult from './ActualResult';
import { StarterChips } from './StarterChips';
import { getStarterChecks } from './starterChecks';
import { POSITION_LABELS } from '../statsUtil';
import {
  getPositionShortlist,
  getShortlistSize,
  getSlotCount,
  POSITION_ORDER,
} from './positionRanks';

// The best teamsheet starters of each position, as many as its slots need: 5 for
// one slot, 8 for two, 10 for three. Information only. The backtest found the
// position's best scorers outside such a list a third of the time or more: the
// top scorer of a round is mostly luck.
const PositionShortlists = ({
  players,
  margins,
  selectedIds,
  round,
  showActual,
}: {
  // those the owner filter and the exclusions allow
  players: any[];
  margins: Record<string, number>;
  // in the squad, highlighted
  selectedIds: (number | null)[];
  // the round being picked
  round: number;
  // the round has stats
  showActual: boolean;
}) => (
  <details className="rounded border border-slate-200 p-2">
    <summary className="cursor-pointer text-base font-bold">
      Shortlist by position
    </summary>
    <p className="mt-1 text-xs text-slate-500">
      Teamsheet starters by expected points: the top 5 for a position with one
      slot, 8 with two, 10 with three. In the squad: highlighted. The chips are
      checks to judge by, not a ranking: none beat the expected points
      consistently in the backtest.
      {showActual && ' After the expected points: real points and minutes.'}
    </p>
    <div className="mt-2 flex flex-wrap gap-6">
      {POSITION_ORDER.map((position) => {
        const slots = getSlotCount(position);
        const list = getPositionShortlist(players, position);
        return (
          <div key={position}>
            <h3 className="font-bold">
              {POSITION_LABELS[position]}{' '}
              <span className="text-xs font-normal text-slate-500">
                {slots} {slots === 1 ? 'slot' : 'slots'}, top{' '}
                {getShortlistSize(slots)}
              </span>
            </h3>
            <table className="[&_td]:py-0.5 [&_tbody_tr]:border-t [&_tbody_tr]:border-slate-100">
              <tbody>
                {list.map((p, i) => (
                  <tr
                    key={p.id}
                    className={selectedIds.includes(p.id) ? 'bg-yellow-100' : ''}
                  >
                    <td className="pr-2 text-slate-500">{i + 1}</td>
                    <td className="pr-4">{p.nom}</td>
                    <td className="pr-4">{p.trgclub}</td>
                    <td className="pr-3 text-xs">
                      <MarginBadge margin={margins[p.club]} />
                    </td>
                    <td className="pr-3 text-right">
                      {p.expectedStarterPoints.toFixed(1)}
                    </td>
                    {showActual && (
                      <td className="pr-3 text-xs">
                        <ActualResult actual={p.actual} />
                      </td>
                    )}
                    <td>
                      <StarterChips
                        checks={getStarterChecks({
                          player: p,
                          margin: margins[p.club],
                          round,
                        })}
                      />
                    </td>
                  </tr>
                ))}
                {!list.length && (
                  <tr>
                    <td className="text-slate-500">No starter on a teamsheet</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  </details>
);

export default PositionShortlists;
