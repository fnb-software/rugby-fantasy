import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getLineupAdjustment } from '../../team-builder/lineupStrength';
import { getPlayedBackModel } from './unitStrength';

const makeGame = (numero: number, price: number) => ({
  numero,
  titulaire: true,
  valeuravant: price,
  minutes: 80,
  stats: [],
});
// eight forwards and thirteen backs a side, the first side dearer
const side = (club: string, base: number, price: number) =>
  Array.from({ length: 21 }, (_, i) => ({
    id: base + i,
    club,
    position: i < 8 ? 'lib_pilier' : 'lib_centre',
    stats: { detail: [1, 2].map((n) => makeGame(n, price)) },
  }));
const players = [...side('Pau', 0, 12), ...side('Lyon', 100, 10)];
const match = { clubdom: 'Pau', clubext: 'Lyon', but_dom: '', but_ext: '' };
const model = () =>
  getPlayedBackModel(players, { 1: [match], 2: [match] } as any, 2);

describe('getPlayedBackModel', () => {
  it('leaves forwards to the other modifier', () => {
    assert.equal(getLineupAdjustment(model(), players[0]!), null);
  });

  it('covers backs with a priced match', () => {
    assert.ok(getLineupAdjustment(model(), players[8]!));
  });
});
