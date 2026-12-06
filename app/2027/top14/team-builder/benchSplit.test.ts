import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBenchSplit, getKnownForward } from './benchSplit';
import { isFavourableSplit } from '../BenchSplitBadge';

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

describe('manual kind of an unknown bench player', () => {
  it('counts a name without a number once set by hand', () => {
    const subs = [
      ...NAMES.slice(0, 7),
      { name: 'Inconnu', forward: true },
    ];
    assert.deepEqual(getBenchSplit(makeSheet(subs), makePlayers(5)), {
      forwards: 6,
      backs: 2,
      guessed: [],
    });
  });

  it('prefers the set kind to the usual one of the number', () => {
    const subs = NAMES.map((name, i) => ({ name, number: 16 + i }));
    subs[7] = { name: 'Inconnu', number: 23 };
    const hand = [...subs.slice(0, 7), { name: 'Inconnu', number: 23, forward: false }];
    assert.equal(getBenchSplit(makeSheet(hand), makePlayers(5))!.forwards, 5);
  });

  it('knows the kind of a player only when stats agree', () => {
    const players = [
      { nom: 'Dupont', nomcomplet: 'Dupont', position: 'lib_pilier' },
    ];
    assert.equal(getKnownForward('Dupont', players), true);
    assert.equal(getKnownForward('Nobody', players), undefined);
  });
});

describe('isFavourableSplit', () => {
  const split = (forwards: number) => ({ forwards, backs: 8 - forwards, guessed: [] });

  it('is green for a forward with 5 forwards, not with 6 or 7', () => {
    assert.equal(isFavourableSplit('lib_pilier', split(5)), true);
    assert.equal(isFavourableSplit('lib_pilier', split(6)), false);
    assert.equal(isFavourableSplit('lib_pilier', split(7)), false);
  });

  it('is green for a back with 6 or 7 forwards, not with 5', () => {
    assert.equal(isFavourableSplit('lib_ailier', split(6)), true);
    assert.equal(isFavourableSplit('lib_ailier', split(7)), true);
    assert.equal(isFavourableSplit('lib_ailier', split(5)), false);
  });
});
