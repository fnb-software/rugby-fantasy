import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH_STARTS_TOOLTIPS,
  DEFAULT_SWITCHES,
  getBenchStartsScale,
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
