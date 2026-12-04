import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getThinRecordModifier } from "./thinRecord";

const modifier = (average: number, count: number) =>
  getThinRecordModifier({ average, count, typical: 20 });

describe("getThinRecordModifier", () => {
  it("pulls a single big game towards the typical score", () => {
    // (60 + 3 x 20) / 4 = 30
    assert.equal(modifier(60, 1), -30);
  });

  it("gives a player without an appearance the typical score", () => {
    assert.equal(modifier(0, 0), 20);
  });

  it("leaves a player with two appearances alone", () => {
    assert.equal(modifier(60, 2), 0);
  });
});
