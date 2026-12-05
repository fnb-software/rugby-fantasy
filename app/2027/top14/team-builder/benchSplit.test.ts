import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBenchSplit } from './benchSplit';

const NAMES = ['Abadie', 'Barraud', 'Castan', 'Dupuy', 'Estève', 'Fabre', 'Garcia', 'Hounkpatin'];

const makePlayers = (forwards: number) =>
  NAMES.map((nom, i) => ({
    nom,
    nomcomplet: nom,
    position: i < forwards ? 'lib_pilier' : 'lib_34aile',
  }));

const makeSheet = (subs: any[] = NAMES) => ({ starters: [], subs });

describe('getBenchSplit', () => {
  it('counts forwards and backs on the bench', () => {
    assert.deepEqual(getBenchSplit(makeSheet(), makePlayers(6)), {
      forwards: 6,
      backs: 2,
      guessed: [],
    });
  });

  it('assumes the usual kind of a number for a player not in the stats', () => {
    const subs = NAMES.map((name, i) => ({
      name: i === 6 ? 'Inconnu' : name,
      number: 16 + i,
    }));
    assert.deepEqual(getBenchSplit(makeSheet(subs), makePlayers(5)), {
      forwards: 5,
      backs: 3,
      guessed: [22],
    });
  });

  it('does not guess number 20', () => {
    const subs = NAMES.map((name, i) => ({
      name: i === 4 ? 'Inconnu' : name,
      number: 16 + i,
    }));
    assert.equal(getBenchSplit(makeSheet(subs), makePlayers(5)), undefined);
  });

  it('gives nothing when a name without a number is not matched', () => {
    const subs = [...NAMES.slice(0, 7), 'Inconnu'];
    assert.equal(getBenchSplit(makeSheet(subs), makePlayers(5)), undefined);
  });

  it('gives nothing for an incomplete bench', () => {
    assert.equal(getBenchSplit(makeSheet(NAMES.slice(0, 7)), makePlayers(5)), undefined);
  });

  it('counts alternatives sharing a number once', () => {
    const subs = NAMES.map((name, i) => ({ name, number: 16 + i }));
    const players = [...makePlayers(5), { nom: 'Iturria', nomcomplet: 'Iturria', position: 'lib_pilier' }];
    const withAlternative = [...subs, { name: 'Iturria', number: 16, uncertain: true }];
    assert.deepEqual(getBenchSplit(makeSheet(withAlternative), players), {
      forwards: 5,
      backs: 3,
      guessed: [],
    });
  });
});
