// Turns a "feuillematch" response into the app's 18 slots:
// 0-14 starters, 15 supersub, 16-17 subs.
export type MyTeam = {
  teamIds: number[];
  captainId: number;
  // the team's score by the game's own points and multipliers
  gamePoints: number;
};

// round number -> team
export type MyTeams = Record<string, MyTeam>;

// Checks what a client sends before it is stored. Null if anything is off.
export const parseMyTeams = (body: unknown): MyTeams | null => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const entries = Object.entries(body);
  const teams: MyTeams = {};
  for (const [round, team] of entries) {
    const { teamIds, captainId, gamePoints } = (team ?? {}) as MyTeam;
    if (
      !/^([1-9]|[1-4]\d)$/.test(round) ||
      !Array.isArray(teamIds) ||
      teamIds.length !== 18 ||
      ![...teamIds, captainId, gamePoints].every(Number.isFinite)
    ) {
      return null;
    }
    teams[round] = { teamIds, captainId, gamePoints };
  }
  // an empty save would wipe the stored teams
  return entries.length ? teams : null;
};

export const getMyTeam = (body: any): MyTeam => {
  const postes: any[] = body?.feuille?.postes ?? [];
  const starters = postes
    .filter((p) => p.place === "terrain")
    .sort((a, b) => a.numplace - b.numplace);
  const bench = postes.filter((p) => p.place === "banc");
  const supersub = bench.find((p) => p.supersub);
  const subs = bench.filter((p) => p !== supersub);
  const captain = postes.find((p) => p.capitaine);
  if (starters.length !== 15 || !supersub || subs.length !== 2 || !captain) {
    throw new Error(body?.message ?? "not a complete team of 18");
  }
  return {
    // an empty slot has no id
    teamIds: [...starters, supersub, ...subs].map((p) => Number(p.id) || 0),
    captainId: Number(captain.id),
    // each slot's points are raw; tituremp is its multiplier (1, 2, 3 or 0.5)
    gamePoints:
      Math.round(
        postes.reduce(
          (sum, p) =>
            sum + (Number(p.points) || 0) * (Number(p.tituremp) || 0),
          0,
        ) * 100,
      ) / 100,
  };
};
