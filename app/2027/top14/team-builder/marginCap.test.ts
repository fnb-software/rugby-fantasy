import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clipMargins } from './marginCap.js';

describe('clipMargins', () => {
  it('holds big margins to the cap on both sides', () => {
    assert.deepEqual(clipMargins({ Pau: 14.5, Lyon: -14.5 }, 5), {
      Pau: 5,
      Lyon: -5,
    });
  });

  it('leaves margins within the cap as they are', () => {
    assert.deepEqual(clipMargins({ Pau: 3.5, Lyon: -3.5 }, 5), {
      Pau: 3.5,
      Lyon: -3.5,
    });
  });
});
