import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPPED,
  compareCaptainPeriods,
  compareCaptains,
  type CapRound,
} from './captainCap.js';
import type { Prediction } from './backtest.js';

// forty starters; player `i` scores `i` points unless `actuals` says otherwise
const makePredictions = (
  scores: (id: number) => number,
  actuals: Record<number, number> = {},
): Prediction[] =>
  Array.from({ length: 40 }, (_, i) => i + 1).map(
    (id) =>
      ({
        id,
        isTeamsheetStarter: true,
        expectedStarterPoints: scores(id),
        actual: actuals[id] ?? id,
      }) as Prediction,
  );

// a round where each way picks the player given, among equal actual scores
const makeRound = ({
  round = 4,
  plain = 40,
  builder = 40,
  capped = builder,
  actuals = {} as Record<number, number>,
} = {}): CapRound => {
  const first = (pick: number) =>
    makePredictions((id) => (id === pick ? 100 : id), actuals);
  return {
    round,
    plain: first(plain),
    builder: first(builder),
    capped: first(capped),
  };
};

const wayOf = (rounds: CapRound[], key: string) =>
  compareCaptains(rounds)!.ways.find((way) => way.key === key)!;

describe('the cap against "Team builder"', () => {
  const { differing } = compareCaptains([
    makeRound({ builder: 30, capped: 40 }),
    makeRound({ builder: 30, capped: 39 }),
    makeRound({ builder: 30, capped: 20 }),
    makeRound({ builder: 30, capped: 29, actuals: { 29: 30 } }),
    makeRound({ builder: 30 }),
  ])!;

  it('counts the rounds with another captain, and who did better', () => {
    assert.deepEqual(differing, { rounds: 4, better: 2, worse: 1, same: 1 });
  });

  it("is the capped margins column of the captain tables", () => {
    assert.equal(CAPPED.marginCap, 5);
  });
});

describe("a way's figures", () => {
  it('doubles the captain points', () => {
    assert.equal(
      wayOf([makeRound({ builder: 30 })], 'builder').points.difference,
      60,
    );
  });

  it('counts a pick among the ten best actual scores as top 10', () => {
    const rounds = [31, 30, 40].map((builder) => makeRound({ builder }));
    assert.equal(wayOf(rounds, 'builder').topTen, 2);
  });

  it('leaves the best round out of the average', () => {
    const rounds = [40, 20, 10].map((builder) => makeRound({ builder }));
    assert.equal(wayOf(rounds, 'builder').withoutBest, 30);
  });

  it('leaves the best gain out of the difference', () => {
    const rounds = [
      makeRound({ builder: 10, capped: 40 }),
      makeRound({ builder: 30, capped: 20 }),
    ];
    assert.equal(wayOf(rounds, 'capped').againstWithoutBest, -20);
  });

  it('has no average without the best of a single round', () => {
    assert.equal(wayOf([makeRound()], 'builder').withoutBest, null);
  });

  it('averages the actual score of its first five', () => {
    const round = makeRound();
    assert.equal(wayOf([round], 'builder').firstFive, 38);
  });
});

describe('the correlation', () => {
  // only the ten players "Plain" leaves out of its 30 are ranked differently
  const round = {
    ...makeRound(),
    plain: makePredictions((id) => id),
    builder: makePredictions((id) => (id <= 10 ? -id : id)),
    capped: makePredictions((id) => id),
  };

  it('is measured on the 30 starters "Plain" rates highest, for every way', () => {
    const correlations = compareCaptains([round])!.ways.map((way) =>
      way.correlation!.toFixed(6),
    );
    assert.deepEqual(correlations, ['1.000000', '1.000000', '1.000000']);
  });
});

describe('the periods', () => {
  const rounds = [3, 4, 13, 14].map((round) => makeRound({ round }));

  it('compares from round 4, and apart from round 14 on', () => {
    assert.deepEqual(
      compareCaptainPeriods(rounds).map((p) => [p.from, p.comparison!.rounds]),
      [
        [4, 3],
        [14, 1],
      ],
    );
  });

  it('has no comparison from round 14 before it', () => {
    assert.equal(
      compareCaptainPeriods(rounds.slice(0, 3))[1]!.comparison,
      null,
    );
  });

  it('leaves out a round whose starters have no points yet', () => {
    const unscored = { round: 14, plain: [], builder: [], capped: [] };
    assert.equal(compareCaptains([...rounds, unscored])!.rounds, 4);
    assert.equal(compareCaptains([unscored]), null);
  });

  it('has nothing to say without a round', () => {
    assert.equal(compareCaptains([]), null);
  });
});
