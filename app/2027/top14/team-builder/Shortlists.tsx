import { useMemo, useState, type ReactNode } from 'react';
import { blendAverage, getTypicalScores } from '../admin/backtest/backtest';
import TableScroll from '../admin/backtest/TableScroll';
import BenchSplitBadge from '../BenchSplitBadge';
import MarginBadge from '../MarginBadge';
import { POSITION_LABELS } from '../statsUtil';
import ActualResult from './ActualResult';
import LatestGames from './LatestGames';
import MinutesInput from './MinutesInput';
import {
  estimatePoints,
  getBaselines,
  getDefaultMinutes,
  getForm,
  PRIOR_MINUTES,
} from './shortlist';
import { CheckChip, PassBadge, SupersubGuide } from './SupersubChips';
import { StarterChips } from './StarterChips';
import { getDryCheck, getStarterChecks } from './starterChecks';
import type { Weather } from '../weather';
import {
  isValidChoice,
  MIN_PASSES,
  MIN_TRY_MINUTES,
  orderSupersubs,
  type SupersubCheck,
  type SupersubOrder,
} from './supersubChecks';

const SUPERSUB_COUNT = 10;
const CAPTAIN_COUNT = 5;
// bench players listed for their price-pulled score, whatever their rank
const PRICE_COUNT = 3;
const BLEND_WEIGHT = 3;

const CHECK_COLUMNS: { key: SupersubCheck['key']; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'margin', label: 'Margin' },
  { key: 'rate', label: 'Rate rank' },
  { key: 'tries', label: 'Tries /80' },
  { key: 'backRow', label: 'Back row' },
];

const ORDERS: { key: SupersubOrder; label: string }[] = [
  { key: 'current', label: 'Current' },
  { key: 'checklist', label: 'Checklist' },
];

type Role = 'starter' | 'sub';

