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
  // the part of gamePoints the supersub brought
  supersubPoints: number;
  // the part of gamePoints the captaincy added
  captainBonus: number;
};

// What the backtest's team scores compare with: neither the supersub nor the
// captain's bonus, which are judged on their own
export const getComparablePoints = ({
  gamePoints,
  supersubPoints,
  captainBonus,
}: MyTeam): number =>
  Math.round((gamePoints - supersubPoints - captainBonus) * 100) / 100;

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

// Two groups of ten are saved at most
export const MAX_TOP = 20;
// How many of the first group's top count as "the leaders" in the backtest
export const LEADER_COUNT = 3;

// What the extension sends: the rounds it did not find stored yet, `before` (the
// game's current round: it and later rounds are never kept, as the round is
// still changing) and the top players. A top player may come with no rounds,
// everything of theirs being stored already. Without `top`, the stored ones stay.
export type Picks = {
  sheets: TeamSheets;
  top: TopPicks[] | null;
  before: number | null;
};

export const parsePicks = (body: unknown): Picks | null => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { top = null, before = null, ...rounds } = body as {
    top?: unknown;
    before?: unknown;
  };
  const validBefore =
    before === null || (Number.isInteger(before) && (before as number) >= 1);
  // nothing new is fine once the round is known
  const sheets = Object.keys(rounds).length === 0 && before !== null
    ? {}
    : parseTeamSheets(rounds);
  const validTop =
    top === null ||
    (Array.isArray(top) &&
      top.length <= MAX_TOP &&
      top.every(
        (t) =>
          Number.isInteger(t?.groupId) &&
          Number.isInteger(t?.rank) &&
          Number.isInteger(t?.idjg) &&
          (Object.keys(t?.sheets ?? {}).length === 0 && before !== null
            ? t.sheets && typeof t.sheets === "object"
            : parseTeamSheets(t?.sheets)),
      ));
  if (!sheets || !validTop || !validBefore) return null;
  // keep nothing else about other people
  return {
    sheets,
    before: before as number | null,
    top:
      top === null
        ? null
        : (top as TopPicks[]).map(({ groupId, rank, idjg, sheets }) => ({
            groupId,
            rank,
            idjg,
            sheets,
          })),
  };
};

const keepBefore = (sheets: TeamSheets, before: number | null): TeamSheets =>
  Object.fromEntries(
    Object.entries(sheets).filter(
      ([round]) => before === null || Number(round) < before,
    ),
  );

// Adds what was sent to what is stored. The top players are the ones sent (who is
// in the top changes), each with the rounds stored for them before.
export const mergePicks = (stored: StoredPicks, picks: Picks): StoredPicks => {
  const { top: storedTop = [], ...storedSheets } = stored;
  const sheets = keepBefore({ ...storedSheets, ...picks.sheets }, picks.before);
  const top = picks.top
    ? picks.top.map((t) => ({
        ...t,
        sheets: keepBefore(
          {
            ...storedTop.find((s) => s.idjg === t.idjg)?.sheets,
            ...t.sheets,
          },
          picks.before,
        ),
      }))
    : storedTop.map((t) => ({ ...t, sheets: keepBefore(t.sheets, picks.before) }));
  // you are not one of the top players you compare with
  const withTeams = top.filter(
    (t) => Object.keys(t.sheets).length && !isSameTeam(t.sheets, sheets),
  );
  return (withTeams.length ? { ...sheets, top: withTeams } : sheets) as StoredPicks;
};

// The rounds stored, so the extension asks the game for the others only
export type StoredRounds = { own: number[]; top: Record<string, number[]> };

