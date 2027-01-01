// The latest text of a blob that gets overwritten. The plain address can be
// about a minute behind (the CDN), so a new one is tried first. If that read
// fails in any way, the plain read decides, errors included: a caller that
// falls back to seed data on null does so only when the plain read holds
// nothing.
import { get } from './blob';

export const readLatest = async (
  key: string,
  // replaced in tests
  read: typeof get = get,
): Promise<string | null> => {
  try {
    const latest = await textOf(
      await read(key, { access: 'public', fresh: true }),
    );
    if (latest !== null) return latest;
  } catch {
    // the plain read below
  }
  console.warn(`Could not read the latest ${key}, reading the plain address`);
  return textOf(await read(key, { access: 'public' }));
};

const textOf = async (
  result: Awaited<ReturnType<typeof get>>,
): Promise<string | null> =>
  result?.statusCode === 200 ? new Response(result.stream).text() : null;
