import { useState } from "react";
import BenchSplitBadge from "./BenchSplitBadge";
import MarginBadge from "./MarginBadge";
import { SHOWN_REST_MALUS } from "./team-builder/restModifier";
import { describeShirtHistory } from "./team-builder/shirtModifier";
import ActualResult from "./team-builder/ActualResult";
import { getActualTotal } from "./team-builder/actualTotal";
import MinutesInput from "./team-builder/MinutesInput";
import SlumpHint from "./team-builder/SlumpHint";
import { getSquadMinutesRole } from "./team-builder/minutesOverride";
import { PassBadge, SupersubChips } from "./team-builder/SupersubChips";

const getSlotPosition = ({ slotIndex }: { slotIndex: number }) => {
  if (slotIndex < 15) return 15 - slotIndex;
  if (slotIndex === 15) return "(S)";
  if (slotIndex >= 18) return "(R)";
  return "(s)";
};

const getSlotScore = ({
  player,
  slotIndex,
}: {
  player: any;
  slotIndex: number;
}) => {
  if (!player) return undefined;
  if (slotIndex < 15) return player.expectedStarterPoints;
  if (slotIndex === 15)
    return Math.max(
      player.expectedSubPoints * 3,
      player.expectedStarterPoints / 2,
    );
  if (slotIndex >= 18) return 0;
  return player.expectedStarterPoints / 2;
};

