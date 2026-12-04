import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { projectPlayer } from "./projectPlayer";

// one tackle = 1 individual point
const makeRound = (numero: number, tackles: number, overrides: any = {}) => ({
  numero,
  points: "0",
  minutes: 80,
  titulaire: true,
  remplacant: false,
  stats: [{ libelle: "lib_placages", total: tackles }],
  ...overrides,
});

const asSub = (minutes: number) => ({
  titulaire: false,
  remplacant: true,
  minutes,
});

const project = (detail: any[], overrides: any = {}) =>
  projectPlayer({
    player: { position: "lib_pilier", stats: { detail } },
    isMatchHome: true,
    margin: 10,
    ...overrides,
  });

// home win by 10: 6 + 10 / 2
const TEAM_POINTS = 11;

describe("projectPlayer", () => {
  it("averages starter and sub appearances separately", () => {
    const r = project([
      makeRound(1, 10),
      makeRound(2, 20),
      makeRound(3, 4, asSub(20)),
    ]);
    assert.deepEqual(
      [r.startCount, r.starterPlayerAverage, r.subCount, r.subPlayerAverage],
      [2, 15, 1, 4],
    );
  });

  it("pro-rates team points by average minutes in the role", () => {
    const r = project([makeRound(1, 10, { minutes: 40 })]);
    assert.equal(r.expectedStarterPoints, 10 + TEAM_POINTS / 2);
  });

  it("assumes 60 starter and 20 sub minutes without any appearance", () => {
    const r = project([]);
    assert.deepEqual(
      [r.expectedStarterPoints, r.expectedSubPoints],
      [(TEAM_POINTS * 60) / 80, (TEAM_POINTS * 20) / 80],
    );
  });

  it("ignores rounds after maxRound", () => {
    const r = project([makeRound(1, 10), makeRound(2, 30)], { maxRound: 1 });
    assert.equal(r.starterPlayerAverage, 10);
  });

  it("counts no history when maxRound is 0", () => {
    const r = project([makeRound(1, 10)], { maxRound: 0 });
    assert.equal(r.startCount, 0);
  });

  it("keeps the game's own average, team points included, apart", () => {
    const r = project([makeRound(1, 10, { points: "17.5" })]);
    assert.equal(r.starterAverage, 17.5);
  });
});
