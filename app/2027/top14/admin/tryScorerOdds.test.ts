import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  findMatch,
  getPlayerTryOdds,
  parseTryScorers,
  readTryScorers,
} from './tryScorerOdds';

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

  it('reads past the step lines between the two price columns', () => {
    const paste = 'Jean Exemple\n2,00\nÉtape 50%\n\n9,00\nÉtape 0%\nMarc Modele\n10\nÉtape 100%';
    assert.deepEqual(parseTryScorers(paste), [
      { name: 'Jean Exemple', odds: 2 },
      { name: 'Marc Modele', odds: 10 },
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

describe('readTryScorers', () => {
  it('trims names and keeps each once', () => {
    const rows = [
      { name: ' Jean Exemple ', odds: 2 },
      { name: 'Jean Exemple', odds: 6 },
    ];
    assert.deepEqual(readTryScorers(rows), [{ name: 'Jean Exemple', odds: 2 }]);
  });

  it('refuses the list when a row has no price', () => {
    assert.equal(readTryScorers([{ name: 'Jean Exemple', odds: null }]), null);
  });

  it('refuses an empty list', () => {
    assert.equal(readTryScorers([]), null);
  });
});

describe('getPlayerTryOdds', () => {
  const squad = [
    makePlayer('Jean Exemple', 'Toulon'),
    makePlayer('Paul Testeur', 'Toulon'),
  ];
  const scorers = [
    { name: 'Exemple Jean', odds: 2 },
    { name: 'Marc Modele', odds: 3 },
  ];

  it('finds the odds of a known player by their whole name', () => {
    assert.equal(getPlayerTryOdds('Jean Exemple', squad, scorers), 2);
  });

  it('matches a player missing from the stats on the pasted name', () => {
    assert.equal(getPlayerTryOdds('Marc Modele', squad, scorers), 3);
  });

  it('gives nothing to a player without odds', () => {
    assert.equal(getPlayerTryOdds('Paul Testeur', squad, scorers), undefined);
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
