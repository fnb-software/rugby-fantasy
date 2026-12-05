// Bookmaker margins, shared by all users. One blob per round, so saving a round
// never rewrites another.
import 'server-only';
import { get, put } from '@vercel/blob';
import type { RoundOdds } from '../2027/top14/bookmakerOdds';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const oddsBlobKey = (round: number): string =>
  `top14-2027/${PREFIX}odds/round-${round}.json`; // TODO dynamic year

export const getRoundOdds = async (round: number): Promise<RoundOdds> => {
  const result = await get(oddsBlobKey(round), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  const text = await new Response(result.stream).text();
  return JSON.parse(text) as RoundOdds;
};

export const saveRoundOdds = async (
  round: number,
  odds: RoundOdds,
): Promise<void> => {
  await put(oddsBlobKey(round), JSON.stringify(odds), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};
