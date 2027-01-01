import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGES,
  compareAccuracy,
  comparePoints,
  COMPARISON_STARTS,
  getChange,
  getMissingRounds,
  type ComparisonRound,
  type RoundPoints,
} from "./formulaComparison";
import { IDEAS, BUILDER_PARAMETERS } from "./experiments";
import { STARTER_FORMULA } from "../../team-builder/builderSettings";

// six starters: "Team builder" ranks them right, "Plain" backwards
const makeRound = (round: number): ComparisonRound => {
  const pairs = (predicted: (x: number) => number) =>
    [1, 2, 3, 4, 5, 6].map((x) => ({ predicted: predicted(x), actual: x }));
  return {
    round,
    pairs: {
      builder: pairs((x) => x),
      plain: pairs((x) => 7 - x),
    },
  };
};

const makeRounds = (count: number) =>
  Array.from({ length: count }, (_, i) => makeRound(i + 4));

const makePoints = (
  round: number,
  overrides: Partial<RoundPoints> = {},
): RoundPoints => ({ round, builder: 500, plain: 490, ...overrides });

describe("COMPARISON_STARTS", () => {
  it("splits at the formula’s review round", () => {
    assert.deepEqual(COMPARISON_STARTS, [4, STARTER_FORMULA.reviewRound]);
  });
});

describe("CHANGES", () => {
  it("has each modifier removed and each idea added, once each", () => {
    assert.equal(CHANGES.length, BUILDER_PARAMETERS.length + IDEAS.length);
    assert.equal(
      CHANGES.filter(({ label }) => label.startsWith("Without")).length,
      BUILDER_PARAMETERS.length,
    );
  });
});

describe("compareAccuracy", () => {
  it("is Team builder’s correlation minus Plain’s", () => {
    assert.ok(Math.abs(compareAccuracy(makeRounds(5))!.gain! - 2) < 1e-9);
  });

  it("has both ranges from five rounds", () => {
    const { ranges } = compareAccuracy(makeRounds(5))!;
    assert.ok(ranges!.wide.low <= ranges!.low);
  });

  it("has no range under five rounds", () => {
    assert.equal(compareAccuracy(makeRounds(4))!.ranges, null);
  });

  it("gives nothing without a round", () => {
    assert.equal(compareAccuracy([]), null);
  });

  it("leaves out a round without a starter", () => {
    const empty = { round: 9, pairs: { builder: [], plain: [] } };
    assert.deepEqual(compareAccuracy([makeRound(8), empty])!.rounds, [8]);
  });
});

describe("getChange", () => {
  it("measures a column against Team builder", () => {
    assert.ok(Math.abs(getChange(makeRounds(2), "plain")!.gain! + 2) < 1e-9);
  });

  it("gives nothing for a column the rounds do not have", () => {
    assert.equal(getChange(makeRounds(2), "noWet"), null);
  });
});

describe("comparePoints", () => {
  it("averages the rounds solved for both", () => {
    const points = comparePoints([
      makePoints(4),
      makePoints(5, { builder: undefined, plain: 900 }),
    ]);
    assert.equal(points.plain!.average, 490);
  });

  it("names the rounds a column is not solved for", () => {
    const { unsolved } = comparePoints([
      makePoints(4, { builder: undefined }),
      makePoints(5, { plain: undefined }),
    ]);
    assert.deepEqual(unsolved, { builder: [4], plain: [5] });
  });

  it("has no figure without a round solved for both", () => {
    const points = comparePoints([makePoints(4, { builder: undefined })]);
    assert.equal(points.difference, null);
  });

  it("averages the difference without its best round", () => {
    const { difference } = comparePoints([
      makePoints(4, { builder: 590 }),
      makePoints(5),
      makePoints(6, { builder: 480 }),
    ]);
    assert.equal(difference!.withoutBest, 0);
  });

  it("has nothing left without the only round", () => {
    assert.equal(comparePoints([makePoints(4)]).builder!.withoutBest, null);
  });

  it("has a range from five rounds only", () => {
    const rounds = (count: number) =>
      Array.from({ length: count }, (_, i) => makePoints(i + 4));
    assert.equal(comparePoints(rounds(4)).difference!.gap, null);
    assert.equal(comparePoints(rounds(5)).difference!.gap!.low, 10);
  });
});

describe("getMissingRounds", () => {
  const status = (missing: ("weather" | "referees")[]) => ({
    missing,
    matches: 7,
    withOdds: 7,
  });

  it("names the rounds lacking weather or referees", () => {
    const statuses = {
      4: status([]),
      5: status(["weather"]),
      6: status(["weather", "referees"]),
    };
    assert.deepEqual(getMissingRounds([4, 5, 6], statuses), {
      weather: [5, 6],
      referees: [6],
    });
  });
});
