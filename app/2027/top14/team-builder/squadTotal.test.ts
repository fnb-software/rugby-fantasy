import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getCaptainIndex, getSquadPoints } from './squadTotal';

const makePlayer = (id: number, starter: number, sub = 0) => ({
  id,
  expectedStarterPoints: starter,
  expectedSubPoints: sub,
});

// two starters, a supersub, a sub and a reserve
const squad = Array.from({ length: 21 }, (_, i) =>
  i === 0
    ? makePlayer(1, 10)
    : i === 1
    ? makePlayer(2, 20)
    : i === 15
    ? makePlayer(3, 8, 5)
    : i === 16
    ? makePlayer(4, 6)
    : i === 18
    ? makePlayer(5, 100)
    : null,
);

describe('getCaptainIndex', () => {
  it('takes the best starter', () => {
    assert.equal(getCaptainIndex(squad, null), 1);
  });

  it('takes the locked captain when he starts', () => {
    assert.equal(getCaptainIndex(squad, 1), 0);
  });

  it('ignores a lock on a player who does not start', () => {
    assert.equal(getCaptainIndex(squad, 3), 1);
  });
});

describe('getSquadPoints', () => {
  it('counts the captain twice, supersub ×3, subs half, no reserves', () => {
    assert.equal(getSquadPoints(squad, 1), 10 + 20 + 20 + 3 + 15);
  });
});
