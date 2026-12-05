import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getMarginTone } from "./marginChip";

describe("getMarginTone", () => {
  for (const [margin, tone] of [
    [20, "check"],
    [15, "check"],
    [14, "ok"],
    [10, "ok"],
    [9, "plain"],
    [0, "plain"],
    [-1, "danger"],
    [undefined, "unset"],
  ] as const) {
    it(`gives a margin of ${margin} the ${tone} tone`, () => {
      assert.equal(getMarginTone(margin), tone);
    });
  }
});
