import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPositionRanks,
  getPositionShortlist,
  getShortlistSize,
  getSlotCount,
} from './positionRanks.js';

const makePlayer = (overrides = {}) => ({
  id: 1,
  position: 'lib_34aile',
  isTeamsheetStarter: true,
  isTeamsheetSub: false,
  expectedStarterPoints: 10,
  expectedSubPoints: 0,
  ...overrides,
});

describe('getShortlistSize', () => {
  it('is 5 for one slot, 8 for two and 10 for three', () => {
    assert.deepEqual([1, 2, 3].map(getShortlistSize), [5, 8, 10]);
  });

  it('follows the formation: one fullback, two wings, three in the back row', () => {
    assert.deepEqual(
      ['lib_arriere', 'lib_34aile', 'lib_3emeligne'].map(getSlotCount),
      [1, 2, 3],
    );
  });
});

describe('getPositionRanks', () => {
  it('ranks teamsheet starters of a position by expected starter points', () => {
    const ranks = getPositionRanks([
      makePlayer({ id: 1, expectedStarterPoints: 10 }),
      makePlayer({ id: 2, expectedStarterPoints: 30 }),
      makePlayer({ id: 3, expectedStarterPoints: 20, position: 'lib_pilier' }),
    ]);
    assert.deepEqual(ranks.get(2), { rank: 1, of: 2 });
    assert.deepEqual(ranks.get(1), { rank: 2, of: 2 });
    assert.equal(ranks.get(3)?.of, 1);
  });

  it('leaves the bench out', () => {
    const ranks = getPositionRanks([
      makePlayer({ id: 1, isTeamsheetStarter: false, isTeamsheetSub: true }),
    ]);
    assert.equal(ranks.has(1), false);
  });

  it('gives equal scores the same rank', () => {
    const ranks = getPositionRanks([
      makePlayer({ id: 1, expectedStarterPoints: 10 }),
      makePlayer({ id: 2, expectedStarterPoints: 10 }),
      makePlayer({ id: 3, expectedStarterPoints: 5 }),
    ]);
    assert.equal(ranks.get(1)?.rank, 1);
    assert.equal(ranks.get(2)?.rank, 1);
    assert.equal(ranks.get(3)?.rank, 3);
  });

  it('leaves out players who are not on a teamsheet', () => {
    const ranks = getPositionRanks([
      makePlayer({ id: 1, isTeamsheetStarter: false }),
    ]);
    assert.equal(ranks.has(1), false);
  });
});

describe('getPositionShortlist', () => {
  const wings = Array.from({ length: 12 }, (_, i) =>
    makePlayer({ id: i + 1, expectedStarterPoints: i }),
  );

  it('takes the best 8 starters for the two wing slots', () => {
    const list = getPositionShortlist(wings, 'lib_34aile');
    assert.equal(list.length, 8);
    assert.equal(list[0].id, 12);
  });

  it('takes only 5 for the fullback', () => {
    const fullbacks = wings.map((p) => ({ ...p, position: 'lib_arriere' }));
    assert.equal(getPositionShortlist(fullbacks, 'lib_arriere').length, 5);
  });
});
