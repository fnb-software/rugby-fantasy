import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBreak } from './backAfterBreak';

const makeGame = (numero: number, overrides: Record<string, unknown> = {}) => ({
  numero,
  remplacant: true,
  valeuravant: 13,
  valeurapres: 13,
  ...overrides,
});

const makePlayer = (detail: any[] = [], valeur = '10.0') => ({
  valeur,
  stats: { detail },
});

describe('getBreak', () => {
  it('estimates the opening price of a player without a game', () => {
    assert.deepEqual(getBreak(makePlayer([], '10.8'), 5), {
      price: 12,
      lastRound: undefined,
    });
  });

  it('ignores rows for rounds not played', () => {
    const player = makePlayer([{ numero: 4 }], '12.0');
    assert.ok(getBreak(player, 5));
  });

  it('estimates back from the first game when it is the round itself', () => {
    const player = makePlayer([makeGame(5, { valeuravant: 12.8 })]);
    assert.equal(getBreak(player, 5)?.price, 14);
  });

  it('uses the price the last game left, without decay', () => {
    const player = makePlayer([makeGame(2, { valeurapres: 11.9 })], '15.0');
    assert.equal(getBreak(player, 8), undefined);
  });

  it('lists a player whose last game is 5 rounds back', () => {
    assert.equal(getBreak(makePlayer([makeGame(3)]), 8)?.lastRound, 3);
  });

  it('leaves out a player seen in the last 4 rounds', () => {
    assert.equal(getBreak(makePlayer([makeGame(4)]), 8), undefined);
  });

  it('lists nobody in round 1', () => {
    assert.equal(getBreak(makePlayer([], '20.0'), 1), undefined);
  });

  it('asks for 14 or more in rounds 2 to 4', () => {
    assert.equal(getBreak(makePlayer([], '13.0'), 4), undefined);
    assert.equal(getBreak(makePlayer([], '13.1'), 4)?.price, 14);
  });

  it('leaves out anyone with a game in rounds 2 to 4', () => {
    const player = makePlayer([makeGame(1, { valeurapres: 20 })]);
    assert.equal(getBreak(player, 4), undefined);
  });
});
