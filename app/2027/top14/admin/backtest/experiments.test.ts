import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clipMargins, getHalfWayMargins } from './experiments.js';

describe('getHalfWayMargins', () => {
  it('moves each side half way to the price margin', () => {
    const result = getHalfWayMargins(
      { Pau: 10, Lyon: -10 },
      { Pau: 2, Lyon: -2 },
    );
    assert.deepEqual(result, { Pau: 6, Lyon: -6 });
  });

  it('keeps the bookmaker margin where there is no price margin', () => {
    assert.deepEqual(getHalfWayMargins({ Pau: 10 }, {}), { Pau: 10 });
  });
});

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
