import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getCaptainShortlist } from "./captainShortlist.js";

const makeRow = (
  name: string,
  overrides: Partial<{
    current: number;
    plain: number;
    capped: number;
    typed: boolean;
  }> = {},
) => ({
  name,
  current: 0,
  plain: 0,
  capped: 0,
  typed: false,
  ...overrides,
});

const rows = [
  makeRow("plainOnly", { current: 1, plain: 9, capped: 1 }),
  makeRow("first", { current: 9, plain: 8, capped: 7 }),
  makeRow("second", { current: 8, plain: 7, capped: 8 }),
  makeRow("cappedOnly", { current: 2, plain: 1, capped: 9 }),
  makeRow("typed", { current: 0, typed: true }),
  makeRow("out", { current: 0.5 }),
];

const names = (useCapped: boolean) =>
  getCaptainShortlist(rows, { count: 2, useCapped }).rows.map((r) => r.name);

describe("getCaptainShortlist", () => {
  it("lists the first by current or plain, and typed ones, by current", () => {
    assert.deepEqual(names(false), ["first", "second", "plainOnly", "typed"]);
  });

  it("adds the first by capped and orders by it when asked", () => {
    assert.deepEqual(names(true), [
      "cappedOnly",
      "second",
      "first",
      "plainOnly",
      "typed",
    ]);
  });

  it("names both first picks when the two scores differ", () => {
    const { first } = getCaptainShortlist(rows, { count: 2, useCapped: true });
    assert.deepEqual(
      [first.current!.name, first.capped!.name],
      ["first", "cappedOnly"],
    );
  });

  it("gives the same first pick when the two scores agree", () => {
    const { first } = getCaptainShortlist(
      [makeRow("a", { current: 2, capped: 2 }), makeRow("b")],
      { count: 2, useCapped: true },
    );
    assert.equal(first.current, first.capped);
  });

  it("keeps the order of current between equal capped scores", () => {
    const { first } = getCaptainShortlist(
      [
        makeRow("a", { current: 1, capped: 3 }),
        makeRow("b", { current: 2, capped: 3 }),
      ],
      { count: 2, useCapped: true },
    );
    assert.equal(first.capped!.name, "b");
  });
});
