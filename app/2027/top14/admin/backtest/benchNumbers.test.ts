import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WITH_HOOKER, withBenchNumbers } from './benchNumbers';

// invented names
const makePlayer = (id: number, nom: string) => ({
  id,
  nom,
  nomcomplet: nom,
  club: 'Pau',
});
const makePrediction = (id: number, isTeamsheetStarter = false) =>
  ({ id, isTeamsheetStarter }) as any;

const players = [
  makePlayer(1, 'Jean Exemple'),
  makePlayer(2, 'Paul Testeur'),
  makePlayer(3, 'Marc Modele'),
  makePlayer(4, 'Luc Banc'),
];
const lineups = {
  '3': {
    Pau: {
      starters: [],
      subs: [
        { number: 16, name: 'Jean EXEMPLE' },
        { number: 19, name: 'Paul TESTEUR' },
        { number: 22, name: 'Marc MODELE' },
      ],
    },
  },
};

describe('withBenchNumbers', () => {
  it('keeps shirts 18 to 20 and drops the other bench numbers', () => {
    const kept = withBenchNumbers(
      [makePrediction(1), makePrediction(2), makePrediction(3)],
      players,
      lineups,
      3,
    );
    assert.deepEqual(
      kept.map((p) => p.id),
      [2],
    );
  });

  it('can keep the hooker\'s shirt too', () => {
    const kept = withBenchNumbers(
      [makePrediction(1), makePrediction(2), makePrediction(3)],
      players,
      lineups,
      3,
      WITH_HOOKER,
    );
    assert.deepEqual(
      kept.map((p) => p.id),
      [1, 2],
    );
  });

  it('keeps starters and a bench the lineups do not settle', () => {
    const kept = withBenchNumbers(
      [makePrediction(1, true), makePrediction(4)],
      players,
      lineups,
      3,
    );
    assert.deepEqual(
      kept.map((p) => p.id),
      [1, 4],
    );
  });

  it('keeps everyone in a round without lineups', () => {
    const kept = withBenchNumbers([makePrediction(1)], players, lineups, 9);
    assert.equal(kept.length, 1);
  });
});
