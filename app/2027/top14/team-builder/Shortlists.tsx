import { useMemo } from 'react';
import { blendAverage, getTypicalScores } from '../admin/backtest/backtest';
import { POSITION_LABELS } from '../statsUtil';
import {
  estimatePoints,
  getBaselines,
  getDefaultMinutes,
  getForm,
  PRIOR_MINUTES,
} from './shortlist';
import { SupersubChips, SupersubGuide } from './SupersubChips';
import { passesAll, type SupersubCheck } from './supersubChecks';

const SUPERSUB_COUNT = 10;
const CAPTAIN_COUNT = 5;
const BLEND_WEIGHT = 3;

type Role = 'starter' | 'sub';

const Shortlists = ({
  players,
  availablePlayers,
  margins,
  minutes,
  onMinutes,
  checkSupersub,
  excludedStarterIds,
  excludedSubIds,
  onSetSupersub,
  onExcludeStarter,
  onExcludeSub,
}: {
  // everyone, for position baselines
  players: any[];
  // those the owner filter allows
  availablePlayers: any[];
  margins: Record<string, number>;
  // typed expected minutes, by `role:id`
  minutes: Record<string, number>;
  onMinutes: (key: string, value: number | undefined) => void;
  checkSupersub: (player: any) => SupersubCheck[];
  excludedStarterIds: number[];
  excludedSubIds: number[];
  onSetSupersub: (player: any) => void;
  onExcludeStarter: (player: any) => void;
  onExcludeSub: (player: any) => void;
}) => {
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
    return {
      player: p,
      form,
      count,
      defaultMinutes,
      current: isSub
        ? p.subPlayerAverage + p.expectedSubTeamPoints + thin
        : p.starterPlayerAverage +
          p.expectedStarterTeamPoints +
          modifiers +
          thin,
      blended,
      defaultEstimate: estimate(defaultMinutes),
      estimate: estimate(minutes[`${role}:${p.id}`] ?? defaultMinutes),
    };
  };

  // the first by "current", then anyone further down who passes the checklist
  const supersubs = availablePlayers
    .filter((p) => p.isTeamsheetSub && !excludedSubIds.includes(p.id))
    .map((p) => ({ ...toRow(p, 'sub'), checks: checkSupersub(p) }))
    .sort((a, b) => b.current - a.current)
    .filter((row, i) => i < SUPERSUB_COUNT || passesAll(row.checks));
  const captains = availablePlayers
    .filter((p) => p.isTeamsheetStarter && !excludedStarterIds.includes(p.id))
    .map((p) => toRow(p, 'starter'))
    .sort((a, b) => b.current - a.current)
    .slice(0, CAPTAIN_COUNT);

  const tableProps = { margins, minutes, onMinutes };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="max-w-3xl text-gray-600">
        Scores are before the supersub ×3 or captain ×2. &quot;By rate&quot; is
        points per minute from starts and bench games (with {PRIOR_MINUTES}{' '}
        typical minutes mixed in) over the expected minutes, plus team points.
        It did not pick better than &quot;Current&quot; in backtests,
        so it no longer orders either list. &quot;Current&quot; and
        &quot;Blended&quot; only use games in the same role.
      </p>
      <SupersubGuide />
      <Shortlist
        {...tableProps}
        title="Supersub (teamsheet bench, ordered by current, plus all who pass the checklist)"
        role="sub"
        rows={supersubs}
        actions={[
          { label: 'Set', onClick: onSetSupersub },
          { label: 'Exclude', onClick: onExcludeSub },
        ]}
      />
      <Shortlist
        {...tableProps}
        title="Captain (teamsheet starters, ordered by current)"
        role="starter"
        rows={captains}
        actions={[{ label: 'Exclude', onClick: onExcludeStarter }]}
      />
    </div>
  );
};