const Shortlists = ({
  round,
  showActual,
  players,
  availablePlayers,
  margins,
  weatherByClub,
  minutes,
  onMinutes,
  checkSupersub,
  selectedSupersubId,
  excludedStarterIds,
  excludedSubIds,
  onSetSupersub,
  onExcludeStarter,
  onExcludeSub,
}: {
  // the round being picked
  round: number;
  // the round has stats
  showActual: boolean;
  // everyone, for position baselines
  players: any[];
  // those the owner filter allows
  availablePlayers: any[];
  margins: Record<string, number>;
  // of each club's match, home or away
  weatherByClub: Record<string, Weather>;
  // typed expected minutes, by `role:id`
  minutes: Record<string, number>;
  onMinutes: (key: string, value: number | undefined) => void;
  checkSupersub: (player: any) => SupersubCheck[];
  selectedSupersubId?: number;
  excludedStarterIds: number[];
  excludedSubIds: number[];
  onSetSupersub: (player: any) => void;
  onExcludeStarter: (player: any) => void;
  onExcludeSub: (player: any) => void;
}) => {
  const [order, setOrder] = useState<SupersubOrder>('current');
  const baselines = useMemo(() => getBaselines(players), [players]);
  const typical = useMemo(
    () => getTypicalScores(players, Infinity),
    [players],
  );

  const toRow = (p: any, role: Role) => {
    const isSub = role === 'sub';
    const baseline = baselines[p.position];
    const form = getForm(p, baseline);
    const count: number = isSub ? p.subCount : p.startCount;
    const defaultMinutes = getDefaultMinutes(p, role, baseline);
    // bench players have none
    const modifiers: number = isSub ? 0 : p.shirtModifier + p.venueModifier;
    // already part of "Blended", so only added to "Current"
    const thin: number = p.thinModifier;
    const estimate = (m: number) =>
      estimatePoints({
        pointsPerMinute: form.pointsPerMinute,
        teamPoints: p.expectedTeamPoints,
        minutes: m,
      }) + modifiers;
    const blended =
      blendAverage({
        average: isSub ? p.subPlayerAverage : p.starterPlayerAverage,
        count,
        typical: typical[`${p.position}:${role}`] ?? 0,
        weight: BLEND_WEIGHT,
      }) +
      (isSub ? p.expectedSubTeamPoints : p.expectedStarterTeamPoints) +
      modifiers;
    const typed = minutes[`${role}:${p.id}`];
    // typed minutes move "current" and "blended" as they do the solver's score
    const factor: number = isSub ? p.subFactor : p.starterFactor;
    const current = isSub
      ? p.subPlayerAverage + p.expectedSubTeamPoints + thin
      : p.starterPlayerAverage +
        p.expectedStarterTeamPoints +
        modifiers +
        thin;
    // "current" without any adjustment
    const plain = isSub
      ? p.subPlayerAverage + p.expectedSubTeamPoints
      : p.starterPlayerAverage + p.expectedStarterTeamPoints;
    return {
      player: p,
      plain: plain * factor,
      defaultPlain: typed === undefined ? undefined : plain,
      form,
      count,
      defaultMinutes,
      typed: typed !== undefined,
      current: current * factor,
      blended: blended * factor,
      estimate: estimate(typed ?? defaultMinutes),
      // set when the minutes were typed over
      defaultEstimate:
        typed === undefined ? undefined : estimate(defaultMinutes),
      defaultCurrent: typed === undefined ? undefined : current,
    };
  };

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

  const inputProps = { minutes, onMinutes };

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
              matches. The best {PRICE_COUNT} by it are always listed, marked
              $. It predicted bench players better over two seasons, but has not
              been shown to pick a better supersub. The solver does not use it.
            </p>
            <p>
              &quot;By rate&quot; is points per minute from starts and bench
              games (with {PRIOR_MINUTES} typical minutes mixed in) over the
              expected minutes, plus team points. It did not pick better than
              the plain projection in backtests, so it does not order the list.
              &quot;Current&quot; and &quot;Blended&quot; only use games in the
              same role. In the latest games, grey is a start, amber a bench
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
          <TableScroll>
            <table className="w-full rounded-lg bg-white">
              <thead className="text-slate-500">
                <tr className="border-b border-slate-200 align-bottom">
                  <th className="px-2 py-1 text-left">Player</th>
                  <th className="px-1" title="Main checks passed, out of four">
                    Passes
                  </th>
                  {CHECK_COLUMNS.map(({ key, label }) => (
                    <th key={key} className="px-1">
                      {label}
                    </th>
                  ))}
                  <th className="px-1" title="Not counted in the passes">
                    Weather
                  </th>
                  <th className="px-1 text-left">Latest games</th>
                  <ScoreHeaders withPrice showActual={showActual} />
                </tr>
              </thead>
              <tbody>
                {supersubs.map((row) => {
                  const selected = row.player.id === selectedSupersubId;
                  const valid = isValidChoice(row.checks);
                  return (
                    <tr
                      key={row.player.id}
                      className={`border-b border-slate-100 ${
                        selected
                          ? 'bg-amber-50 outline outline-2 -outline-offset-2 outline-amber-400'
                          : valid
                          ? 'bg-green-50'
                          : ''
                      }`}
                    >
                      <PlayerCell player={row.player} />
                      <td className="px-1 text-center">
                        <PassBadge checks={row.checks} />
                      </td>
                      {CHECK_COLUMNS.map(({ key }) => {
                        const check = row.checks.find((c) => c.key === key)!;
                        return (
                          <td key={key} className="px-1 text-center">
                            <CheckChip check={check} text={check.value} />
                            {key === 'tries' && <PerEighty form={row.form} />}
                          </td>
                        );
                      })}
                      <td className="px-1 text-center">
                        <StarterChips
                          checks={[
                            getDryCheck(weatherByClub[row.player.club]),
                          ]}
                        />
                      </td>
                      <td className="px-1 py-1">
                        <LatestGames games={row.form.recent} />
                      </td>
                      <MinutesCell role="sub" row={row} {...inputProps} />
                      <ScoreCells
                        row={row}
                        price={{
                          value: row.player.subWithPrice,
                          top: topPriced.has(row.player.id),
                        }}
                        showActual={showActual}
                      >
                        <ActionButton
                          primary
                          disabled={selected}
                          onClick={() => onSetSupersub(row.player)}
                        >
                          {selected ? 'Selected' : 'Set'}
                        </ActionButton>
                        <ActionButton onClick={() => onExcludeSub(row.player)}>
                          Exclude
                        </ActionButton>
                      </ScoreCells>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>

      <section id="captain" className="scroll-mt-16">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-4">
          <h2 className="text-base font-bold">Captain</h2>
          <span className="text-slate-500">
            Teamsheet starters, ordered by current: the first {CAPTAIN_COUNT},
            plus the first {CAPTAIN_COUNT} by plain. Plain leaves out the home,
            thin record and shirt adjustments; where the two disagree, make the
            call yourself. Scores are before the ×2. Minutes you type also go to
            the solver, and are kept in this browser for this round.
          </span>
        </div>
        {captains.length === 0 ? (
          <p>No candidate on the teamsheets.</p>
        ) : (
          <TableScroll>
            <table className="w-full rounded-lg bg-white">
              <thead className="text-slate-500">
                <tr className="border-b border-slate-200 align-bottom">
                  <th className="px-2 py-1 text-left">Player</th>
                  <th className="px-1">Margin</th>
                  <th className="px-1">Tries /80</th>
                  <th className="px-1 text-left">Latest games</th>
                  <th className="px-1 text-left" title="Information only: none is proven to beat the expected points">
                    Checks
                  </th>
                  <ScoreHeaders withPlain showActual={showActual} />
                </tr>
              </thead>
              <tbody>
                {captains.map((row) => (
                  <tr key={row.player.id} className="border-b border-slate-100">
                    <PlayerCell player={row.player}>
                      <ShirtHint player={row.player} />
                    </PlayerCell>
                    <td className="px-1 text-center">
                      <MarginBadge margin={margins[row.player.club]} />
                    </td>
                    <td className="px-1 text-center">
                      <div className="text-sm font-medium">
                        {row.form.minutes >= MIN_TRY_MINUTES
                          ? row.form.triesPer80.toFixed(2)
                          : '<80 min'}
                      </div>
                      <PerEighty form={row.form} />
                    </td>
                    <td className="px-1 py-1">
                      <LatestGames games={row.form.recent} />
                    </td>
                    <td className="px-1 py-1">
                      <StarterChips
                        checks={[
                          ...getStarterChecks({
                            player: row.player,
                            margin: margins[row.player.club],
                            round,
                          }),
                          getDryCheck(weatherByClub[row.player.club]),
                        ]}
                      />
                    </td>
                    <MinutesCell role="starter" row={row} {...inputProps} />
                    <ScoreCells row={row} withPlain showActual={showActual}>
                      <ActionButton
                        onClick={() => onExcludeStarter(row.player)}
                      >
                        Exclude
                      </ActionButton>
                    </ScoreCells>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    </div>
  );
};

const PlayerCell = ({
  player,
  children,
}: {
  player: any;
  children?: ReactNode;
}) => (
  <td className="whitespace-nowrap px-2 py-1 text-left">
    <div className="text-sm font-medium">
      {player.nom}
      {player.isTeamsheetUncertain ? ' ❓' : ''}
    </div>
    <div className="text-slate-500">
      {player.shirtNumber ? `#${player.shirtNumber} · ` : ''}
      {POSITION_LABELS[player.position] ?? player.position} · {player.trgclub}{' '}
      <BenchSplitBadge
        split={player.benchSplit}
        position={player.position}
      />
    </div>
    {children}
  </td>
);

const ShirtHint = ({ player }: { player: any }) =>
  Math.abs(player.shirtHint) >= 1 ? (
    <div className="text-green-700">
      usually #{player.usualShirtNumber}: {player.shirtHint > 0 ? '+' : ''}
      {player.shirtHint.toFixed(1)}
      {!player.shirtModifier && ' (hint)'}
    </div>
  ) : null;

// What the record is made of
const PerEighty = ({ form }: { form: ReturnType<typeof getForm> }) => (
  <div
    className="whitespace-nowrap text-[10px] text-slate-500"
    title="Points per 80 minutes: from tries + from everything else"
  >
    {form.tryPointsPer80.toFixed(0)} try + {form.otherPer80.toFixed(0)} pts
  </div>
);

const MinutesCell = ({
  role,
  row: { player, count, defaultMinutes },
  minutes,
  onMinutes,
}: {
  role: Role;
  row: { player: any; count: number; defaultMinutes: number };
  minutes: Record<string, number>;
  onMinutes: (key: string, value: number | undefined) => void;
}) => {
  const key = `${role}:${player.id}`;
  return (
    <td className="px-1 text-center">
      <MinutesInput
        name={player.nom}
        storageKey={key}
        typed={minutes[key]}
        defaultMinutes={defaultMinutes}
        onMinutes={onMinutes}
      />
      <div className="whitespace-nowrap text-[10px] text-slate-500">
        {count} game{count === 1 ? '' : 's'}
      </div>
    </td>
  );
};

const ScoreHeaders = ({
  withPlain,
  withPrice,
  showActual,
}: {
  withPlain?: boolean;
  withPrice?: boolean;
  showActual: boolean;
}) => (
  <>
    <th className="px-1" title="Your expected minutes">
      Minutes →
    </th>
    <th className="px-1" title="Points per minute over the expected minutes">
      By rate
    </th>
    {withPlain && (
      <th className="px-1" title="The projection without any adjustment">
        Plain
      </th>
    )}
    <th
      className="px-1"
      title="The projection with the adjustments switched on in the filters"
    >
      Current
    </th>
    <th className="px-1" title="Mixed with the typical score for the position">
      Blended
    </th>
    {withPrice && (
      <th className="px-1" title="Bench average pulled toward the price">
        With price
      </th>
    )}
    {showActual && (
      <th className="px-1" title="Real points and minutes this round">
        Actual
      </th>
    )}
    <th></th>
  </>
);

const ScoreCells = ({
  row,
  withPlain,
  price,
  showActual,
  children,
}: {
  withPlain?: boolean;
  // `top`: among the best by this score
  price?: { value?: number; top: boolean };
  showActual: boolean;
  row: {
    player: any;
    plain: number;
    defaultPlain?: number;
    estimate: number;
    defaultEstimate?: number;
    current: number;
    defaultCurrent?: number;
    blended: number;
  };
  children: ReactNode;
}) => (
  <>
    <td className="px-1 text-right">
      <Score value={row.estimate} was={row.defaultEstimate} />
    </td>
    {withPlain && (
      <td className="px-1 text-right">
        <Score value={row.plain} was={row.defaultPlain} />
      </td>
    )}
    <td className="px-1 text-right text-sm font-bold">
      <Score value={row.current} was={row.defaultCurrent} />
    </td>
    <td className="px-1 text-right text-slate-500">{row.blended.toFixed(1)}</td>
    {price && (
      <td className="whitespace-nowrap px-1 text-right">
        {price.top && <span className="mr-1 text-violet-700">$</span>}
        <span className={price.top ? 'font-bold text-violet-700' : ''}>
          {price.value?.toFixed(1) ?? '-'}
        </span>
      </td>
    )}
    {showActual && (
      <td className="px-1 text-center">
        <ActualResult actual={row.player.actual} />
      </td>
    )}
    <td className="whitespace-nowrap px-2 text-right">{children}</td>
  </>
);

// Highlighted, with the old figure, once typed minutes changed it
const Score = ({ value, was }: { value: number; was?: number }) =>
  was === undefined ? (
    <>{value.toFixed(1)}</>
  ) : (
    <>
      <span className="rounded bg-amber-100 px-1">{value.toFixed(1)}</span>
      <div className="text-[10px] font-normal text-slate-500">
        was {was.toFixed(1)}
      </div>
    </>
  );

const ActionButton = ({
  children,
  onClick,
  primary,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`ml-1 rounded px-2 py-1 ${
      primary
        ? 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-amber-500'
        : 'bg-slate-200 hover:bg-slate-300'
    }`}
  >
    {children}
  </button>
);

export default Shortlists;
