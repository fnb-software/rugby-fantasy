import {
  getPlayerCostForRound,
  getPlayerScoreForRound,
  getPlayerCostNewForRound,
} from "../../../2027/top14/minizinc/params";

const Team = ({
  players,
  teamIds,
  round,
  captainId,
}: {
  players: any[];
  teamIds: number[];
  round: number;
  captainId: number;
}) => {
  const team = teamIds.map((id) => players.find((p) => p.id === id));
  const captain = team.find((p) => p?.id === captainId);
  const supersub = team[15];
  const sub1 = team[16];
  const sub2 = team[17];
  const getPlayerScore = getPlayerScoreForRound(round);
  const getPlayerCost = getPlayerCostForRound(round);
  const getPlayerCostNew = getPlayerCostNewForRound(round);

  const teamPoints =
    team.reduce(
      (total, p) => total + (getPlayerScore(p) || 0),
      1 * getPlayerScore(captain) +
        2 * getPlayerScore(supersub) -
        getPlayerScore(sub1) / 2 -
        getPlayerScore(sub2) / 2,
    ) / 20;

  const teamCost =
    team.reduce((total, p) => total + 10 * (getPlayerCost(p) || 0), 0) / 10;
  const teamCostNew =
    team.reduce((total, p) => total + 10 * (getPlayerCostNew(p) || 0), 0) / 10;
  return (
    <div>
      <table>
        <thead>
          <tr>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {team.map((p, i) => (
            // by slot: players missing from the snapshot have no id
            <tr key={i}>
              <td className="pr-2">
                {i > 15 ? "(s)" : i === 15 ? "(S)" : i + 1}{" "}
                {p === captain ? "(c)" : ""}
              </td>
              <td className="pr-5">{p?.nom || "-"}</td>
              <td className="pr-5">{p?.trgclub || ""}</td>
              <td className="pr-2">{p ? getPlayerCost(p) : "-"}</td>
              <td className="text-right">
                {(getPlayerScore(p) *
                  (i > 15 ? 1 : i === 15 ? 6 : p === captain ? 4 : 2)) /
                  40 || ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <br />
      <div>
        Score: {teamPoints} - Cost: {teamCost} - Increase:{" "}
        {(teamCostNew * 10 - teamCost * 10) / 10}
      </div>
    </div>
  );
};

export default Team;
