import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findMatch, parseTryScorers } from './tryScorerOdds';

// invented names and prices
const PASTE = `Marqueur d'essai
Jean Exemple
1,90
Étape 0%
Testeur Paul
10
Étape 100%
Marc Modele
2,75
Étape 0%
`;

const makePlayer = (nomcomplet: string, club: string) => ({
  nom: nomcomplet,
  nomcomplet,
  club,
});

const makeMatch = (clubdom: string, clubext: string) => ({
  clubdom,
  clubext,
  date_match: '2026-12-19T15:00:00Z',
});

describe('parseTryScorers', () => {
  it('reads each name with the price under it, skipping the rest', () => {
    assert.deepEqual(parseTryScorers(PASTE), [
      { name: 'Jean Exemple', odds: 1.9 },
      { name: 'Testeur Paul', odds: 10 },
      { name: 'Marc Modele', odds: 2.75 },
    ]);
  });

  it('keeps the first price of a name pasted twice', () => {
    assert.deepEqual(parseTryScorers('Jean Exemple\n2\nJean Exemple\n6'), [
      { name: 'Jean Exemple', odds: 2 },
    ]);
  });

  it('keeps no last name without a price', () => {
    assert.deepEqual(parseTryScorers('Jean Exemple\nÉtape 0%'), []);
  });
});

describe('findMatch', () => {
  const matches = [makeMatch('Pau', 'Lyon'), makeMatch('Toulon', 'Vannes')];
  const players = [
    makePlayer('Jean Exemple', 'Toulon'),
    makePlayer('Paul Testeur', 'Vannes'),
  ];

  it('finds the match from the names, in either order', () => {
    const found = findMatch(parseTryScorers(PASTE), matches, players);
    assert.equal(found?.match.clubdom, 'Toulon');
    assert.deepEqual(found?.unknown, ['Marc Modele']);
  });

  it('refuses a paste from another match', () => {
    const scorers = parseTryScorers('Autre Un\n2\nAutre Deux\n3');
    assert.equal(findMatch(scorers, matches, players), null);
  });
});
