import 'server-only';
import { get } from './blob';
import { cache } from 'react';

const PREFIX = process.env.BLOB_PREFIX ?? '';

export const blobKey = (userId: string): string =>
  `players/2027/${PREFIX}${userId}.json`; // TODO dynamic year

export const playersTag = (userId: string): string => `players:${userId}`;

type Snapshot = {
  players: unknown[];
  // when it was last written, which the extension does in one upload; not
  // given when the store does not say
  uploadedAt?: Date;
};

const fetchFromBlob = async (userId: string): Promise<Snapshot> => {
  const result = await get(blobKey(userId), { access: 'public' });
  if (!result || result.statusCode !== 200) return { players: [] };
  const text = await new Response(result.stream).text();
  return {
    players: JSON.parse(text) as unknown[],
    uploadedAt: result.uploadedAt,
  };
};

export const getPlayerSnapshot = cache(fetchFromBlob);

export const getPlayers = async (userId: string): Promise<unknown[]> =>
  (await getPlayerSnapshot(userId)).players;

// The snapshot of the season that ended in `year`, or null where none is stored
export const getPastPlayers = async (
  userId: string,
  year: number,
): Promise<unknown[] | null> => {
  const result = await get(`players/${year}/${PREFIX}${userId}.json`, {
    access: 'public',
  });
  if (!result) return null;
  if (result.statusCode !== 200) {
    throw new Error(`Players of ${year}: status ${result.statusCode}`);
  }
  return JSON.parse(await new Response(result.stream).text()) as unknown[];
};
