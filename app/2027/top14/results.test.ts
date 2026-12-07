import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyResults,
  getActualMargins,
  getMissingRounds,
  readResults,
} from './results';

const makeMatch = (overrides = {}) => ({
  clubdom: 'Pau',
  clubext: 'Lyon',
  but_dom: 20 as string | number,
  but_ext: 12 as string | number,
  statut: 'lib_match_gagnant',
  live: false,
  date_match: '2026-09-05T17:00:00.000Z',
  ...overrides,
});
const upcoming = makeMatch({
  but_dom: '',
  but_ext: '',
  statut: 'lib_match_a_venir',
});

describe('readResults', () => {
  const count = (overrides = {}) =>
    readResults([makeMatch(overrides)], [upcoming]).results.length;

  it('keeps a won or drawn match', () => {
    assert.equal(count(), 1);
    assert.equal(count({ statut: 'lib_match_nul_long' }), 1);
  });

  it('leaves out a match being played or still to come', () => {
    assert.equal(count({ live: true }), 0);
    assert.equal(count({ statut: 'lib_match_a_venir' }), 0);
  });

  it('leaves out a match without both scores', () => {
    assert.equal(count({ but_ext: '' }), 0);
  });

  it('counts matches that are not fixtures of the round', () => {
    const swapped = makeMatch({ clubdom: 'Lyon', clubext: 'Pau' });
    assert.equal(readResults([swapped], [upcoming]).unknown, 1);
  });
});

describe('applyResults', () => {
  it('puts the score on its fixture and keeps the rest', () => {
    const [match] = applyResults(
      [upcoming],
      readResults([makeMatch()], [upcoming]).results,
    );
    assert.deepEqual(match, makeMatch());
  });
});

describe('getActualMargins', () => {
  it("gives the home side's margin of finished matches only", () => {
    const away = makeMatch({ clubdom: 'Lyon', but_dom: 10, but_ext: 25 });
    assert.deepEqual(getActualMargins([away, upcoming]), { Lyon: -15 });
  });
});

describe('getMissingRounds', () => {
  const now = new Date('2026-09-06T00:00:00.000Z');

  it('lists a started round with a match lacking its result', () => {
    assert.deepEqual(getMissingRounds({ 1: [makeMatch(), upcoming] }, now), [1]);
  });

  it('skips complete rounds and rounds yet to start', () => {
    const later = { ...upcoming, date_match: '2026-09-12T17:00:00.000Z' };
    assert.deepEqual(getMissingRounds({ 1: [makeMatch()], 2: [later] }, now), []);
  });
});
