import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDifference,
  getGapTone,
  getRemovalPointsTone,
  getRemovalRoundsTone,
} from './tone.js';
import { reverseGap, type Gap } from './accuracy.js';

const makeGap = (
  low: number,
  high: number,
  overrides: Partial<Gap> = {},
): Gap => ({
  difference: (low + high) / 2,
  low,
  high,
  rounds: 5,
  ...overrides,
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

  it('is neither with one or two measured rounds', () => {
    assert.deepEqual(
      [1, 2, 3].map((rounds) => getGapTone(makeGap(0.02, 0.02, { rounds }))),
      [0, 0, 1],
    );
  });

  it('is neither for a difference shown as zero', () => {
    assert.deepEqual(
      [makeGap(-0.004, -0.001), makeGap(0.001, 0.004)].map((gap) =>
        getGapTone(gap),
      ),
      [0, 0],
    );
  });

  it('keeps a parameter\'s colour when the gap is turned into its removal', () => {
    for (const gap of [makeGap(0.01, 0.03), makeGap(-0.03, -0.01)]) {
      assert.equal(getGapTone(reverseGap(gap), true), getGapTone(gap));
    }
  });
});

describe('formatDifference', () => {
  it('signs a gain and a loss', () => {
    assert.deepEqual(
      [0.012, -0.012].map((x) => formatDifference(x, 2)),
      ['+0.01', '-0.01'],
    );
  });

  it('gives no sign to what shows as zero', () => {
    assert.deepEqual(
      [-0.004, 0, 0.004].map((x) => formatDifference(x, 2)),
      ['0.00', '0.00', '0.00'],
    );
  });
});

describe('getRemovalPointsTone', () => {
  it('is good for points lost without the parameter, bad for points gained', () => {
    assert.deepEqual(['-2.5', '+2.5'].map(getRemovalPointsTone), [1, -1]);
  });

  it('is neither for a figure shown as zero, or none', () => {
    assert.deepEqual(['0.0', '-0.0', '-'].map(getRemovalPointsTone), [0, 0, 0]);
  });
});

describe('getRemovalRoundsTone', () => {
  it('is good when fewer rounds were better without it than worse', () => {
    assert.equal(getRemovalRoundsTone({ better: 2, worse: 5 }), 1);
  });

  it('is bad when more rounds were better without it than worse', () => {
    assert.equal(getRemovalRoundsTone({ better: 5, worse: 2 }), -1);
  });

  it('is neither on a tie', () => {
    assert.equal(getRemovalRoundsTone({ better: 3, worse: 3 }), 0);
  });
});
