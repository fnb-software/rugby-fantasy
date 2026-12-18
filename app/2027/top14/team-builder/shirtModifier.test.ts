import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  describeShirtHistory,
  getShirtModel,
  getShirtModifier,
} from "./shirtModifier";

const start = (playerId: number, number: number, points: number) => ({
  playerId,
  position: "lib_2emeligne",
  round: 1,
  number,
  points,
  minutes: 80,
});

// both players score 10 more at 7 than at 4; player 2 is better at everything
const starts = [
  start(1, 4, 10),
  start(1, 7, 20),
  start(2, 4, 40),
  start(2, 7, 50),
  start(3, 4, 10),
];

const modifier = (overrides: any = {}, priorMinutes = 0) =>
  getShirtModifier({
    model: getShirtModel(starts, priorMinutes),
    playerId: 3,
    position: "lib_2emeligne",
    number: 7,
    minutes: 80,
    ...overrides,
  });

describe("getShirtModifier", () => {
  it("adds what the same players gain in that shirt", () => {
    assert.ok(Math.abs(modifier()!.delta - 10) < 0.01);
  });

  it("adds nothing for the shirt a player always wears", () => {
    assert.equal(modifier({ number: 4 })!.delta, 0);
  });

  it("is pro-rated by expected minutes", () => {
    assert.ok(Math.abs(modifier({ minutes: 40 })!.delta - 5) < 0.01);
  });

  it("is smaller when damped", () => {
    assert.ok(modifier({}, 800)!.delta < modifier()!.delta);
  });

  it("says nothing without a number, from the bench or without history", () => {
    assert.deepEqual(
      [
        modifier({ number: undefined }),
        modifier({ number: 19 }),
        modifier({ playerId: 9 }),
      ],
      [null, null, null],
    );
  });
});

describe("describeShirtHistory", () => {
  it("names the usual number when today's differs", () => {
    assert.equal(describeShirtHistory(5, 4, [4]), "usually #4");
  });

  it("names the other numbers when today's is the usual one", () => {
    assert.equal(describeShirtHistory(10, 10, [15]), "also started at #15");
  });
});
