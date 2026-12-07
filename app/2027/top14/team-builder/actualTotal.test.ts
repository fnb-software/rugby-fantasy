import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getActualTotal } from './actualTotal';

const makePlayer = (id: number, started = true) => ({
  id,
  actual: { points: 10, minutes: 60, started },
});

// one player in `slot`, the other slots empty
const squadWith = (slot: number, player = makePlayer(1)) =>
  Array.from({ length: 21 }, (_, i) => (i === slot ? player : null));

const total = (slot: number, captainIndex = -1, started = true) =>
  getActualTotal(squadWith(slot, makePlayer(1, started)), captainIndex).total;

describe('getActualTotal', () => {
  it('counts a starter once and the captain twice', () => {
    assert.equal(total(0), 10);
    assert.equal(total(0, 0), 20);
  });

  it('counts the supersub triple off the bench and half as a starter', () => {
    assert.equal(total(15, -1, false), 30);
    assert.equal(total(15, -1, true), 5);
  });

  it('counts a sub half and a reserve not at all', () => {
    assert.equal(total(16), 5);
    assert.equal(total(18), 0);
  });

  it('says how many of the picked players appeared', () => {
    const squad = [makePlayer(1), { id: 2 }, null];
    const { appeared, picked } = getActualTotal(squad, 0);
    assert.deepEqual([appeared, picked], [1, 2]);
  });
});
