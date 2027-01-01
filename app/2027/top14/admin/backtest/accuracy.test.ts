import { getRankPairs, getTopActual } from './accuracy';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAccuracy,
  getCorrelationGap,
  getCorrelationRanges,
  getMeanGap,
  getPairs,
  type Group,
} from './accuracy';

const makePrediction = (id: number, overrides: any = {}) => ({
  id,
  isTeamsheetStarter: true,
  isTeamsheetSub: false,
  expectedStarterPoints: 10,
  expectedSubPoints: 0,
  actual: 10,
  ...overrides,
});

const starters: Group = { key: 's', label: 'Starters', role: 'starter' };

describe('getAccuracy', () => {
  it('averages the absolute error', () => {
    const accuracy = getAccuracy([
      { predicted: 10, actual: 14 },
      { predicted: 20, actual: 17 },
    ]);
    assert.equal(accuracy?.meanAbsError, 3.5);
  });

  it('correlates predictions with results', () => {
    const pairs = [1, 2, 3].map((x) => ({ predicted: x, actual: 2 * x + 1 }));
    assert.ok(Math.abs(getAccuracy(pairs)!.correlation! - 1) < 1e-9);
  });

  it('has no correlation when every prediction is equal', () => {
    const pairs = [1, 2, 3].map((x) => ({ predicted: 5, actual: x }));
    assert.equal(getAccuracy(pairs)!.correlation, null);
  });

  it('gives nothing without pairs', () => {
    assert.equal(getAccuracy([]), null);
  });
});

describe('getPairs', () => {
  const reference: any[] = [
    makePrediction(1, { expectedStarterPoints: 30 }),
    makePrediction(2, { expectedStarterPoints: 20 }),
    makePrediction(3, { expectedStarterPoints: 10 }),
    makePrediction(4, { isTeamsheetStarter: false, isTeamsheetSub: true }),
  ];

  const variant: any[] = [
    makePrediction(1, { expectedStarterPoints: 5, actual: 8 }),
    makePrediction(2, { expectedStarterPoints: 40, actual: 9 }),
    makePrediction(3, { expectedStarterPoints: 50, actual: 7 }),
  ];

  it('keeps the best of the variant itself when asked for a top', () => {
    assert.deepEqual(
      getPairs({ reference, variant, group: { ...starters, top: 2 } }),
      [
        { predicted: 50, actual: 7 },
        { predicted: 40, actual: 9 },
      ],
    );
  });

  it('measures the same players for every variant without a top', () => {
    assert.deepEqual(getPairs({ reference, variant, group: starters }).length, 3);
  });

  it('keeps one position', () => {
    const players: any[] = [
      makePrediction(1, { id_position: 6, actual: 1 }),
      makePrediction(2, { id_position: 7, actual: 2 }),
    ];
    assert.deepEqual(
      getPairs({
        reference: players,
        variant: players,
        group: { ...starters, positionId: 7 },
      }),
      [{ predicted: 10, actual: 2 }],
    );
  });

  it('keeps one shirt number', () => {
    const players: any[] = [
      makePrediction(1, { actual: 1 }),
      makePrediction(2, { actual: 2 }),
      makePrediction(3, { actual: 3 }),
    ];
    const numbers = new Map([
      [1, 8],
      [2, 6],
    ]);
    assert.deepEqual(
      getPairs({
        reference: players,
        variant: players,
        numbers,
        group: { ...starters, shirt: 8 },
      }),
      [{ predicted: 10, actual: 1 }],
    );
  });

  it('measures benched players on their bench prediction', () => {
    const variant: any[] = [
      makePrediction(4, {
        isTeamsheetStarter: false,
        isTeamsheetSub: true,
        expectedSubPoints: 7,
        actual: 12,
      }),
    ];
    assert.deepEqual(
      getPairs({
        reference,
        variant,
        group: { key: 'b', label: 'Bench', role: 'sub' },
      }),
      [{ predicted: 7, actual: 12 }],
    );
  });
});

