import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPriceBefore,
  getPriceModels,
  getPriceShrinkModifier,
  getPricePrior,
} from './priceShrink';

// a try is worth 10 points to a back
const makePlayer = (id: number, price: number, tries: number) => ({
  id,
  position: 'lib_ailier',
  valeur: price,
  stats: {
    detail: [
      {
        numero: 1,
        titulaire: true,
        valeuravant: price,
        valeurapres: price + 1,
        stats: [{ libelle: 'lib_essai', total: tries }],
      },
    ],
  },
});

describe('getPriceBefore', () => {
  it('uses the price before that round', () => {
    assert.equal(getPriceBefore(makePlayer(1, 12, 1), 1), 12);
  });

  it('uses the price after the latest earlier round when it has none', () => {
    assert.equal(getPriceBefore(makePlayer(1, 12, 1), 2), 13);
  });

  it('falls back to the current price without history', () => {
    assert.equal(getPriceBefore({ valeur: '9.5', stats: { detail: [] } }, 2), 9.5);
  });
});

describe('getPriceModels', () => {
  const players = Array.from({ length: 10 }, (_, i) =>
    makePlayer(i, 10 + i, i),
  );

  it('fits a line of average points on price per position', () => {
    const model = getPriceModels(players, 2).lib_ailier;
    // the price after round 1 is 11 + i, points 10 * i
    assert.ok(Math.abs(model.b - 10) < 1e-9);
    assert.ok(Math.abs(model.a + 110) < 1e-9);
  });

  it('gives no line to a position with too few players', () => {
    assert.deepEqual(getPriceModels(players.slice(0, 3), 2), {});
  });

  it('ignores the round being predicted and later ones', () => {
    assert.deepEqual(getPriceModels(players, 1), {});
  });

  it('prices a player by his position line', () => {
    const models = getPriceModels(players, 2);
    const prior = getPricePrior(models, makePlayer(99, 15, 0), 3);
    // after round 1 his price is 16: points 10 * (16 - 11)
    assert.ok(Math.abs(prior! - 50) < 1e-9);
  });

  it('fits the bench line on bench games only', () => {
    const bench = players.map((p) => ({
      ...p,
      stats: {
        detail: p.stats.detail.map((r) => ({
          ...r,
          titulaire: false,
          remplacant: true,
        })),
      },
    }));
    assert.deepEqual(getPriceModels(players, 2, { role: 'sub' }), {});
    assert.ok(getPriceModels(bench, 2, { role: 'sub' }).lib_ailier);
    assert.deepEqual(getPriceModels(bench, 2), {});
  });

  it('gives no prior for another position', () => {
    const models = getPriceModels(players, 2);
    assert.equal(
      getPricePrior(models, { ...makePlayer(99, 15, 0), position: 'lib_pilier' }, 3),
      undefined,
    );
  });
});

describe('getPriceShrinkModifier', () => {
  it('pulls the average toward the price with a weight of 5 matches', () => {
    assert.equal(getPriceShrinkModifier({ average: 10, count: 5, prior: 5 }), -2.5);
  });

  it('takes another weight', () => {
    assert.equal(
      getPriceShrinkModifier({ average: 18, count: 8, prior: 2, weight: 8 }),
      -8,
    );
  });

  it('is undefined without a price line', () => {
    assert.equal(
      getPriceShrinkModifier({ average: 10, count: 5, prior: undefined }),
      undefined,
    );
  });
});

describe('getPricePrior for the round to be played', () => {
  const models = { lib_ailier: { a: 0, b: 1 } };
  // last played round 1, price 13 after it, 11.5 today
  const player = { ...makePlayer(1, 12, 1), valeur: 11.5 };

  it("takes today's price over the one the last game left", () => {
    assert.equal(getPricePrior(models, player, 5, { live: true }), 11.5);
  });

  it('keeps the price before the round once it is played', () => {
    assert.equal(getPricePrior(models, player, 1, { live: true }), 12);
  });

  it('takes the price the last game left for a past round', () => {
    assert.equal(getPricePrior(models, player, 5), 13);
  });
});
