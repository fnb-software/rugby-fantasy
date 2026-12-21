import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getHalfWayMargins } from './experiments.js';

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