describe('getPairs, slumping group', () => {
  it('keeps only the players in a slump', () => {
    const predictions: any[] = [
      makePrediction(1, { actual: 5 }),
      makePrediction(2, { actual: 25 }),
    ];
    const pairs = getPairs({
      reference: predictions,
      variant: predictions,
      group: { ...starters, slump: true },
      slumping: new Set([1]),
    });
    assert.deepEqual(pairs, [{ predicted: 10, actual: 5 }]);
  });
});

describe('getCorrelationGap', () => {
  // each round: actual points 1..6, predictions in the same order or reversed
  const round = (reversed: boolean) =>
    [1, 2, 3, 4, 5, 6].map((x) => ({
      predicted: reversed ? 7 - x : x,
      actual: x,
    }));

  it('is the difference in correlation, with a range around it', () => {
    const rounds = [0, 1, 2, 3, 4, 5].map(() => round(false));
    const gap = getCorrelationGap(rounds, rounds.map(() => round(true)))!;
    assert.ok(Math.abs(gap.difference - 2) < 1e-9);
    assert.ok(gap.low <= gap.difference && gap.difference <= gap.high);
  });

  it('counts the rounds that have someone to measure', () => {
    const a = [round(false), [], round(true)];
    assert.equal(getCorrelationGap(a, a)!.rounds, 2);
  });

  it('is the same for the same data', () => {
    const a = [round(false), round(true), round(false)];
    const b = [round(true), round(true), round(false)];
    assert.deepEqual(getCorrelationGap(a, b), getCorrelationGap(a, b));
  });

  it('has no range for a column without correlation', () => {
    const flat = [[{ predicted: 1, actual: 1 }, { predicted: 1, actual: 2 }]];
    assert.equal(getCorrelationGap(flat, flat), null);
  });
});

describe('getRankPairs', () => {
  it('gives ties the same rank', () => {
    const pairs = [5, 1, 5].map((predicted) => ({ predicted, actual: 0 }));
    assert.deepEqual(
      getRankPairs(pairs).map((p) => p.predicted),
      [0.75, 0, 0.75],
    );
  });
});

describe('getTopActual', () => {
  const pairs = [
    { predicted: 1, actual: 100 },
    { predicted: 3, actual: 10 },
    { predicted: 2, actual: 20 },
  ];

  it('averages the real points of those predicted highest', () => {
    assert.equal(getTopActual(pairs, 2), 15);
  });

  it('is empty without players', () => {
    assert.equal(getTopActual([], 5), null);
  });
});

describe('getMeanGap', () => {
  it('averages the rounds, inside its own range', () => {
    const gap = getMeanGap([10, -4, 6, 0])!;
    assert.equal(gap.difference, 3);
    assert.ok(gap.low < 3 && gap.high > 3 && gap.rounds === 4);
  });

  it('stays above zero when every round gained', () => {
    assert.ok(getMeanGap([5, 10, 15])!.low >= 5);
  });

  it('reaches both sides of zero when one round makes the gain', () => {
    const gap = getMeanGap([100, -1, -1, -1, -1])!;
    assert.ok(gap.low < 0 && gap.high > 0);
  });

  it('gives nothing without a round', () => {
    assert.equal(getMeanGap([]), null);
  });
});

describe('getCorrelationRanges', () => {
  const rounds = (predicted: (x: number) => number) =>
    [1, 2, 3, 4, 5, 6, 7].map((r) =>
      [1, 2, 3, 4, 5, 6].map((x) => ({
        predicted: predicted(x),
        actual: (x * r * 7) % 11,
      })),
    );
  const a = rounds((x) => x);
  const b = rounds((x) => (x * 5) % 7);

  it('leaves the 95% range of the other tables as it was', () => {
    assert.deepEqual(getCorrelationGap(a, b), {
      difference: 0.11549902134544646,
      low: -0.2168522846781652,
      high: 0.5000416718757235,
      rounds: 7,
    });
  });

  it('has a 99% range around the 95% one', () => {
    const { low, high, wide } = getCorrelationRanges(a, b, 5000)!;
    assert.ok(wide.low < low && wide.high > high);
  });
});

describe('getMeanGap’s 95% range', () => {
  it('is as it was', () => {
    assert.deepEqual(getMeanGap([10, -4, 6, 0, 23, -17, 8]), {
      difference: 3.7142857142857144,
      low: -4.285714285714286,
      high: 12,
      rounds: 7,
    });
  });
});
