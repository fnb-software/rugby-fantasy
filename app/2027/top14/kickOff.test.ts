import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, groupByDay, sortByKickOff } from './kickOff';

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
