import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH_STARTS_TOOLTIPS,
  DEFAULT_SWITCHES,
  getBenchStartsScale,
  getSlumpWeightText,
  SLUMP_BACKTEST_LABEL,
  SLUMP_LABEL,
  SLUMP_WEIGHT_TEXT,
  type BenchStartsOverride,
} from './builderSettings.js';

describe('getBenchStartsScale', () => {
  const cases: {
    enabled: boolean;
    override: BenchStartsOverride;
    expected: 'position' | 'minutes' | undefined;
  }[] = [
    { enabled: true, override: 'default', expected: 'position' },
    { enabled: false, override: 'default', expected: undefined },
    { enabled: true, override: 'minutes', expected: 'minutes' },
    { enabled: false, override: 'minutes', expected: undefined },
  ];

  for (const { enabled, override, expected } of cases) {
    it(`returns ${expected} when enabled=${enabled} and override=${override}`, () => {
      assert.equal(getBenchStartsScale({ enabled, override }), expected);
    });
  }

  it('defaults to the existing position scale', () => {
    assert.equal(DEFAULT_SWITCHES.benchStartsOverride, 'default');
  });
});

describe('Bench starts tooltip', () => {
  it('preserves the default position wording', () => {
    assert.equal(
      BENCH_STARTS_TOOLTIPS.default,
      'A bench player’s average takes in their starts too, each counted for the typical bench score over the typical start score of the position',
    );
  });

  it('describes the minute ratio in minutes mode', () => {
    assert.equal(
      BENCH_STARTS_TOOLTIPS.minutes,
      'A bench player’s average takes in their starts too, each counted for the ratio of their bench minutes over their start minutes',
    );
  });
});

describe('slump weight wording', () => {
  it('preserves the starter formula wording', () => {
    assert.deepEqual(SLUMP_WEIGHT_TEXT, {
      fraction: '3/4',
      prose: 'three quarters',
      complement: 'a quarter',
    });
  });

  it('derives the checkbox and backtest labels', () => {
    assert.equal(SLUMP_LABEL, 'Slump (3/4 on the last 2 starts)');
    assert.equal(SLUMP_BACKTEST_LABEL, 'Slump: 3/4 last 2 starts');
  });

  it('follows a different weight', () => {
    assert.deepEqual(getSlumpWeightText(0.5), {
      fraction: '1/2',
      prose: 'half',
      complement: 'half',
    });
  });

  it('uses reduced numeric fractions when no phrase exists', () => {
    assert.deepEqual(getSlumpWeightText(0.6), {
      fraction: '3/5',
      prose: '3/5',
      complement: '2/5',
    });
  });

  it('preserves high-precision decimal digits', () => {
    assert.deepEqual(getSlumpWeightText(0.9999999999999999), {
      fraction: '9999999999999999/10000000000000000',
      prose: '9999999999999999/10000000000000000',
      complement: '1/10000000000000000',
    });
  });
});
