import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMissingLineups, keepNumberedSheets } from './backfillLineups';

const now = new Date('2026-10-01T00:00:00Z');
const makeMatch = (overrides = {}) => ({
  clubdom: 'A',
  clubext: 'B',
  date_match: '2026-09-05T17:00:00Z',
  ...overrides,
});
const numbered = { starters: [{ number: 1, name: 'X' }], subs: [] };
const probable = { starters: ['X'], subs: [] };

describe('getMissingLineups', () => {
  it('leaves out a round whose clubs all have numbered sheets', () => {
    const saved = { 1: { A: numbered, B: numbered } };
    assert.deepEqual(
      getMissingLineups({ 1: [makeMatch()] }, saved, {}, 2, now),
      [],
    );
  });

  it('asks for a match whose saved sheet has no shirt numbers', () => {
    const saved = { 1: { A: numbered, B: probable } };
    const [round] = getMissingLineups(
      { 1: [makeMatch()] },
      saved,
      {},
      2,
      now,
    );
    assert.equal(round!.fixtures.length, 1);
  });

  it('takes sheets from the file without asking the site', () => {
    const file = { 1: { A: numbered, B: numbered } };
    const [round] = getMissingLineups({ 1: [makeMatch()] }, {}, file, 2, now);
    assert.deepEqual(
      [Object.keys(round!.known), round!.fixtures],
      [['A', 'B'], []],
    );
  });

  it('ignores the round being imported and rounds not played', () => {
    const fixtures = {
      1: [makeMatch({ date_match: '2026-11-01T17:00:00Z' })],
      2: [makeMatch()],
    };
    assert.deepEqual(getMissingLineups(fixtures, {}, {}, 2, now), []);
  });
});

describe('keepNumberedSheets', () => {
  it('drops a club whose saved sheet has numbers', () => {
    const found = { A: probable, B: numbered };
    assert.deepEqual(Object.keys(keepNumberedSheets(found, { A: numbered })), ['B']);
  });

  it('replaces a saved sheet without numbers', () => {
    const found = { A: numbered };
    assert.deepEqual(keepNumberedSheets(found, { A: probable }), found);
  });

  it('keeps everything when nothing is saved', () => {
    const found = { A: numbered, B: numbered };
    assert.deepEqual(keepNumberedSheets(found), found);
  });
});
