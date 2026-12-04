import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getRoundFromResponse } from "./getRoundFromResponse";

const read = (body: unknown) =>
  getRoundFromResponse({ number: 3, httpStatus: 200, body });

describe("getRoundFromResponse", () => {
  it("returns a round that has fixtures unchanged", () => {
    const body = { journee: { matchs: [{ id: 1 }] } };
    assert.equal(read(body), body);
  });

  it("rejects an API error even with a success status", () => {
    assert.throws(
      () => read({ status: "error", message: "Unauthorized" }),
      /Round 3: HTTP 200, Unauthorized/,
    );
  });

  it("rejects a round without fixtures", () => {
    assert.throws(() => read({ journee: { matchs: [] } }), /no fixtures/);
  });
});
