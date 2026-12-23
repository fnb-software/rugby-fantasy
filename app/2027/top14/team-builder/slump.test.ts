import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSlumpHint, getSlumpModifiers } from './slump.js';

// points are tackles: one point each
const makePlayer = (id: number, scores: number[], overrides = {}) => ({
  id,
  position: 'lib_34aile',
  stats: {
    detail: scores.map((total, i) => ({
      numero: i + 1,
      titulaire: true,
      stats: [{ libelle: 'lib_placages', total }],
    })),
  },
  ...overrides,
});

const others = Array.from({ length: 10 }, (_, i) =>
  makePlayer(100 + i, [10, 10, 10, 10]),
);

const modifiers = (scores: number[], round = 5) =>
  getSlumpModifiers([makePlayer(1, scores), ...others], round);

describe('getSlumpModifiers', () => {
  it('moves an outlier in a slump half way to the last two starts', () => {
    // average 30, last two 10
    assert.equal(modifiers([50, 50, 10, 10]).get(1), -10);
  });

  it('leaves an outlier still near their average', () => {
    assert.equal(modifiers([30, 30, 30, 30]).has(1), false);
  });

  it('leaves a slump by a player who is no outlier', () => {
    assert.equal(modifiers([10, 10, 2, 2]).has(1), false);
  });

  it('needs four earlier starts', () => {
    assert.equal(modifiers([80, 10, 10], 4).has(1), false);
  });

  it('ignores the round being predicted and later ones', () => {
    assert.equal(modifiers([30, 30, 30, 30, 0, 0]).has(1), false);
  });
});

describe('getSlumpHint', () => {
  const slump = { average: 40, recent: 12 };

  it('takes three quarters of the gap off the score', () => {
    assert.equal(getSlumpHint(slump).points, -21);
  });

  it('shrinks the loss as the price pull would', () => {
    assert.equal(getSlumpHint(slump, { count: 10, weight: 5 }).points, -14);
  });
});