const Shortlist = ({
  title,
  role,
  rows,
  margins,
  minutes,
  onMinutes,
  actions,
}: {
  title: string;
  role: Role;
  rows: any[];
  margins: Record<string, number>;
  minutes: Record<string, number>;
  onMinutes: (key: string, value: number | undefined) => void;
  actions: { label: string; onClick: (player: any) => void }[];
}) => (
  <section>
    <h2 className="font-bold">{title}</h2>
    {rows.length === 0 && <p>No candidate on the teamsheets.</p>}
    {rows.length > 0 && (
      <table className="text-right">
        <thead>
          <tr>
            <th className="text-left">Player</th>
            {role === 'sub' && <th className="pl-3 text-left">Checklist</th>}
            <th className="pl-3 text-left">Position</th>
            <th className="pl-3">Margin</th>
            <th className="pl-3">Games in role</th>
            <th className="pl-3">Minutes</th>
            <th className="pl-3">Try pts /80</th>
            <th className="pl-3">Other /80</th>
            <th className="pl-3 text-left">
              Latest games: round, minutes, points
            </th>
            <th className="pl-3">By rate</th>
            <th className="pl-3">Current</th>
            <th className="pl-3">Blended</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ player, form, ...row }) => {
            const key = `${role}:${player.id}`;
            const margin = margins[player.club];
            return (
              <tr key={player.id}>
                <td className="text-left">
                  {player.shirtNumber ? `#${player.shirtNumber} ` : ''}
                  {player.nom} ({player.trgclub})
                  {player.isTeamsheetUncertain ? ' ❓' : ''}
                  {role === 'starter' &&
                    Math.abs(player.shirtHint) >= 1 && (
                      <span className="ml-1 text-xs text-green-700">
                        usually #{player.usualShirtNumber}:{' '}
                        {player.shirtHint > 0 ? '+' : ''}
                        {player.shirtHint.toFixed(1)}
                        {!player.shirtModifier && ' (hint)'}
                      </span>
                    )}
                </td>
                {role === 'sub' && (
                  <td className="pl-3 text-left">
                    <SupersubChips checks={row.checks} />
                  </td>
                )}
                <td className="pl-3 text-left">
                  {POSITION_LABELS[player.position] ?? player.position}
                </td>
                <td className="pl-3">
                  {margin === undefined
                    ? 'not set'
                    : `${margin > 0 ? '+' : ''}${margin}`}
                </td>
                <td className="pl-3">{row.count}</td>
                <td className="pl-3">
                  <input
                    type="number"
                    min={0}
                    max={80}
                    aria-label={`Expected minutes for ${player.nom}`}
                    // applied on leaving the box, so rows don't jump mid-typing
                    key={`${key}:${minutes[key] ?? row.defaultMinutes}`}
                    defaultValue={minutes[key] ?? row.defaultMinutes}
                    onBlur={(e) => {
                      const value = parseInt(e.target.value);
                      onMinutes(
                        key,
                        Number.isNaN(value) || value === row.defaultMinutes
                          ? undefined
                          : value,
                      );
                    }}
                    className="border rounded px-1 w-14"
                  />
                </td>
                <td className="pl-3">{form.tryPointsPer80.toFixed(1)}</td>
                <td className="pl-3">{form.otherPer80.toFixed(1)}</td>
                <td className="pl-3 text-left">
                  {form.recent.map((g: any) => (
                    <span
                      key={g.round}
                      title={g.started ? 'Started' : 'Off the bench'}
                      className={`mr-1 rounded px-1 ${
                        g.started ? 'bg-slate-200' : 'bg-amber-100'
                      }`}
                    >
                      R{g.round} {g.minutes}&apos; {g.points}
                      {g.tryPoints ? ` (${g.tryPoints} try)` : ''}
                    </span>
                  ))}
                </td>
                <td className="pl-3 font-bold">{row.estimate.toFixed(1)}</td>
                <td className="pl-3">{row.current.toFixed(1)}</td>
                <td className="pl-3">{row.blended.toFixed(1)}</td>
                <td className="pl-3 whitespace-nowrap">
                  {actions.map((action) => (
                    <button
                      key={action.label}
                      onClick={() => action.onClick(player)}
                      className="ml-1 rounded bg-slate-200 px-2 hover:bg-slate-300"
                    >
                      {action.label}
                    </button>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    )}
  </section>
);

export default Shortlists;
