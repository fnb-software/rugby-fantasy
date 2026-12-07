import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getViewedRound } from './viewedRound';

const view = (requested?: string) => getViewedRound(requested, 5, [1, 2, 5, 6]);

describe('getViewedRound', () => {
  it('uses the round asked for', () => {
    assert.equal(view('2'), 2);
  });

  it("falls back to the admin's round without one", () => {
    assert.equal(view(undefined), 5);
  });

  it('ignores a round without fixtures', () => {
    assert.equal(view('27'), 5);
    assert.equal(view('abc'), 5);
  });
});
