import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBenchWithStarts } from './benchStarts';

// one 6-point bench game of 10 minutes and one 20-point start of 80
const makeInput = (overrides: Record<string, unknown> = {}) => ({
  projection: {
    subPlayerAverage: 6,
    subCount: 1,
    subMinutes: 10,
    starterPlayerAverage: 20,
    startCount: 1,
    starterMinutes: 80,
  },
  scale: 'position' as const,
  typicalSub: 8,
  typicalStarter: 16,
  typicalSubMinutes: 20,
  ...overrides,
});

describe('getBenchWithStarts', () => {
  it('counts a start for the position share of a bench game', () => {
    assert.deepEqual(getBenchWithStarts(makeInput()), {
      count: 2,
      average: 8,
    });
  });

  it('counts a start for the share of the minutes', () => {
    const input = makeInput({ scale: 'minutes' });
    assert.equal(getBenchWithStarts(input).average, 4.25);
  });

  it('takes typical bench minutes without a bench game', () => {
    const input = makeInput({ scale: 'minutes' });
    input.projection = { ...input.projection, subCount: 0 };
    assert.deepEqual(getBenchWithStarts(input), { count: 1, average: 5 });
  });

  it('is empty without any game', () => {
    const input = makeInput();
    input.projection = { ...input.projection, subCount: 0, startCount: 0 };
    assert.deepEqual(getBenchWithStarts(input), { count: 0, average: 0 });
  });
});
