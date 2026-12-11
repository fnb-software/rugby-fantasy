import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBenchRecord, isBigOffTheBench } from './benchRecord';

const makeGame = (overrides: Partial<Parameters<typeof getBenchRecord>[0][number]> = {}) => ({
  numero: 1,
  minutes: 30,
  titulaire: false,
  points: '10',
  ...overrides,
});

describe('getBenchRecord', () => {
  it('counts only games as a replacement, before the round', () => {
    const record = getBenchRecord(
      [
        makeGame({ numero: 1, points: '30' }),
        makeGame({ numero: 2, titulaire: true, points: '50' }),
        makeGame({ numero: 3, minutes: 0, points: '40' }),
        makeGame({ numero: 4, points: '26' }),
        makeGame({ numero: 5, points: '10' }),
      ],
      5,
    );
    assert.deepEqual(record, { games: 2, big: 2 });
  });

  it('counts 25 points as a big game', () => {
    assert.equal(getBenchRecord([makeGame({ points: '25' })], 9).big, 1);
  });
});

describe('isBigOffTheBench', () => {
  it('needs two bench games and a quarter of them big', () => {
    assert.deepEqual(
      [
        isBigOffTheBench({ games: 1, big: 1 }),
        isBigOffTheBench({ games: 4, big: 1 }),
        isBigOffTheBench({ games: 5, big: 1 }),
        isBigOffTheBench({ games: 2, big: 0 }),
      ],
      [false, true, false, false],
    );
  });
});
