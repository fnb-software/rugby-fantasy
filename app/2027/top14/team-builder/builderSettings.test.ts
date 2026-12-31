import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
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
