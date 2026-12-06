import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPlayersBefore } from './playersBefore.js';

const makePlayer = (rounds: number[]) => ({
  id: 1,
  stats: { total: 5, detail: rounds.map((numero) => ({ numero })) },
});

describe('getPlayersBefore', () => {
  it('drops the round and the later ones', () => {
    const [p] = getPlayersBefore([makePlayer([1, 2, 3, 4])], 3);
    assert.deepEqual(p.stats.detail.map((r) => r.numero), [1, 2]);
  });

  it('keeps the rest of the stats and leaves the input alone', () => {
    const input = makePlayer([1, 2, 3]);
    const [p] = getPlayersBefore([input], 2);
    assert.equal(p.stats.total, 5);
    assert.equal(input.stats.detail.length, 3);
  });

  it('returns a player with nothing to drop as is', () => {
    const input = makePlayer([1, 2]);
    assert.equal(getPlayersBefore([input], 3)[0], input);
  });
});
