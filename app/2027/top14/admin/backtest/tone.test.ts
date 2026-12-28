import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getGapTone } from './tone.js';
import { reverseGap, type Gap } from './accuracy.js';

const makeGap = (low: number, high: number): Gap => ({
  difference: (low + high) / 2,
  low,
  high,
});

describe('getGapTone', () => {
  it('is good above zero, bad below, neither across it', () => {
    assert.deepEqual(
      [makeGap(0.01, 0.03), makeGap(-0.03, -0.01), makeGap(-0.01, 0.01)].map(
        (gap) => getGapTone(gap),
      ),
      [1, -1, 0],
    );
  });

  it('keeps a parameter\'s colour when the gap is turned into its removal', () => {
    for (const gap of [makeGap(0.01, 0.03), makeGap(-0.03, -0.01)]) {
      assert.equal(getGapTone(reverseGap(gap), true), getGapTone(gap));
    }
  });
});
