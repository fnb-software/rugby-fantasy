import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSecondWaveShirt } from './secondWave';

describe('isSecondWaveShirt', () => {
  it('accepts shirt 18', () => {
    assert.equal(isSecondWaveShirt(18), true);
  });

  it('accepts shirt 19', () => {
    assert.equal(isSecondWaveShirt(19), true);
  });

  it('accepts shirt 20', () => {
    assert.equal(isSecondWaveShirt(20), true);
  });

  it('rejects shirt 16', () => {
    assert.equal(isSecondWaveShirt(16), false);
  });

  it('rejects shirt 17', () => {
    assert.equal(isSecondWaveShirt(17), false);
  });

  it('rejects shirt 21', () => {
    assert.equal(isSecondWaveShirt(21), false);
  });

  it('rejects an unknown shirt', () => {
    assert.equal(isSecondWaveShirt(undefined), false);
  });
});
