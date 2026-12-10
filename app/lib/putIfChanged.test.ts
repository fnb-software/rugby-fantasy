import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { putIfChanged } from './putIfChanged';

// how many writes saving { a: 1 } makes over `stored`
const writes = async (stored: () => string | null) => {
  let count = 0;
  const get = async () => {
    const text = stored();
    return text === null
      ? null
      : { statusCode: 200, stream: new Response(text).body };
  };
  const put = async () => {
    count += 1;
  };
  await putIfChanged('key', { a: 1 }, { get, put } as any);
  return count;
};

describe('putIfChanged', () => {
  it('does not write what is already stored', async () => {
    assert.equal(await writes(() => '{"a":1}'), 0);
  });

  it('writes a change', async () => {
    assert.equal(await writes(() => '{"a":2}'), 1);
  });

  it('writes when nothing is stored', async () => {
    assert.equal(await writes(() => null), 1);
  });

  it('writes when the read fails', async () => {
    const failing = () => {
      throw new Error('403');
    };
    assert.equal(await writes(failing), 1);
  });
});
