import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getMarginCalls,
  getUsualHomeMargin,
  summarizeBigMargins,
  summarizeMargins,
} from "./margins";

const match = (home: string, away: string, score?: [number, number]) => ({
  clubdom: home,
  clubext: away,
  but_dom: score?.[0] ?? "",
  but_ext: score?.[1] ?? "",
  statut: score ? "lib_match_gagnant" : "lib_match_a_venir",
});

const fixtures = {
  1: [match("Pau", "Lyon", [40, 10])],
  2: [match("Lyon", "Pau", [10, 20])],
  3: [match("Pau", "Lyon", [0, 50]), match("Toulon", "Vannes", [9, 9])],
  4: [match("Pau", "Lyon")],
};

describe("getUsualHomeMargin", () => {
  it("averages earlier home margins, away wins counting against", () => {
    // +30 and -10
    assert.equal(getUsualHomeMargin(fixtures, 3), 10);
  });

  it("is null before any result", () => {
    assert.equal(getUsualHomeMargin(fixtures, 1), null);
  });
});

describe("getMarginCalls", () => {
  it("attaches the bookmaker margin of the round's home club", () => {
    const booked = getMarginCalls(fixtures, { "2": { Lyon: 3 } }, { "2": { Lyon: -2 } });
    assert.deepEqual(booked.filter((c) => c.round === 2).map((c) => c.book), [-2]);
  });

  const calls = getMarginCalls(fixtures, { "3": { Pau: 7 } });

  it("keeps every played fixture, with a saved margin where there is one", () => {
    assert.deepEqual(
      calls.map((c) => [c.round, c.yours, c.actual]),
      [
        [1, null, 30],
        [2, null, -10],
        [3, 7, -50],
        [3, null, 0],
      ],
    );
  });

  it("gives every fixture the average home margin of all results, round 1 too", () => {
    // +30, -10, -50, 0
    assert.deepEqual(calls.map((c) => c.homeAverage), [-7.5, -7.5, -7.5, -7.5]);
  });
});

describe("summarizeMargins", () => {
  const summary = summarizeMargins([
    { predicted: 5, actual: 15 },
    { predicted: -3, actual: 7 },
  ]);

  it("counts the winners called", () => {
    assert.equal(summary.winnerRight, 0.5);
  });

  it("averages the size of the miss", () => {
    assert.equal(summary.averageMiss, 10);
  });
});

describe("summarizeBigMargins", () => {
  const record = summarizeBigMargins(
    [
      { predicted: 20, actual: 12 },
      // an away favourite who won narrowly
      { predicted: -15, actual: -3 },
      { predicted: 16, actual: -1 },
      // below the threshold
      { predicted: 9, actual: 40 },
    ],
    15,
  );

  it("counts wins of the favoured side, away too", () => {
    assert.deepEqual([record.matches, record.won], [3, 2]);
  });

  it("counts the wins by 10 or more", () => {
    assert.equal(record.wonBig, 1);
  });
});
