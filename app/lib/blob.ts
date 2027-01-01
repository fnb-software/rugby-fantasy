// Where the app keeps its data: the Vercel Blob store or, with LOCAL_DATA_DIR
// set on this computer, files in that folder under the same keys. Everything
// reads and writes through here. Added when the store was blocked.
import { randomUUID } from 'node:crypto';
import { mkdir, open, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as vercel from '@vercel/blob';

// never on Vercel, whose files do not last
const localDir = (): string | undefined =>
  process.env.VERCEL ? undefined : process.env.LOCAL_DATA_DIR;

export const isLocalData = (): boolean => Boolean(localDir());

// null for a key that holds nothing. `uploadedAt` is when what was read was
// written (a local file's modification time), from the same read; not given
// when the store does not say.
// `fresh` reads the store's public blob at a new address, which the CDN has no
// copy of; local files are always the latest.
export const get = async (
  key: string,
  options: Parameters<typeof vercel.get>[1] & { fresh?: boolean },
): Promise<{
  statusCode: number;
  stream: ReadableStream<Uint8Array> | null;
  uploadedAt?: Date;
} | null> => {
  const dir = localDir();
  if (!dir) {
    const { fresh, ...rest } = options;
    const result = await vercel.get(fresh ? freshUrl(key) : key, rest);
    if (!result) return null;
    const { statusCode, stream, headers, blob } = result;
    // without the header the SDK gives the time of the read instead
    return headers.get('last-modified')
      ? { statusCode, stream, uploadedAt: blob.uploadedAt }
      : { statusCode, stream };
  }
  try {
    const file = await open(path.join(dir, key), 'r');
    try {
      const { mtime } = await file.stat();
      const body = await file.readFile('utf8');
      return {
        statusCode: 200,
        stream: new Response(body).body,
        uploadedAt: mtime,
      };
    } finally {
      await file.close();
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
};

// `?cache=0`, which the SDK's `useCache: false` adds, is refused by the CDN.
export const freshUrl = (
  key: string,
  token = process.env.BLOB_READ_WRITE_TOKEN,
): string => {
  // the store id, where the SDK takes it from
  const storeId = token?.split('_')[3];
  if (!storeId) throw new Error('No store id in the blob token');
  return `https://${storeId}.public.blob.vercel-storage.com/${key}?v=${randomUUID()}`;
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
