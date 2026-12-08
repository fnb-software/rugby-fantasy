import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBenchWithStarts, getStartsWithBench } from './benchStarts';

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

describe('getStartsWithBench', () => {
  const input = { ...makeInput(), weight: 0.5 };

  it('counts a bench game, brought up to start level, as half a game', () => {
    // 20 once, and 6 x 16 / 8 = 12 for half a game
    assert.deepEqual(getStartsWithBench(input), {
      count: 1.5,
      average: 52 / 3,
    });
  });

  it('is the start average without a bench game', () => {
    const projection = { ...input.projection, subCount: 0 };
    assert.deepEqual(getStartsWithBench({ ...input, projection }), {
      count: 1,
      average: 20,
    });
  });
});
