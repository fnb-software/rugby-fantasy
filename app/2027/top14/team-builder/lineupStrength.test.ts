import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getLineupAdjustment,
  getLineupModel,
  getLineupModifier,
  type LineupModel,
} from './lineupStrength';
import { blendAverage } from '../admin/backtest/backtest';

const ROUND = 15;
const match = (clubdom: string, clubext: string, margin: number) => ({
  clubdom,
  clubext,
  but_dom: 30 + margin,
  but_ext: 30,
});
// the two clubs host in turn; the richer one is 20 better than the poorer
const fixtures = Object.fromEntries(
  Array.from({ length: ROUND }, (_, i) => [
    i + 1,
    [i % 2 ? match('Poor', 'Rich', -15) : match('Rich', 'Poor', 25)],
  ]),
);
// 23 players a club, each making a tackle per point: more at home
const players = ['Rich', 'Poor'].flatMap((club, c) =>
  Array.from({ length: 23 }, (_, i) => ({
    id: c * 100 + i,
    club,
    position: 'lib_pilier',
    stats: {
      detail: Array.from({ length: ROUND - 1 }, (_, r) => ({
        numero: r + 1,
        titulaire: i < 15,
        remplacant: i >= 15,
        valeuravant: club === 'Rich' ? '20' : '10',
        stats: [
          {
            libelle: 'lib_placages',
            total: (r % 2 === 0) === (club === 'Rich') ? 20 : 10,
          },
        ],
      })),
    },
  })),
);

const model = getLineupModel({
  players,
  fixtures,
  round: ROUND,
  margins: { Rich: 25 },
});

describe('getLineupModel', () => {
  it('measures points per point of line-up margin within players', () => {
    // 10 more points for a line-up margin 10 higher (home against away)
    assert.ok(Math.abs(model.rate - 1) < 1e-9);
  });

  it('averages the line-up margin of earlier starts', () => {
    // seven home games at +25 and seven away at +15
    assert.ok(Math.abs(model.usual[0]! - 20) < 1e-9);
  });

  it('gives a player without a start no usual margin', () => {
    assert.equal(model.usual[15], 0);
  });

  it('turns the coming margin round for the away club', () => {
    assert.deepEqual(model.next, { Rich: 25, Poor: -25 });
  });
});

describe('getLineupAdjustment', () => {
  const small: LineupModel = { rate: 0.1, usual: { 1: 10 }, next: { A: -5 } };

  it('takes off the past and adds the coming match', () => {
    assert.deepEqual(getLineupAdjustment(small, { id: 1, club: 'A' }), {
      past: 1,
      coming: -0.5,
    });
  });

  it('leaves a player without an earlier game as they are', () => {
    assert.deepEqual(getLineupAdjustment(small, { id: 2, club: 'A' }), {
      past: 0,
      coming: 0,
    });
  });

  it('is null without a line-up margin for the match', () => {
    assert.equal(getLineupAdjustment(small, { id: 1, club: 'B' }), null);
  });
});

describe('getLineupModifier', () => {
  const adjustment = { past: 2, coming: 1 };

  it('is the coming less the past for an average used as it is', () => {
    assert.equal(
      getLineupModifier({ adjustment, count: 4, weight: 0 }),
      -1,
    );
  });

  it('equals correcting the average before it is mixed', () => {
    const mix = (average: number) =>
      blendAverage({ average, count: 3, typical: 12, weight: 5 });
    const direct = mix(20 - adjustment.past) + adjustment.coming;
    const modified =
      mix(20) + getLineupModifier({ adjustment, count: 3, weight: 5 });
    assert.ok(Math.abs(direct - modified) < 1e-9);
  });
});
