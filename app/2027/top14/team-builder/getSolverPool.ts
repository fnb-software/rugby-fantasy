import { filterByOwner } from './filterByOwner';
import { getSolverPlayer } from './getSolverPlayer';

// The players the solver may pick from. Deliberately independent of the chart
// filters (club, position): only availability (owner, teamsheet, reserves,
// exclusions) applies. Locked players are always kept, otherwise the solver
// is handed a team referencing a player it doesn't know and crashes.
export const getSolverPool = ({
  players,
  owner,
  filterByTeamsheet,
  lockedIds,
  reserveIds,
  excludedStarterIds,
  excludedSubIds,
}: {
  players: any[];
  owner: string;
  filterByTeamsheet: boolean;
  lockedIds: number[];
  reserveIds: number[];
  excludedStarterIds: number[];
  excludedSubIds: number[];
}) => {
  const ownedIds = new Set(filterByOwner(players, owner).map((p) => p.id));
  const isAvailable = (p: any) =>
    ownedIds.has(p.id) &&
    !reserveIds.includes(p.id) &&
    (!filterByTeamsheet || p.isTeamsheetStarter || p.isTeamsheetSub);

  return players
    .filter((p) => lockedIds.includes(p.id) || isAvailable(p))
    .map((p) =>
      getSolverPlayer({
        player: p,
        hasTeamsheet: p.hasTeamsheet,
        filterByTeamsheet,
        excludedAsStarter: excludedStarterIds.includes(p.id),
        excludedAsSub: excludedSubIds.includes(p.id),
      }),
    );
};
