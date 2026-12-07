import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getActualAppearance } from './actualAppearance';

const makePlayer = (overrides = {}) => ({
  stats: {
    detail: [
      {
        numero: 3,
        titulaire: false,
        remplacant: true,
        points: '12.5',
        minutes: 25,
        ...overrides,
      },
    ],
  },
});

describe('getActualAppearance', () => {
  it("gives the game's points, minutes and role for the round", () => {
    assert.deepEqual(getActualAppearance(makePlayer(), 3), {
      points: 12.5,
      minutes: 25,
      started: false,
    });
  });

  it('ignores other rounds', () => {
    assert.equal(getActualAppearance(makePlayer(), 4), undefined);
  });

  it('is empty for a player who neither started nor came on', () => {
    const player = makePlayer({ remplacant: false });
    assert.equal(getActualAppearance(player, 3), undefined);
  });

  it('is empty before the game has scored the appearance', () => {
    const player = makePlayer({ points: '' });
    assert.equal(getActualAppearance(player, 3), undefined);
  });
});
