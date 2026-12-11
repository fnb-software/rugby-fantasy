import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSupersubMarks } from './supersubMarks';

const makeBench = (current: number, id: number, shirtNumber?: number) => ({
  id,
  current,
  shirtNumber,
});

describe('getSupersubMarks', () => {
  it('marks the first by score as steady, even on shirt 19', () => {
    const marks = getSupersubMarks([makeBench(20, 1, 19), makeBench(10, 2, 22)]);
    assert.equal(marks.get(1), 'steady');
    assert.equal(marks.has(2), false);
  });

  it('marks shirts 16 and 18 to 20 in the top eight as gambles', () => {
    const bench = [
      makeBench(20, 1, 21),
      makeBench(19, 2, 18),
      makeBench(18, 3, 17),
      makeBench(17, 4, 16),
      makeBench(16, 5, 22),
      makeBench(15, 6, 20),
    ];
    const marks = getSupersubMarks(bench);
    assert.deepEqual(
      [...marks.entries()],
      [
        [1, 'steady'],
        [2, 'gamble'],
        [4, 'gamble'],
        [6, 'gamble'],
      ],
    );
  });

  it('leaves out players beyond the top eight and without a number', () => {
    const bench = Array.from({ length: 9 }, (_, i) => makeBench(30 - i, i + 1, 19));
    bench[1] = makeBench(29, 2, undefined);
    const marks = getSupersubMarks(bench);
    assert.equal(marks.has(2), false);
    assert.equal(marks.has(9), false);
    assert.equal(marks.get(8), 'gamble');
  });
});
