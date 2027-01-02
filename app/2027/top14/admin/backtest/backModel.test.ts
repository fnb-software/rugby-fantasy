import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBackAdjustment, type BackModel } from './backModel';

describe('getBackAdjustment', () => {
  const small: BackModel = { rate: 0.1, usual: { 1: 10 }, next: { A: -5 } };

  it('takes off the past and adds the coming match', () => {
    assert.deepEqual(getBackAdjustment(small, { id: 1, club: 'A' }), {
      past: 1,
      coming: -0.5,
    });
  });

  it('leaves a player without an earlier game as they are', () => {
    assert.deepEqual(getBackAdjustment(small, { id: 2, club: 'A' }), {
      past: 0,
      coming: 0,
    });
  });

  it('is null without a margin for the match', () => {
    assert.equal(getBackAdjustment(small, { id: 1, club: 'B' }), null);
  });
});
