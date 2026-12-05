// Your real fantasy teams. The extension sends the game's slots, cut down to the
// fields of Slot, and the app does all the reading here, so a fix needs no
// extension update. Reading another field does need one, and a new save.

// One of the 18 "postes" of a "feuillematch" response
export type Slot = {
  place: "terrain" | "banc";
  numplace: number;
  id?: number;
  capitaine: boolean;
  supersub: number;
  // raw points of the player; tituremp is the multiplier (1, 2, 3 or 0.5)
  points?: number;
  tituremp?: string;
};

// A slot of the game is a whole player card, about ten times what is read
export const trimSlot = ({
  place,
  numplace,
  id,
  capitaine,
  supersub,
  points,
  tituremp,
}: Slot): Slot => ({
  place,
  numplace,
  id,
  capitaine,
  supersub,
  points,
  tituremp,
});

// round number -> slots, as stored
export type TeamSheets = Record<string, Slot[]>;

// One of the top players of one of your groups
export type TopPicks = {
  groupId: number;
  rank: number;
  idjg: number;
  sheets: TeamSheets;
};

// What is stored: your rounds, plus the leaders under "top"
export type StoredPicks = TeamSheets & { top?: TopPicks[] };

export type MyTeam = {
  // 0-14 starters, 15 supersub, 16-17 subs
  teamIds: number[];
  captainId: number;
  // the team's score by the game's own points and multipliers
  gamePoints: number;
};

// round number -> team
export type MyTeams = Record<string, MyTeam>;

// Checks what a client sends before it is stored. Deliberately says nothing
// about the slots' content, so what is stored can be read again after a fix.
export const parseTeamSheets = (body: unknown): TeamSheets | null => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const entries = Object.entries(body);
  const valid = entries.every(
    ([round, slots]) =>
      /^([1-9]|[1-4]\d)$/.test(round) &&
      Array.isArray(slots) &&
      slots.length > 0 &&
      slots.length <= 30 &&
      slots.every((slot) => slot && typeof slot === "object"),
  );
  // an empty save would wipe the stored teams
  return valid && entries.length ? (body as TeamSheets) : null;
};

export const parsePicks = (
  body: unknown,
): { sheets: TeamSheets; top: TopPicks[] } | null => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { top = [], ...rounds } = body as { top?: unknown };
  const sheets = parseTeamSheets(rounds);
  const validTop =
    Array.isArray(top) &&
    top.length <= 6 &&
    top.every(
      (t) =>
        Number.isInteger(t?.groupId) &&
        Number.isInteger(t?.rank) &&
        Number.isInteger(t?.idjg) &&
        parseTeamSheets(t?.sheets),
    );
  if (!sheets || !validTop) return null;
  // keep nothing else about other people
  return {
    sheets,
    top: (top as TopPicks[]).map(({ groupId, rank, idjg, sheets }) => ({
      groupId,
      rank,
      idjg,
      sheets,
    })),
  };
};

// Rounds whose slots do not make a team are left out and listed
export const readMyTeams = (
  sheets: TeamSheets,
): { teams: MyTeams; unreadable: number[] } => {
  const teams: MyTeams = {};
  const unreadable: number[] = [];
  for (const [round, slots] of Object.entries(sheets)) {
    const team = Array.isArray(slots) ? getMyTeam(slots) : null;
    if (team) teams[round] = team;
    else unreadable.push(Number(round));
  }
  return { teams, unreadable };
};

export const getMyTeam = (slots: Slot[]): MyTeam | null => {
  const starters = slots
    .filter((s) => s.place === "terrain")
    .sort((a, b) => a.numplace - b.numplace);
  const bench = slots.filter((s) => s.place === "banc");
  const supersub = bench.find((s) => s.supersub);
  const subs = bench.filter((s) => s !== supersub);
  const captain = slots.find((s) => s.capitaine);
  if (starters.length !== 15 || !supersub || subs.length !== 2 || !captain) {
    return null;
  }
  const points = slots.reduce(
    (sum, s) => sum + (Number(s.points) || 0) * (Number(s.tituremp) || 0),
    0,
  );
  return {
    // an empty slot has no id
    teamIds: [...starters, supersub, ...subs].map((s) => Number(s.id) || 0),
    captainId: Number(captain.id) || 0,
    gamePoints: Math.round(points * 100) / 100,
  };
};
