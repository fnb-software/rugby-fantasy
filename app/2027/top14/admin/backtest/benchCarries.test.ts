import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { withBenchCarries } from './benchCarries';

const makeGame = (numero: number, carries: number) => ({
  numero,
  minutes: 80,
  stats: [{ libelle: 'lib_coursesballon', total: carries }],
});
const players = [
  { id: 1, stats: { detail: [makeGame(1, 20)] } },
  // the round being picked must not count
  { id: 2, stats: { detail: [makeGame(1, 2), makeGame(2, 50)] } },
  { id: 3, stats: { detail: [makeGame(1, 40)] } },
];
const predictions = [
  { id: 1, isTeamsheetStarter: false, expectedSubPoints: 10 },
  { id: 2, isTeamsheetStarter: false, expectedSubPoints: 10 },
  { id: 3, isTeamsheetStarter: true, expectedSubPoints: 10 },
] as any[];
const scores = () =>
  withBenchCarries(predictions, players, 2).map((p) => p.expectedSubPoints);

describe('withBenchCarries', () => {
  it('moves bench players one standard deviation either way', () => {
    assert.deepEqual(scores().slice(0, 2), [11, 9]);
  });

  it('leaves starters alone', () => {
    assert.equal(scores()[2], 10);
  });

  it('changes nothing without earlier games', () => {
    assert.deepEqual(withBenchCarries(predictions, players, 1), predictions);
  });
});
