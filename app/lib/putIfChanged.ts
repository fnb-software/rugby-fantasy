// Saves a JSON blob only when it differs from what is stored. A `put` is an
// Advanced Operation, of which the store has 2,000 a month; the read before it
// is not. The read goes through the CDN, which may be about a minute behind.
import { get, put } from './blob';

export const putIfChanged = async (
  key: string,
  value: unknown,
  // replaced in tests
  blob: { get: typeof get; put: typeof put } = { get, put },
): Promise<void> => {
  const body = JSON.stringify(value);
  if ((await readText(key, blob.get)) === body) return;
  await blob.put(key, body, {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};

// null when there is nothing to compare with, so that the save goes ahead
const readText = async (
  key: string,
  read: typeof get,
): Promise<string | null> => {
  try {
    const result = await read(key, { access: 'public' });
    if (!result || result.statusCode !== 200) return null;
    return await new Response(result.stream).text();
  } catch {
    return null;
  }
};
