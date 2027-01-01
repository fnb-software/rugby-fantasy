import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { get } from './blob';
import { readLatest } from './readLatest';

mock.method(console, 'warn', () => {});

type Read = () => ReturnType<typeof get>;

const makeResult = (
  text: string,
  statusCode = 200,
): Awaited<ReturnType<typeof get>> => ({
  statusCode,
  stream: new Response(text).body,
});

const makeRead =
  (fresh: Read, plain: Read): typeof get =>
  (_, options) =>
    options.fresh ? fresh() : plain();

const plain: Read = async () => makeResult('plain');

const failures: Record<string, Read> = {
  throws: async () => {
    throw new Error('400');
  },
  'finds nothing': async () => null,
  'has another status': async () => makeResult('', 304),
  'breaks off in the body': async () => ({
    statusCode: 200,
    stream: new ReadableStream({
      start: (c) => c.error(new Error('cut')),
    }),
  }),
};

describe('readLatest', () => {
  it('gives the fresh read without making the plain one', async () => {
    const read = makeRead(
      async () => makeResult('fresh'),
      () => assert.fail('plain read'),
    );
    assert.equal(await readLatest('a.json', read), 'fresh');
  });

  for (const [name, fresh] of Object.entries(failures))
    it(`gives the plain read when the fresh one ${name}`, async () => {
      assert.equal(await readLatest('a.json', makeRead(fresh, plain)), 'plain');
    });

  it('gives null only when the plain read holds nothing', async () => {
    const nothing: Read = async () => null;
    assert.equal(await readLatest('a.json', makeRead(nothing, nothing)), null);
  });

  it('passes on an error of the plain read', async () => {
    const read = makeRead(failures['finds nothing']!, failures['throws']!);
    await assert.rejects(readLatest('a.json', read), /400/);
  });
});
