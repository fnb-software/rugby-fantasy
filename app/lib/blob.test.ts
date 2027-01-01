import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { freshUrl, get, isLocalData, put } from './blob';

const options = { access: 'public' } as const;
let dir = '';
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'local-data-'));
  process.env.LOCAL_DATA_DIR = dir;
});
after(async () => {
  delete process.env.LOCAL_DATA_DIR;
  await rm(dir, { recursive: true, force: true });
});

describe('local data', () => {
  it('reads back what was saved under a nested key', async () => {
    await put('a/b/c.json', '{"x":1}', options);
    const result = await get('a/b/c.json', options);
    assert.equal(await new Response(result!.stream).text(), '{"x":1}');
  });

  it('gives when a file was last written', async () => {
    await put('when.json', '{}', options);
    const at = new Date('2026-01-02T03:04:05Z');
    await utimes(path.join(dir, 'when.json'), at, at);
    const result = await get('when.json', options);
    assert.deepEqual(result?.uploadedAt, at);
  });

  it('reads the same file when asked for a fresh copy', async () => {
    await put('fresh.json', '{"x":2}', options);
    const result = await get('fresh.json', { ...options, fresh: true });
    assert.equal(await new Response(result!.stream).text(), '{"x":2}');
  });

  it('returns null for a key that holds nothing', async () => {
    assert.equal(await get('none.json', options), null);
  });

  it('is never used on Vercel', () => {
    process.env.VERCEL = '1';
    const used = isLocalData();
    delete process.env.VERCEL;
    assert.equal(used, false);
  });
});

describe('freshUrl', () => {
  const token = 'vercel_blob_rw_StoreId_secret';

  it('is the public address of the key with a new query each time', () => {
    const first = new URL(freshUrl('a/b.json', token));
    const second = new URL(freshUrl('a/b.json', token));
    assert.equal(
      first.origin + first.pathname,
      'https://storeid.public.blob.vercel-storage.com/a/b.json',
    );
    assert.notEqual(first.search, second.search);
  });

  it('throws without a store id', () => {
    assert.throws(() => freshUrl('a.json', 'nonsense'));
  });
});
