import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMarginGap, getResultMargins, moveMargins } from './marginWhatIf';

const match = (but_dom: unknown, but_ext: unknown) =>
  ({ clubdom: 'A', clubext: 'B', but_dom, but_ext } as any);

describe('getResultMargins', () => {
  it('gives each club its own margin', () => {
    assert.deepEqual(getResultMargins([match('20', '13')]), { A: 7, B: -7 });
  });

  it('gives nothing while a match has no result', () => {
    assert.equal(getResultMargins([match('20', '13'), match(null, null)]), null);
  });
});

describe('moveMargins', () => {
  const margins = { A: 4, B: -4 };
  const results = { A: 10, B: -10 };

  it('keeps the bookmakers at 0 and the result at 1', () => {
    assert.deepEqual(moveMargins(margins, results, 0), margins);
    assert.deepEqual(moveMargins(margins, results, 1), results);
  });

  it('goes half way at 0.5, for both clubs', () => {
    assert.deepEqual(moveMargins(margins, results, 0.5), { A: 7, B: -7 });
  });
});

describe('getMarginGap', () => {
  it('averages the gap of the home margins', () => {
    const matches = [match(1, 0), { ...match(1, 0), clubdom: 'C', clubext: 'D' }];
    const a = { A: 4, B: -4, C: 0, D: 0 };
    const b = { A: 10, B: -10, C: 2, D: -2 };
    assert.equal(getMarginGap(matches, a, b), 4);
  });
});
