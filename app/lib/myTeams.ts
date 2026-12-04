// Each user's real fantasy teams, one blob per user, written by the extension.
import 'server-only';
import { get, put } from '@vercel/blob';
import type { MyTeams } from '../2027/top14/myTeam';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const myTeamsBlobKey = (userId: string): string =>
  `my-teams/2027/${PREFIX}${userId}.json`; // TODO dynamic year

export const getMyTeams = async (userId: string): Promise<MyTeams> => {
  const result = await get(myTeamsBlobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  const text = await new Response(result.stream).text();
  return JSON.parse(text) as MyTeams;
};

// Replaces everything: the game is the source of truth and the extension sends
// all rounds each time, so there is nothing to read back and merge.
export const saveMyTeams = async (
  userId: string,
  teams: MyTeams,
): Promise<void> => {
  await put(myTeamsBlobKey(userId), JSON.stringify(teams), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};
