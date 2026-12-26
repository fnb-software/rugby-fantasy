// The squad panel's own figures, also kept with a saved team (compareTeams.ts).
// Slots: 0-14 starters, 15 supersub, 16-17 subs, 18-20 reserves.

type Scored = {
  id?: unknown;
  expectedStarterPoints: number;
  expectedSubPoints: number;
};

type Squad = (Scored | null | undefined)[];

// the locked captain if he starts, else the best starter; -1 without starters
export const getCaptainIndex = (players: Squad, lockedCaptainId: unknown) => {
  const starters = players.slice(0, 15);
  const locked = lockedCaptainId
    ? starters.findIndex((player) => player?.id === lockedCaptainId)
    : -1;
  if (locked !== -1) return locked;
  return starters.reduce(
    (bestIndex, player, index) =>
      player &&
      (bestIndex === -1 ||
        player.expectedStarterPoints >
          players[bestIndex]!.expectedStarterPoints)
        ? index
        : bestIndex,
    -1,
  );
};

export const getSquadPoints = (players: Squad, captainIndex: number) => {
  const sum = (from: number, to: number) =>
    players
      .slice(from, to)
      .reduce(
        (total, player) => total + (player?.expectedStarterPoints || 0),
        0,
      );
  const supersub = players[15];
  return (
    sum(0, 15) +
    (captainIndex !== -1 ? players[captainIndex]!.expectedStarterPoints : 0) +
    sum(16, 18) / 2 +
    (supersub
      ? Math.max(
          supersub.expectedSubPoints * 3,
          supersub.expectedStarterPoints / 2,
        )
      : 0)
  );
};
