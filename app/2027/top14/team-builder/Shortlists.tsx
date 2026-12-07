import { useState } from 'react';
import { PRIOR_MINUTES } from './shortlist';
import { useShortlistRow, type ShortlistProps } from './shortlistRows';
import { StarterTable, SupersubTable } from './ShortlistTables';
import { SupersubGuide } from './SupersubChips';
import {
  MIN_PASSES,
  orderSupersubs,
  type SupersubOrder,
} from './supersubChecks';

const SUPERSUB_COUNT = 10;
const CAPTAIN_COUNT = 5;
// bench players listed for their price-pulled score, whatever their rank
const PRICE_COUNT = 3;

const ORDERS: { key: SupersubOrder; label: string }[] = [
  { key: 'current', label: 'Current' },
  { key: 'checklist', label: 'Checklist' },
];

const Shortlists = (
  props: ShortlistProps & {
    // those the owner filter allows
    availablePlayers: any[];
    excludedStarterIds: number[];
    excludedSubIds: number[];
  },
) => {
  const {
    availablePlayers,
    checkSupersub,
    excludedStarterIds,
    excludedSubIds,
  } = props;
  const [order, setOrder] = useState<SupersubOrder>('current');
  const toRow = useShortlistRow(props);

  const bench = availablePlayers
    .filter((p) => p.isTeamsheetSub && !excludedSubIds.includes(p.id))
    .map((p) => ({ ...toRow(p, 'sub'), checks: checkSupersub(p) }));
  const topPriced = new Set<number>(
    bench
      .filter((row) => row.player.subWithPrice !== undefined)
      .sort((a, b) => b.player.subWithPrice - a.player.subWithPrice)
      .slice(0, PRICE_COUNT)
      .map((row) => row.player.id),
  );
  const supersubs = orderSupersubs(
    bench,
    order,
    SUPERSUB_COUNT,
    (row) => row.typed || topPriced.has(row.player.id),
  );
  const starters = availablePlayers
    .filter((p) => p.isTeamsheetStarter && !excludedStarterIds.includes(p.id))
    .map((p) => toRow(p, 'starter'))
    .sort((a, b) => b.current - a.current);
  const topPlain = new Set(
    [...starters].sort((a, b) => b.plain - a.plain).slice(0, CAPTAIN_COUNT),
  );
  // the best by either projection; typed minutes keep a player listed, so
  // they can be changed back
  const captains = starters.filter(
    (row, i) => i < CAPTAIN_COUNT || topPlain.has(row) || row.typed,
  );

  return (
    <div className="flex flex-col gap-6 text-xs">
      <section id="supersub" className="scroll-mt-16">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-base font-bold">Supersub</h2>
          <span className="text-slate-500">
            Teamsheet bench. Scores are before the ×3. Minutes you type also go
            to the solver, and are kept in this browser for this round.
          </span>
          <span className="flex items-center gap-1">
            Order by
            {ORDERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={order === key}
                onClick={() => setOrder(key)}
                className={`rounded px-2 py-0.5 ${
                  order === key
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-200 hover:bg-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </span>
        </div>
        <details className="my-2 max-w-3xl text-slate-600">
          <summary className="cursor-pointer text-blue-700">
            How to read this
          </summary>
          <div className="mt-1 flex flex-col gap-1">
            <p>
              The first {SUPERSUB_COUNT} in the chosen order, plus anyone who
              passes {MIN_PASSES} or more of the four main checks (green rows:
              all valid choices). Back row only breaks ties.
              &quot;Checklist&quot; order puts the most checks passed first.
            </p>
            <p>
              &quot;With price&quot; pulls the bench average toward what the
              price implies for a bench player of that position, counted as 5
              matches. The best {PRICE_COUNT} by it are always listed, marked $.
              It predicted bench players better over two seasons, but has not
              been shown to pick a better supersub. The solver does not use it.
            </p>
            <p>
              &quot;By rate&quot; is points per minute from starts and bench
              games (with {PRIOR_MINUTES} typical minutes mixed in) over the
              expected minutes, plus team points. It did not pick better than
              the plain projection in backtests, so it does not order the list.
              &quot;Blended&quot; only uses bench games. &quot;Current&quot; also
              counts starts, scaled down to bench level, when that filter is on.
              In the latest games, grey is a start, amber a bench
              game, and T counts tries.
            </p>
            <p>
              Typing minutes scales &quot;Current&quot; and &quot;Blended&quot;
              (player and team points alike) by your minutes over the usual
              ones, and works &quot;By rate&quot; and the rate rank over them.
            </p>
            <SupersubGuide />
          </div>
        </details>
        {supersubs.length === 0 ? (
          <p>No candidate on the teamsheets.</p>
        ) : (
          <SupersubTable {...props} rows={supersubs} topPriced={topPriced} />
        )}
      </section>

      <section id="captain" className="scroll-mt-16">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-4">
          <h2 className="text-base font-bold">Captain</h2>
          <span className="text-slate-500">
            Teamsheet starters, ordered by current: the first {CAPTAIN_COUNT},
            plus the first {CAPTAIN_COUNT} by plain. Plain leaves out the home,
            price, thin record and shirt adjustments; where the two disagree, make the
            call yourself. Scores are before the ×2. Minutes you type also go to
            the solver, and are kept in this browser for this round.
          </span>
        </div>
        {captains.length === 0 ? (
          <p>No candidate on the teamsheets.</p>
        ) : (
          <StarterTable {...props} rows={captains} />
        )}
      </section>
    </div>
  );
};

export default Shortlists;