export const getStoredRounds = (stored: StoredPicks): StoredRounds => {
  const { top = [], ...sheets } = stored;
  const rounds = (s: TeamSheets) => Object.keys(s).map(Number);
  return {
    own: rounds(sheets as TeamSheets),
    top: Object.fromEntries(top.map((t) => [t.idjg, rounds(t.sheets)])),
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

// The leaders' group is group 1, or the first one saved when there is none; the
// league is the last other group saved (the friends' league)
const getGroups = (top: TopPicks[]) => {
  const leaders = top.some((t) => t.groupId === 1) ? 1 : top[0]?.groupId;
  const league = [...top].reverse().find((t) => t.groupId !== leaders)?.groupId;
  return { leaders, league };
};

// Game points, supersub and captain bonus left out, of each saved top player of a group, by round:
// the teams that are readable in it
const getGroupScores = (
  top: TopPicks[],
  groupId: number | undefined,
  maxRank = Infinity,
  mine?: TeamSheets,
) => {
  const scores: Record<string, number[]> = {};
  for (const leader of top.filter(
    (t) =>
      t.groupId === groupId &&
      t.rank <= maxRank &&
      !(mine && isSameTeam(t.sheets, mine)),
  )) {
    for (const [round, team] of Object.entries(
      readMyTeams(leader.sheets).teams,
    )) {
      (scores[round] ??= []).push(getComparablePoints(team));
    }
  }
  return scores;
};

// Average game points, supersub and captain bonus left out, of the top LEADER_COUNT of the leaders'
// group per round
export const getLeaderPoints = (
  top: TopPicks[],
  mine?: TeamSheets,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(
      getGroupScores(top, getGroups(top).leaders, LEADER_COUNT, mine),
    ).map(
      ([round, points]) => [
        round,
        points.reduce((sum, p) => sum + p, 0) / points.length,
      ],
    ),
  );

export type LeaderTeamList = { rank: number; teams: MyTeams };

// The teams of each of the top LEADER_COUNT of the leaders' group, by rank, you
// left out (so two of them when you are one). The ranks are those at the last
// save, whatever the round.
export const getEachLeader = (
  top: TopPicks[],
  mine?: TeamSheets,
): LeaderTeamList[] => {
  const groupId = getGroups(top).leaders;
  return top
    .filter(
      (t) =>
        t.groupId === groupId &&
        t.rank <= LEADER_COUNT &&
        !(mine && isSameTeam(t.sheets, mine)),
    )
    .sort((a, b) => a.rank - b.rank)
    .map((t) => ({ rank: t.rank, teams: readMyTeams(t.sheets).teams }));
};

// The best team of each round among the top LEADER_COUNT of the leaders' group,
// by game points; yours is left out like in getLeaderPoints
export const getLeaderTeams = (
  top: TopPicks[],
  mine?: TeamSheets,
): MyTeams => {
  const teams: MyTeams = {};
  for (const leader of getEachLeader(top, mine)) {
    for (const [round, team] of Object.entries(leader.teams)) {
      if (!teams[round] || team.gamePoints > teams[round].gamePoints) {
        teams[round] = team;
      }
    }
  }
  return teams;
};

// Best game points, supersub and captain bonus left out, per round among the saved top players of
// the league. Only the top of its general ranking is saved (10), so a better round
// may exist outside it.
// Your own team is left out (`mine`): the best of the others is what you compare
// with.
export const getLeagueBestPoints = (
  top: TopPicks[],
  mine?: TeamSheets,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(getGroupScores(top, getGroups(top).league, Infinity, mine)).map(
      ([round, points]) => [round, Math.max(...points)],
    ),
  );

// The teams of each saved top player of the league, you left out
export const getLeagueTeams = (
  top: TopPicks[],
  mine?: TeamSheets,
): MyTeams[] => {
  const groupId = getGroups(top).league;
  return top
    .filter(
      (t) => t.groupId === groupId && !(mine && isSameTeam(t.sheets, mine)),
    )
    .map((t) => readMyTeams(t.sheets).teams);
};

// The same players in every round both have: you, found in a ranking
export const isSameTeam = (a: TeamSheets, b: TeamSheets): boolean => {
  const common = Object.keys(a).filter((round) => round in b);
  const ids = (slots: Slot[]) =>
    slots.map((s) => `${s.place}${s.numplace}:${s.id}:${s.capitaine}`).join();
  return common.length > 0 && common.every((r) => ids(a[r]) === ids(b[r]));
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
  const worth = (s: Slot) =>
    (Number(s.points) || 0) * (Number(s.tituremp) || 0);
  const points = slots.reduce((sum, s) => sum + worth(s), 0);
  return {
    // an empty slot has no id
    teamIds: [...starters, supersub, ...subs].map((s) => Number(s.id) || 0),
    captainId: Number(captain.id) || 0,
    gamePoints: Math.round(points * 100) / 100,
    supersubPoints: Math.round(worth(supersub) * 100) / 100,
    // what the multiplier added over counting the captain once
    captainBonus:
      Math.round(
        (Number(captain.points) || 0) *
          Math.max((Number(captain.tituremp) || 0) - 1, 0) *
          100,
      ) / 100,
  };
};
