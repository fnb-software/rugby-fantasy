import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTime,
  groupByDay,
  sortByKickOff,
  withAllrugbyKickOffs,
} from './kickOff';
import { applyResults } from './results';

const makeMatch = (id: number, date_match: string) => ({ id, date_match });

describe('sortByKickOff', () => {
  it('puts the earliest first and keeps the order of equal times', () => {
    const sorted = sortByKickOff([
      makeMatch(1, '2026-12-20T20:05:00.000Z'),
      makeMatch(2, '2026-12-19T13:30:00.000Z'),
      makeMatch(3, '2026-12-19T13:30:00.000Z'),
    ]);
    assert.deepEqual(
      sorted.map((m) => m.id),
      [2, 3, 1],
    );
  });
});

describe('groupByDay', () => {
  it('splits on the French day, not the UTC one', () => {
    const groups = groupByDay([
      makeMatch(1, '2026-12-19T23:30:00.000Z'),
      makeMatch(2, '2026-12-19T15:00:00.000Z'),
      makeMatch(3, '2026-12-20T14:00:00.000Z'),
    ]);
    assert.deepEqual(
      groups.map((g) => g.matches.map((m) => m.id)),
      [[2], [1, 3]],
    );
  });
});

describe('formatTime', () => {
  it('shows French time', () => {
    assert.equal(
      formatTime(makeMatch(1, '2026-09-05T17:05:00.000Z')),
      '19:05',
    );
  });

  it('gives nothing while the time is not set', () => {
    assert.equal(
      formatTime({
        date_match: '2026-09-05T17:05:00.000Z',
        horaire_match: false,
      }),
      null,
    );
  });
});

describe('withAllrugbyKickOffs', () => {
  const file = {
    clubdom: 'Pau',
    clubext: 'Lyon',
    but_dom: '',
    but_ext: '',
    statut: '',
    date_match: '2027-01-02T00:00:00.000Z',
    horaire_match: true,
  };
  const saved = applyResults(
    [file],
    [{ clubdom: 'Pau', clubext: 'Lyon', date_match: '2027-01-03T20:05:00.000Z' }],
  );
  const allrugby = { Pau: { kickOff: '2027-01-02T13:30:00.000Z' } };
  const show = (matches: (typeof file)[]) =>
    groupByDay(matches).map((g) => [g.day, formatTime(g.matches[0]!)]);

  it('takes allrugby over the saved time', () => {
    assert.deepEqual(show(withAllrugbyKickOffs(saved, allrugby)), [
      ['Sat 2 Jan', '14:30'],
    ]);
  });

  it('keeps the saved time where allrugby has none', () => {
    const info = { Pau: { stadium: 'Stade du Hameau' } };
    assert.deepEqual(show(withAllrugbyKickOffs(saved, info)), [
      ['Sun 3 Jan', '21:05'],
    ]);
  });

  it('shows only the day of a file match at midnight', () => {
    assert.deepEqual(show(withAllrugbyKickOffs([file], {})), [
      ['Sat 2 Jan', null],
    ]);
  });

  it('takes allrugby over a file match at midnight', () => {
    assert.deepEqual(show(withAllrugbyKickOffs([file], allrugby)), [
      ['Sat 2 Jan', '14:30'],
    ]);
  });
});