const SelectedPlayers = ({
  players,
  // each player's rank among his position's teamsheet players
  ranks,
  // predicted margin by club name
  margins,
  // checklist of the player in the supersub slot
  supersubChecks,
  filterByTeamsheet,
  // the round has stats: show what each player really did
  showActual,
  // typed expected minutes, shared with the shortlists
  onMinutes,
  minutesDisabled,
  removePlayer,
  onSolveTeam,
  excludeStarter,
  excludeSub,
  onSearchPlayer,
}) => {
  const [status, setStatus] = useState<"solving" | undefined>(undefined);
  const [lockedPlayerIds, setLockedPlayerIds] = useState<string[]>([]);
  const [lockedCaptainId, setLockedCaptainId] = useState<string | number | null>(null);
  const [budget, setBudget] = useState<number | undefined>(undefined);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [hoveredOwner, setHoveredOwner] = useState<string | null>(null);
  const [hoveredTeam, setHoveredTeam] = useState<string | null>(null);
  if (!players) {
    return null;
  }

  const lockedCaptainIndex = lockedCaptainId
    ? players
        .slice(0, 15)
        .findIndex((player) => player?.id === lockedCaptainId)
    : -1;
  const captainIndex =
    lockedCaptainIndex !== -1
      ? lockedCaptainIndex
      : players
          .slice(0, 15)
          .reduce(
            (bestIndex, player, index) =>
              player &&
              (bestIndex === -1 ||
                player.expectedStarterPoints >
                  players[bestIndex].expectedStarterPoints)
                ? index
                : bestIndex,
            -1,
          );

  const actual = showActual
    ? getActualTotal(players, captainIndex)
    : undefined;

  const toggleCaptainLock = (player) => {
    setLockedCaptainId((currentId) =>
      currentId === player.id ? null : player.id,
    );
  };

  const lockPlayer = (player) => {
    setLockedPlayerIds((ids) => ids.concat([player.id]));
  };

  const unlockPlayer = (player) => {
    setLockedPlayerIds((ids) => ids.filter((id) => id !== player.id));
  };

  return (
    <div className="w-fit max-w-full overflow-x-auto rounded-lg bg-white p-3 text-sm">
      <div className="flex items-center gap-2">
        <input
          type="number"
          step="0.1"
          placeholder="Budget"
          value={budget ?? ""}
          onChange={(e) => setBudget(e.target.value ? parseFloat(e.target.value) : undefined)}
          className="px-2 py-1 text-xs border border-slate-300 rounded-lg w-24"
        />
        <button
          onClick={async () => {
            setStatus("solving");
            setSolveError(null);
            try {
              const result = await onSolveTeam({
                budget,
                lockedPlayers: lockedPlayerIds
                  .map((id) => {
                    const index = players.findIndex(
                      (player) => player?.id === id,
                    );
                    const player = players[index];
                    return { player, index };
                  })
                  .filter(({ player }) => !!player),
              });
              if (result?.captainId != null) {
                setLockedCaptainId(result.captainId);
              }
            } catch (e) {
              console.log("Something went wrong");
              console.error(e);
              setSolveError(
                "No team found. Check the budget and the locked players.",
              );
            }
            setStatus(undefined);
          }}
          className="px-4 py-1.5 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-50"
          disabled={status === "solving"}
        >
          {status === "solving" && (
            <>
              <span className="inline-block animate-spin mr-2">߷</span>
              Solving team
            </>
          )}
          {!status && <>Solve team</>}
        </button>
        {solveError && (
          <span role="alert" className="text-red-700 text-sm">
            {solveError}
          </span>
        )}
      </div>

      <table className="mt-2 [&_td]:py-0.5 [&_tbody_tr]:border-t [&_tbody_tr]:border-slate-100">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="text-left">No</th>
            <th className="pl-2 text-left">Player</th>
            <th className="pl-5 text-left">Club</th>
            <th
              className="pl-5 text-left"
              title="Rank among the teamsheet starters of his position by expected points"
            >
              Rank
            </th>
            <th className="pl-5 text-left">Margin</th>
            <th className="pl-3 text-left" title="Forwards / backs on the club's bench">
              Bench
            </th>
            <th className="pl-5 text-left">Owner</th>
            <th className="pl-7 text-right" title="Starts / bench games">
              Sheets
            </th>
            <th className="pl-5 text-left" title="Expected minutes. Typing changes the score">
              Minutes
            </th>
            <th className="pl-5 text-right">Score</th>
            {showActual && (
              <th
                className="pl-5 text-left"
                title="The player's real points and minutes this round, before any captain or slot weighting"
              >
                Actual
              </th>
            )}
            <th className="pl-5 text-left">Actions</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player, slotIndex) => (
            <Player
              key={player?.id ?? `slot-${slotIndex}`}
              player={player}
              margin={player ? margins[player.club] : undefined}
              rank={player ? ranks?.get(player.id) : undefined}
              slotIndex={slotIndex}
              minutesRole={
                player &&
                getSquadMinutesRole({
                  isSupersubSlot: slotIndex === 15,
                  filterByTeamsheet,
                  isTeamsheetStarter: player.isTeamsheetStarter,
                  isTeamsheetSub: player.isTeamsheetSub,
                })
              }
              onMinutes={onMinutes}
              minutesDisabled={minutesDisabled}
              showActual={showActual}
              removePlayer={removePlayer}
              excludePlayer={slotIndex === 15 ? excludeSub : excludeStarter}
              isLocked={player ? lockedPlayerIds.includes(player.id) : false}
              lockPlayer={lockPlayer}
              unlockPlayer={unlockPlayer}
              onSearchPlayer={() => onSearchPlayer(slotIndex)}
              isHighlighted={
                (hoveredOwner !== null &&
                  player?.proprietaire?.nom === hoveredOwner) ||
                (hoveredTeam !== null && player?.trgclub === hoveredTeam)
              }
              isCaptain={slotIndex === captainIndex}
              isCaptainLocked={
                !!player && player.id === lockedCaptainId
              }
              canBeCaptain={slotIndex < 15}
              toggleCaptainLock={toggleCaptainLock}
            />
          ))}
        </tbody>
      </table>
      {players[15] && supersubChecks && (
        <div className="my-2 flex flex-col gap-1 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">Supersub: {players[15].nom}</span>
            <PassBadge checks={supersubChecks} />
            <SupersubChips checks={supersubChecks} />
          </div>
          {!players[15].isTeamsheetSub && (
            <span className="text-amber-700">
              {players[15].isTeamsheetStarter
                ? "Named as a starter: a starting supersub counts half, not triple."
                : "Not on a teamsheet bench."}
            </span>
          )}
        </div>
      )}
      <div className="mt-2 text-base font-bold">
        Total:{" "}
        {(
          players
            .slice(0, 15)
            .reduce(
              (total, player) => total + (player?.expectedStarterPoints || 0),
              0,
            ) +
          (captainIndex !== -1
            ? players[captainIndex].expectedStarterPoints
            : 0) +
          players
            .slice(16, 18)
            .reduce(
              (total, player) => total + (player?.expectedStarterPoints || 0),
              0,
            ) /
            2 +
          (players[15]
            ? Math.max(
                players[15].expectedSubPoints * 3,
                players[15].expectedStarterPoints / 2,
              )
            : 0)
        ).toFixed(0)}{" "}
      </div>
      {actual && (
        <div
          className="text-base font-bold"
          title="Real points with the same weights: captain ×2, supersub ×3 off the bench or half as a starter, subs half, reserves not counted"
        >
          Actual total: {actual.total.toFixed(1)}{" "}
          <span className="text-xs font-normal text-slate-500">
            {actual.appeared} of {actual.picked} picked have played
          </span>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {(
          Object.entries(
            players
              .filter(
                (player) =>
                  player?.proprietaire?.id !== "" && player?.proprietaire?.nom,
              )
              .reduce((countByOwner: Record<string, number>, player) => {
                const ownerName = player.proprietaire.nom;
                countByOwner[ownerName] = (countByOwner[ownerName] || 0) + 1;
                return countByOwner;
              }, {}),
          ) as [string, number][]
        )
          .sort(([, countA], [, countB]) => countB - countA)
          .map(([ownerName, count]) => (
            <span
              key={ownerName}
              className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded cursor-default"
              onMouseEnter={() => setHoveredOwner(ownerName)}
              onMouseLeave={() => setHoveredOwner(null)}
            >
              {ownerName} - <span className="font-bold">{count}</span>
            </span>
          ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {(
          Object.entries(
            players
              .filter((player) => player?.trgclub)
              .reduce(
                (
                  byTeam: Record<string, { count: number; club: string }>,
                  player,
                ) => {
                  const teamName = player.trgclub;
                  byTeam[teamName] = {
                    count: (byTeam[teamName]?.count || 0) + 1,
                    club: player.club,
                  };
                  return byTeam;
                },
                {},
              ),
          ) as [string, { count: number; club: string }][]
        )
          .sort(([, a], [, b]) => b.count - a.count)
          .map(([teamName, { count, club }]) => (
            <span
              key={teamName}
              className="cursor-default"
              onMouseEnter={() => setHoveredTeam(teamName)}
              onMouseLeave={() => setHoveredTeam(null)}
            >
              <MarginBadge margin={margins[club]}>
                {teamName} - <span className="font-bold">{count}</span>{" "}
                <span className="opacity-50">·</span>{" "}
              </MarginBadge>
            </span>
          ))}
      </div>
    </div>
  );
};

const Player = ({
  player,
  margin,
  rank,
  slotIndex,
  minutesRole,
  onMinutes,
  minutesDisabled,
  showActual,
  removePlayer,
  excludePlayer,
  isLocked,
  lockPlayer,
  unlockPlayer,
  onSearchPlayer,
  isHighlighted,
  isCaptain,
  isCaptainLocked,
  canBeCaptain,
  toggleCaptainLock,
}) => (
  <tr className={`${isLocked ? "font-bold" : ""} ${isHighlighted ? "bg-yellow-100" : ""}`}>
    <td className="">{getSlotPosition({ slotIndex })}</td>
    <td className="pl-2">{isCaptain && player ? "(c) " : ""}{player?.nom}{player?.hasTeamsheet && !player?.isTeamsheetStarter && !player?.isTeamsheetSub ? " ⚠️" : ""}{player?.isTeamsheetUncertain ? " ❓" : ""}
      {player && Math.abs(player.shirtHint) >= 1 && (
        <span
          className="ml-1 text-xs text-green-700"
          title={player.shirtModifier ? "Included in the score" : "Not included in the score"}
        >
          #{player.shirtNumber},{" "}
          {describeShirtHistory(player.shirtNumber, player.usualShirtNumber, player.otherShirtNumbers)}:{" "}
          {player.shirtHint > 0 ? "+" : ""}
          {player.shirtHint.toFixed(1)}
          {!player.shirtModifier && " (hint)"}
        </span>
      )}
      {player && Math.abs(player.venueModifier) >= 1 && (
        <span className="ml-1 text-xs text-orange-700" title="Included in the score">
          {player.fromLineups
            ? "line-ups"
            : player.isMatchHome
            ? "home"
            : "away"}
          :{" "}
          {player.venueModifier > 0 ? "+" : ""}
          {player.venueModifier.toFixed(1)}
        </span>
      )}
      {player?.restHint <= SHOWN_REST_MALUS && (
        <span
          className="ml-1 text-xs text-purple-700"
          title={`${player.restMinutes} minutes in the last 28 days. ${player.restModifier ? "Included in the score" : "Not included in the score"}`}
        >
          rest: {player.restHint.toFixed(1)}
          {!player.restModifier && " (hint)"}
        </span>
      )}
      {!!player?.wetModifier && (
        <span className="ml-1 text-xs text-sky-700" title="Included in the score">
          rain: {player.wetModifier.toFixed(1)}
        </span>
      )}
      {player &&
        [
          ["start", player.typedStarterMinutes],
          ["bench", player.typedSubMinutes],
        ]
          .filter(
            ([role, minutes]) =>
              minutes !== undefined &&
              // the box already shows the role it edits
              role !== (minutesRole === "sub" ? "bench" : "start"),
          )
          .map(([role, minutes]) => (
            <span
              key={role}
              className="ml-1 text-xs text-amber-700"
              title="Expected minutes you typed. Included in the score"
            >
              your {role}: {minutes}&apos;
            </span>
          ))}
      {!!player?.startsModifier && (
        <span className="ml-1 text-xs text-slate-500" title="Included in the score">
          starts: {player.startsModifier > 0 ? "+" : ""}
          {player.startsModifier.toFixed(1)}
        </span>
      )}
      {player && player.thinModifier !== 0 && (
        <span className="ml-1 text-xs text-slate-500" title="Included in the score">
          {player.pulledToPrice && "price, "}
          {player.thinCount} game{player.thinCount === 1 ? "" : "s"}:{" "}
          {player.thinModifier > 0 ? "+" : ""}
          {player.thinModifier.toFixed(1)}
        </span>
      )}
      {player?.slump && (
        <span className="ml-1">
          <SlumpHint slump={player.slump} applied={!!player.slumpModifier} />
        </span>
      )}
      {player?.isProbableSheet && (
        <span className="ml-1 text-xs text-amber-700" title="No shirt number: not an official lineup">
          probable
        </span>
      )}
    </td>
    <td className="pl-5">{player?.trgclub}</td>
    <td className="pl-5 text-xs whitespace-nowrap" title={rank ? `${rank.rank} of ${rank.of} starters of his position on the teamsheets` : undefined}>
      {rank ? `${rank.rank}/${rank.of}` : ""}
    </td>
    <td className="pl-5 text-xs">
      {player && <MarginBadge margin={margin} />}
    </td>
    <td className="pl-3 text-xs">
      <BenchSplitBadge
        split={player?.benchSplit}
        position={player?.position}
      />
    </td>
    <td className="pl-5 text-xs">
      {player ? (
        player.proprietaire?.id === "" ? (
          <span className="px-1 py-0.5 bg-green-100 text-green-700 rounded font-medium">
            free
          </span>
        ) : player.offres_encours_parmoi ? (
          <span className="text-slate-400 italic" title="Pending offer">
            {player.proprietaire?.nom} ~
          </span>
        ) : (
          <span className="text-slate-500">{player.proprietaire?.nom}</span>
        )
      ) : (
        ""
      )}
    </td>
    <td className="pl-7 text-right">
      {player ? `${player.startCount}/${player.subCount}` : ""}
    </td>
    <td className="pl-5 whitespace-nowrap text-xs">
      {player && (
        <>
          <MinutesInput
            name={player.nom}
            storageKey={`${minutesRole}:${player.id}`}
            typed={
              minutesRole === "sub"
                ? player.typedSubMinutes
                : player.typedStarterMinutes
            }
            defaultMinutes={
              minutesRole === "sub"
                ? player.defaultSubMinutes
                : player.defaultStarterMinutes
            }
            onMinutes={onMinutes}
            disabled={minutesDisabled}
          />
          <span className="ml-1 text-slate-400">
            {minutesRole === "sub" ? "bench" : "start"}
          </span>
        </>
      )}
    </td>
    <td className="text-right pl-5">
      {player
        ? (getSlotScore({ player, slotIndex }) || 0).toFixed(1)
        : "–"}
    </td>
    {showActual && (
      <td className="pl-5 text-xs">
        {player && <ActualResult actual={player.actual} />}
      </td>
    )}
    <td className="pl-5">
      {player ? (
        <div className={"flex gap-2"}>
          {slotIndex < 18 &&
            (isLocked ? (
              <button
                title="Unlock this player from the team"
                onClick={() => unlockPlayer(player)}
                className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                🔓
              </button>
            ) : (
              <button
                title="Lock this player in the team"
                onClick={() => lockPlayer(player)}
                className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                🔒
              </button>
            ))}
          {canBeCaptain && (
            <button
              title={
                isCaptainLocked
                  ? "Unlock captain (auto-select highest scorer)"
                  : "Lock this player as captain"
              }
              onClick={() => toggleCaptainLock(player)}
              className={`px-1 py-1 text-xs font-medium rounded-lg transition-colors ${
                isCaptainLocked
                  ? "text-white bg-amber-500 hover:bg-amber-400"
                  : "text-slate-700 bg-slate-200 hover:bg-slate-50"
              }`}
            >
              🎖️
            </button>
          )}
          <button
            title="Remove from the team"
            onClick={() => removePlayer(player)}
            className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            ⏏️
          </button>
          <button
            title="Exclude from stats"
            onClick={() => {
              excludePlayer(player);
              removePlayer(player);
            }}
            className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            🚫
          </button>
          <a
            href={`https://www.allrugby.com/recherche?q=${(player.nomcomplet || player.nom).replace(/ /g, "+")}`}
            target="_blank"
            rel="noreferrer"
            title="Search on allrugby.com"
            className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            🔍
          </a>
        </div>
      ) : (
        <div className={"flex gap-2"}>
          <button
            title="Add player"
            onClick={() => onSearchPlayer()}
            className="px-1 py-1 text-xs font-medium text-slate-700 bg-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            ➕
          </button>
        </div>
      )}
    </td>
  </tr>
);

export default SelectedPlayers;
