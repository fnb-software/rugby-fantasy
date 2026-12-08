// Referees saved from the admin page, shared by all users. One blob per round,
// keyed by home club.
import 'server-only';
import { get, put } from '@vercel/blob';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const refereeBlobKey = (round: number): string =>
  `top14-2027/${PREFIX}referees/round-${round}.json`; // TODO dynamic year

export const getSavedReferees = async (
  round: number,
): Promise<Record<string, string>> => {
  const result = await get(refereeBlobKey(round), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  return JSON.parse(await new Response(result.stream).text());
};

export const saveReferees = async (
  round: number,
  referees: Record<string, string>,
): Promise<void> => {
  await put(refereeBlobKey(round), JSON.stringify(referees), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};
