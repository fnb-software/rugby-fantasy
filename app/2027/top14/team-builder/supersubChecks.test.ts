import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSupersubChecks, passesAll } from "./supersubChecks";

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
