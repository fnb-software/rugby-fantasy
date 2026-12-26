import {
  describeSettings,
  diffSquads,
  loadSquad,
  type SavedTeam,
  type SquadSnapshot,
} from './compareTeams';

const SavedTeamsPanel = ({
  teams,
  screen,
  // the 21 slots on screen, reserves included
  screenIds,
  nameOf,
  clubs,
  onLoad,
  onDismiss,
}: {
  teams: SavedTeam[];
  screen: SquadSnapshot;
  screenIds: (number | null)[];
  nameOf: (id: number) => string;
  clubs: [string, string][];
  onLoad: (ids: (number | null)[]) => void;
  onDismiss: (team: SavedTeam) => void;
}) => {
  const columns = teams.map((team) => ({
    team,
    groups: diffSquads(team.ids, screen.ids),
    settings: describeSettings({
      saved: team.settings,
      screen: screen.settings,
      nameOf,
      clubs,
    }),
    load: loadSquad(screenIds, team.ids),
  }));
  // the groups some saved team differs in
  const rows = (columns[0]?.groups ?? [])
    .map(({ label }, index) => ({ label, index }))
    .filter(({ index }) =>
      columns.some(({ groups }) => differs(groups[index])),
    );
  const names = (ids: number[]) => ids.map(nameOf).join(', ');

  return (
    <div className="w-fit max-w-full overflow-x-auto rounded-lg bg-white p-3 text-sm">
      <h3 className="font-bold">Saved teams</h3>
      <table className="mt-1 [&_tbody_tr]:border-t [&_tbody_tr]:border-slate-100 [&_td]:py-0.5 [&_td]:pl-4 [&_td]:align-top">
        <thead className="text-xs text-slate-500">
          <tr>
            <th />
            <th className="pl-4 text-left">On screen</th>
            {columns.map(({ team }) => (
              <th key={team.number} className="min-w-[10rem] pl-4 text-left">
                Team {team.number}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th
              className="text-left font-medium whitespace-nowrap"
              title="Expected points, captain included, and the price of the 18 picked, as they were when saved"
            >
              Points / price
            </th>
            <td className="whitespace-nowrap">{figures(screen)}</td>
            {columns.map(({ team }) => (
              <td key={team.number} className="whitespace-nowrap">
                {figures(team)}
              </td>
            ))}
          </tr>
          <tr>
            <th className="text-left font-medium whitespace-nowrap">
              Settings
            </th>
            <td />
            {columns.map(({ team, settings }) => (
              <td key={team.number} className="max-w-[16rem] text-xs">
                {settings.length
                  ? settings.map((line) => <div key={line}>{line}</div>)
                  : '='}
              </td>
            ))}
          </tr>
          {rows.map(({ label, index }) => (
            <tr key={label}>
              <th className="text-left font-medium whitespace-nowrap">
                {label}
              </th>
              {/* who of the group is missing from at least one saved team */}
              <td className="max-w-[16rem]">
                {names([
                  ...new Set(
                    columns.flatMap(({ groups }) => groups[index].screenOnly),
                  ),
                ])}
              </td>
              {columns.map(({ team, groups }) => (
                <td key={team.number} className="max-w-[16rem]">
                  {!differs(groups[index]) && '='}
                  {groups[index].savedOnly.length > 0 && (
                    <div className="text-emerald-700">
                      <span className="text-xs">Saved:</span>{' '}
                      {names(groups[index].savedOnly)}
                    </div>
                  )}
                  {groups[index].screenOnly.length > 0 && (
                    <div className="text-slate-500">
                      <span className="text-xs">Screen:</span>{' '}
                      {names(groups[index].screenOnly)}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <th className="text-left font-medium">Players</th>
              <td />
              {columns.map(({ team }) => (
                <td key={team.number}>=</td>
              ))}
            </tr>
          )}
          <tr>
            <th />
            <td />
            {columns.map(({ team, load }) => (
              <td key={team.number} className="max-w-[16rem]">
                <div className="flex gap-2 text-xs">
                  <button
                    title="Put these players back in the same slots. Settings and reserves stay"
                    onClick={() => onLoad(load.ids)}
                    className="rounded-lg bg-slate-200 px-2 py-1 hover:bg-slate-300"
                  >
                    Load
                  </button>
                  <button
                    onClick={() => onDismiss(team)}
                    className="rounded-lg bg-slate-200 px-2 py-1 hover:bg-slate-300"
                  >
                    Dismiss
                  </button>
                </div>
                {load.leftOut.length > 0 && (
                  <div className="text-xs text-amber-700">
                    Load leaves out {names(load.leftOut)}: now in reserve.
                  </div>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
};

const figures = ({ points, price }: SquadSnapshot) =>
  `${points.toFixed(0)} / ${price.toFixed(1)}`;

const differs = ({
  savedOnly,
  screenOnly,
}: {
  savedOnly: number[];
  screenOnly: number[];
}) => savedOnly.length > 0 || screenOnly.length > 0;

export default SavedTeamsPanel;
