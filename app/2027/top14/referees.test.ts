import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getHighScoringClubs, getMatchesToRead } from './referees';

const matches = [
  { clubdom: 'Pau', clubext: 'Lyon' },
  { clubdom: 'Toulon', clubext: 'Vannes' },
];

describe('getHighScoringClubs', () => {
  it('lists both clubs of a listed referee only', () => {
    const referees = { Pau: 'Benoit Rousselet', Toulon: 'Luc Ramos' };
    assert.deepEqual(getHighScoringClubs(matches, referees), ['Pau', 'Lyon']);
  });
});

describe('getMatchesToRead', () => {
  const saved = { Pau: 'Luc Ramos' };

  it('reads only what an older round lacks', () => {
    assert.deepEqual(getMatchesToRead(matches, saved, 3, 12), [matches[1]]);
  });

  it('reads the last two rounds again', () => {
    assert.deepEqual(getMatchesToRead(matches, saved, 11, 12), matches);
    assert.deepEqual(getMatchesToRead(matches, saved, 12, 12), matches);
  });
});
