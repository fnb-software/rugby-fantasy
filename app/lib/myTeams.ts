// Each user's real fantasy teams, one blob per user, written by the extension.
import 'server-only';
import { get } from './blob';
import {
  getEachLeader,
  getLeagueTeams,
  getStoredRounds,
  mergePicks,
  readMyTeams,
  type Picks,
  type StoredRounds,
  type LeaderTeamList,
  type MyTeams,
  type StoredPicks,
  type TeamSheets,
} from '../2027/top14/myTeam';
import {
  getLeaderPoints,
  getLeaderTeams,
  getLeagueBestPoints,
  type SnapshotPlayer,
} from '../2027/top14/myTeamScore';
import { putIfChanged } from './putIfChanged';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const myTeamsBlobKey = (userId: string): string =>
  `my-teams/2027/${PREFIX}${userId}.json`; // TODO dynamic year

const readStored = async (userId: string): Promise<StoredPicks> => {
  const result = await get(myTeamsBlobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  return JSON.parse(await new Response(result.stream).text()) as StoredPicks;
};

export const getMyTeams = async (userId: string): Promise<MyTeams> => {
  const { top: _, ...sheets } = await readStored(userId);
  return readMyTeams(sheets as TeamSheets).teams;
};

export const getStoredRoundsOf = async (
  userId: string,
): Promise<StoredRounds> => getStoredRounds(await readStored(userId));

// What the leaders scored each round, on average, and the best of the league's
// top players, scored on the user's player snapshot
export const getLeaders = async (
  userId: string,
  players: SnapshotPlayer[],
): Promise<{
  leaders: Record<string, number>;
  league: Record<string, number>;
  each: LeaderTeamList[];
  leagueTeams: MyTeams[];
}> => {
  const result = await get(myTeamsBlobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200)
    return { leaders: {}, league: {}, each: [], leagueTeams: [] };
  const { top = [], ...mine } = JSON.parse(
    await new Response(result.stream).text(),
  ) as StoredPicks;
  return {
    leaders: getLeaderPoints(top, players, mine as TeamSheets),
    league: getLeagueBestPoints(top, players, mine as TeamSheets),
    each: getEachLeader(top, mine as TeamSheets),
    leagueTeams: getLeagueTeams(top, mine as TeamSheets),
  };
};

// The best team of the top 3 leaders for each round, yours left out
export const getLeaderTeamsOf = async (
  userId: string,
  players: SnapshotPlayer[],
): Promise<MyTeams> => {
  const result = await get(myTeamsBlobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  const { top = [], ...mine } = JSON.parse(
    await new Response(result.stream).text(),
  ) as StoredPicks;
  return getLeaderTeams(top, players, mine as TeamSheets);
};

// Adds what the extension sent to what is stored. A read-modify-write over a
// cached blob: one save at a time, as the extension does.
export const saveTeamSheets = async (
  userId: string,
  picks: Picks,
): Promise<StoredPicks> => {
  const stored = mergePicks(await readStored(userId), picks);
  await putIfChanged(myTeamsBlobKey(userId), stored);
  return stored;
};
