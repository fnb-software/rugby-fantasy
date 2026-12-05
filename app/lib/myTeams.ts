// Each user's real fantasy teams, one blob per user, written by the extension.
import 'server-only';
import { get, put } from '@vercel/blob';
import {
  readMyTeams,
  type MyTeams,
  type StoredPicks,
  type TeamSheets,
  type TopPicks,
} from '../2027/top14/myTeam';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const myTeamsBlobKey = (userId: string): string =>
  `my-teams/2027/${PREFIX}${userId}.json`; // TODO dynamic year

export const getMyTeams = async (userId: string): Promise<MyTeams> => {
  const result = await get(myTeamsBlobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  const text = await new Response(result.stream).text();
  const { top: _, ...sheets } = JSON.parse(text) as StoredPicks;
  return readMyTeams(sheets as TeamSheets).teams;
};

// Replaces everything: the game is the source of truth and the extension sends
// all rounds each time, so there is nothing to read back and merge.
export const saveTeamSheets = async (
  userId: string,
  sheets: TeamSheets,
  top: TopPicks[],
): Promise<void> => {
  const stored = top.length ? { ...sheets, top } : sheets;
  await put(myTeamsBlobKey(userId), JSON.stringify(stored), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};
