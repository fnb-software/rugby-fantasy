// Where the app keeps its data: the Vercel Blob store or, with LOCAL_DATA_DIR
// set on this computer, files in that folder under the same keys. Everything
// reads and writes through here. Added when the store was blocked.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as vercel from '@vercel/blob';

// never on Vercel, whose files do not last
const localDir = (): string | undefined =>
  process.env.VERCEL ? undefined : process.env.LOCAL_DATA_DIR;

export const isLocalData = (): boolean => Boolean(localDir());

// null for a key that holds nothing
export const get = async (
  key: string,
  options: Parameters<typeof vercel.get>[1],
): Promise<{
  statusCode: number;
  stream: ReadableStream<Uint8Array> | null;
} | null> => {
  const dir = localDir();
  if (!dir) return vercel.get(key, options);
  try {
    const body = await readFile(path.join(dir, key), 'utf8');
    return { statusCode: 200, stream: new Response(body).body };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
};

export const put = async (
  key: string,
  body: string,
  options: Parameters<typeof vercel.put>[2],
): Promise<void> => {
  const dir = localDir();
  if (!dir) {
    await vercel.put(key, body, options);
    return;
  }
  const file = path.join(dir, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
};
