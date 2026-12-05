import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getSupersubChecks,
  orderSupersubs,
  passesAll,
} from "./supersubChecks";

const makeInput = (overrides = {}) => ({
  isHome: true,
  margin: 14,
  rateRank: 5,
  rateCount: 100,
  triesPer80: 0.5,
  minutesPlayed: 200,
  position: "lib_3emeligne",
  ...overrides,
});

const statusOf = (key: string, overrides = {}) =>
  getSupersubChecks(makeInput(overrides)).find((c) => c.key === key)!.status;

describe("getSupersubChecks", () => {
  it("fails an away player", () => {
    assert.equal(statusOf("home", { isHome: false }), "fail");
  });

  it("passes a margin from 10", () => {
    assert.equal(statusOf("margin", { margin: 10 }), "pass");
  });

  it("fails a margin below 10", () => {
    assert.equal(statusOf("margin", { margin: 9 }), "fail");
  });

  it("does not judge an unset margin", () => {
    assert.equal(statusOf("margin", { margin: undefined }), "unknown");
  });

  it("passes the 20th rate and not the 21st", () => {
    assert.deepEqual(
      [statusOf("rate", { rateRank: 20 }), statusOf("rate", { rateRank: 21 })],
      ["pass", "fail"],
    );
  });

  it("passes a quarter of a try per 80 minutes", () => {
    assert.equal(statusOf("tries", { triesPer80: 0.25 }), "pass");
  });

  it("does not judge a try rate on under 80 minutes", () => {
    assert.equal(statusOf("tries", { minutesPlayed: 79 }), "unknown");
  });
});

describe("passesAll", () => {
  it("does not hold the back row tie-break against a player", () => {
    assert.equal(
      passesAll(getSupersubChecks(makeInput({ position: "lib_pilier" }))),
      true,
    );
  });

  it("is false when a check is unknown", () => {
    assert.equal(
      passesAll(getSupersubChecks(makeInput({ margin: undefined }))),
      false,
    );
  });
});

describe("orderSupersubs", () => {
  const makeRow = (id: number, current: number, overrides = {}) => ({
    id,
    current,
    checks: getSupersubChecks(makeInput(overrides)),
  });
  const rows = [
    makeRow(1, 30, { isHome: false, margin: -3 }),
    makeRow(2, 20, { isHome: false }),
    makeRow(3, 10),
  ];
  const ids = (list: { id: number }[]) => list.map((row) => row.id);

  it("orders by the current score", () => {
    assert.deepEqual(ids(orderSupersubs(rows, "current", 3)), [1, 2, 3]);
  });

  it("puts the most checks passed first in checklist order", () => {
    assert.deepEqual(ids(orderSupersubs(rows, "checklist", 3)), [3, 2, 1]);
  });

  it("keeps a player passing everything beyond the cut", () => {
    assert.deepEqual(ids(orderSupersubs(rows, "current", 1)), [1, 3]);
  });

  it("keeps a row it is told to keep beyond the cut", () => {
    const kept = orderSupersubs(rows, "current", 1, (row) => row.id === 2);
    assert.deepEqual(ids(kept), [1, 2, 3]);
  });

  it("uses the back row to settle equal checks", () => {
    const tied = [makeRow(1, 30, { position: "lib_pilier" }), makeRow(2, 10)];
    assert.deepEqual(ids(orderSupersubs(tied, "checklist", 2)), [2, 1]);
  });
});
