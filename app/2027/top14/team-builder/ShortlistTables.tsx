// The starter and supersub tables, used by every shortlist so they read alike
import type { ReactNode } from 'react';
import TableScroll from '../admin/backtest/TableScroll';
import BenchSplitBadge from '../BenchSplitBadge';
import BenchRecordBadge from '../BenchRecordBadge';
import MarginBadge from '../MarginBadge';
import { POSITION_LABELS } from '../statsUtil';
import ActualResult from './ActualResult';
import LatestGames from './LatestGames';
import MinutesInput from './MinutesInput';
import { SHOWN_REST_MALUS } from './restModifier';
import { describeShirtHistory } from './shirtModifier';
import { describeBreak, type Break } from './backAfterBreak';
import type { getForm } from './shortlist';
import type { Role, ShortlistProps, ShortlistRow } from './shortlistRows';
import { CheckChip, PassBadge } from './SupersubChips';
import { GAMBLE_COUNT, type SupersubMark } from './supersubMarks';
import { StarterChips } from './StarterChips';
import SlumpHint from './SlumpHint';
import { getDryCheck, getStarterChecks } from './starterChecks';
import {
  isValidChoice,
  MIN_TRY_MINUTES,
  type SupersubCheck,
} from './supersubChecks';

const CHECK_COLUMNS: { key: SupersubCheck['key']; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'margin', label: 'Margin' },
  { key: 'rate', label: 'Rate rank' },
  { key: 'tries', label: 'Tries /80' },
  { key: 'backRow', label: 'Back row' },
];

// Starters, as in the captain list
export const StarterTable = ({
  rows,
  highlightIds,
  breaks,
  round,
  showActual,
  margins,
  weatherByClub,
  minutes,
  onMinutes,
  onExcludeStarter,
}: ShortlistProps & {
  rows: ShortlistRow[];
  highlightIds?: (number | null)[];
}) => (
  <TableScroll>
    <table className="w-full rounded-lg bg-white">
      <thead className="text-slate-500">
        <tr className="border-b border-slate-200 align-bottom">
          <th className="px-2 py-1 text-left">Player</th>
          <th className="px-1">Margin</th>
          <th className="px-1">Tries /80</th>
          <th className="px-1 text-left">Latest games</th>
          <th
            className="px-1 text-left"
            title="Information only: none is proven to beat the expected points"
          >
            Checks
          </th>
          <ScoreHeaders withPlain showActual={showActual} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.player.id}
            className={`border-b border-slate-100 ${
              highlightIds?.includes(row.player.id) ? 'bg-yellow-100' : ''
            }`}
          >
            <PlayerCell player={row.player} found={breaks.get(row.player.id)}>
              <ShirtHint player={row.player} />
              <RestHint player={row.player} />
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
            <MinutesCell
              role="starter"
              row={row}
              minutes={minutes}
              onMinutes={onMinutes}
            />
            <ScoreCells row={row} withPlain showActual={showActual}>
              <ActionButton onClick={() => onExcludeStarter(row.player)}>
                Exclude
              </ActionButton>
            </ScoreCells>
          </tr>
        ))}
      </tbody>
    </table>
  </TableScroll>
);

// Bench players, as in the supersub list
export const SupersubTable = ({
  rows,
  breaks,
  showActual,
  weatherByClub,
  minutes,
  onMinutes,
  selectedSupersubId,
  onSetSupersub,
  onExcludeSub,
  marks = new Map(),
}: ShortlistProps & {
  rows: (ShortlistRow & { checks: SupersubCheck[] })[];
  // only the supersub shortlist marks its players
  marks?: Map<number, SupersubMark>;
}) => (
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
          <ScoreHeaders showActual={showActual} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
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
              <PlayerCell
                player={row.player}
                found={breaks.get(row.player.id)}
              >
                <MarkChip mark={marks.get(row.player.id)} />
              </PlayerCell>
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
                  checks={[getDryCheck(weatherByClub[row.player.club])]}
                />
              </td>
              <td className="px-1 py-1">
                <LatestGames games={row.form.recent} />
              </td>
              <MinutesCell
                role="sub"
                row={row}
                minutes={minutes}
                onMinutes={onMinutes}
              />
              <ScoreCells
                row={row}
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
);

const PlayerCell = ({
  player,
  found,
  children,
}: {
  player: any;
  // set for a player back after a break or not seen yet
  found?: Break;
  children?: ReactNode;
}) => (
  // a violet bar, which shows whatever colour the row has
  <td
    className={`whitespace-nowrap px-2 py-1 text-left ${
      found ? 'border-l-4 border-violet-500' : ''
    }`}
  >
    <div className="text-sm font-medium">
      {player.nom}
      {player.isTeamsheetUncertain ? ' ❓' : ''}
    </div>
    <div className="text-slate-500">
      {player.shirtNumber ? `#${player.shirtNumber} · ` : ''}
      {POSITION_LABELS[player.position] ?? player.position} · {player.trgclub}{' '}
      <BenchSplitBadge split={player.benchSplit} position={player.position} />{' '}
      {player.isTeamsheetSub && (
        <BenchRecordBadge record={player.benchRecord} />
      )}
    </div>
    {found && <div className="text-violet-700">{describeBreak(found)}</div>}
    {player.slump && (
      <div>
        <SlumpHint
          slump={player.slump}
          applied={!!player.slumpModifier}
          capped={player.slumpCapped}
        />
      </div>
    )}
    {children}
  </td>
);

const MARK_TITLES: Record<SupersubMark, string> = {
  steady:
    'The builder\'s first pick: it scored under 10 points in 4 of 27 rounds, the fewest flops of any way tried',
  gamble: `In the builder\'s top ${GAMBLE_COUNT} and on shirt #16 (hooker) or #18-#20 (second wave of forwards): the round\'s best bench scorers wore these more often than chance. Chosen after seeing the numbers: judge it from round 12`,
};

const MarkChip = ({ mark }: { mark: SupersubMark | undefined }) =>
  mark ? (
    <span
      title={MARK_TITLES[mark]}
      className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
        mark === 'steady'
          ? 'bg-sky-100 text-sky-800'
          : 'bg-amber-100 text-amber-800'
      }`}
    >
      {mark === 'steady' ? 'Steady pick' : 'Gamble'}
    </span>
  ) : null;

const ShirtHint = ({ player }: { player: any }) =>
  Math.abs(player.shirtHint) >= 1 ? (
    <div className="text-green-700">
      {describeShirtHistory(
        player.shirtNumber,
        player.usualShirtNumber,
        player.otherShirtNumbers,
      )}
      : {player.shirtHint > 0 ? '+' : ''}
      {player.shirtHint.toFixed(1)}
      {!player.shirtModifier && ' (hint)'}
    </div>
  ) : null;

const RestHint = ({ player }: { player: any }) =>
  player.restHint <= SHOWN_REST_MALUS ? (
    <div
      className="text-purple-700"
      title={`${player.restMinutes} minutes in the last 28 days`}
    >
      rest: {player.restHint.toFixed(1)}
      {!player.restModifier && ' (hint)'}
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
  showActual,
}: {
  withPlain?: boolean;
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
  showActual,
  children,
}: {
  withPlain?: boolean;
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
