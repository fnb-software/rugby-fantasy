// Stadium and kick-off of each match, read from allrugby at the teamsheet import
// and shared by all users. One blob per round, keyed by home club.
import 'server-only';
import { get, put } from '@vercel/blob';
import type { MatchInfo } from '../2027/top14/weather';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const matchInfoBlobKey = (round: number): string =>
  `top14-2027/${PREFIX}matches/round-${round}.json`; // TODO dynamic year

export const getMatchInfo = async (
  round: number,
): Promise<Record<string, MatchInfo>> => {
  const result = await get(matchInfoBlobKey(round), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  return JSON.parse(await new Response(result.stream).text());
};

// A match whose page was not found this time keeps what is stored
export const saveMatchInfo = async (
  round: number,
  info: Record<string, MatchInfo>,
): Promise<void> => {
  if (!Object.keys(info).length) return;
  await put(
    matchInfoBlobKey(round),
    JSON.stringify({ ...(await getMatchInfo(round)), ...info }),
    {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    },
  );
};
