import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { relieveFirstCard } from './cardRelief';
import { projectPlayer } from './projectPlayer';

const makeRound = (
  numero: number,
  cards: Record<string, number> = {},
  overrides = {},
) => ({
  numero,
  titulaire: true,
  remplacant: false,
  minutes: 80,
  points: '0',
  stats: [
    { libelle: 'lib_placages', total: 10 },
    ...Object.entries(cards).map(([card, total]) => ({
      libelle: `lib_carton_${card}`,
      total,
    })),
  ],
  ...overrides,
});

// ten tackles a match: 10 points, 0 with a yellow card
const average = (detail: any[], beforeRound = 10) =>
  projectPlayer({
    player: relieveFirstCard(
      { position: 'lib_pilier', stats: { detail } },
      beforeRound,
    ),
    isMatchHome: true,
    margin: 0,
    maxRound: beforeRound - 1,
  }).starterPlayerAverage;

describe('relieveFirstCard', () => {
  it('takes back the first yellow card only', () => {
    const detail = [
      makeRound(2, { jaune: 1 }),
      makeRound(1, { jaune: 1 }),
      makeRound(3),
    ];
    assert.equal(average(detail), 20 / 3);
  });

  it('takes back one of two yellow cards in a match', () => {
    assert.equal(average([makeRound(1, { jaune: 2 })]), 0);
  });

  for (const card of ['rouge', 'orange']) {
    it(`leaves out the match of a ${card} card and keeps yellow cards`, () => {
      const detail = [
        makeRound(1, { jaune: 1 }),
        makeRound(2, { [card]: 1 }),
        makeRound(3),
      ];
      assert.equal(average(detail), 5);
    });
  }

  it('ignores a red card of the predicted round or later', () => {
    const detail = [makeRound(1, { jaune: 1 }), makeRound(5, { rouge: 1 })];
    assert.equal(average(detail, 5), 10);
  });

  it('counts a first yellow card taken off the bench', () => {
    const bench = { titulaire: false, remplacant: true };
    const detail = [
      makeRound(1, { jaune: 1 }, bench),
      makeRound(2, { jaune: 1 }),
    ];
    assert.equal(average(detail), 0);
  });

  it('leaves the stored player unchanged', () => {
    const detail = [makeRound(1, { jaune: 1 })];
    average(detail);
    assert.equal(detail[0]!.stats[1]!.total, 1);
  });
});
