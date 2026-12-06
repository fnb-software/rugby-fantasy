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

describe("projectPlayer experiments", () => {
  const tries = (n: number) => [{ libelle: "lib_essai", total: n }];

  it("counts at most maxTries tries a match", () => {
    // a prop's try is 15 points
    const detail = [
      makeRound(1, 0, { stats: tries(3) }),
      makeRound(2, 0, { stats: tries(0) }),
    ];
    assert.equal(project(detail).starterPlayerAverage, 22.5);
    assert.equal(project(detail, { maxTries: 1 }).starterPlayerAverage, 7.5);
  });

  it("weighs the latest appearance most when fading", () => {
    const detail = [makeRound(1, 10), makeRound(2, 20)];
    assert.equal(project(detail).starterPlayerAverage, 15);
    // (10 * 0.5 + 20) / 1.5
    const faded = project(detail, { fade: 0.5 }).starterPlayerAverage;
    assert.ok(Math.abs(faded - 50 / 3) < 1e-9);
  });

  it("fades by appearance in the role, not by round", () => {
    const detail = [
      makeRound(1, 10),
      makeRound(2, 99, asSub(20)),
      makeRound(3, 20),
    ];
    const faded = project(detail, { fade: 0.5 }).starterPlayerAverage;
    assert.ok(Math.abs(faded - 50 / 3) < 1e-9);
  });

  it("changes nothing at a fade of 1", () => {
    const detail = [makeRound(1, 10), makeRound(2, 20), makeRound(3, 33)];
    assert.ok(
      Math.abs(
        project(detail, { fade: 1 }).starterPlayerAverage -
          project(detail).starterPlayerAverage,
      ) < 1e-9,
    );
  });

  it("takes a weight per appearance ago", () => {
    const detail = [makeRound(1, 10), makeRound(2, 20), makeRound(3, 40)];
    // the latest two count fully, the oldest not at all
    const faded = project(detail, { fade: (ago: number) => (ago < 2 ? 1 : 0) });
    assert.equal(faded.starterPlayerAverage, 30);
  });

  it("mixes in the average of the latest games as form", () => {
    const detail = [
      makeRound(1, 10),
      makeRound(2, 10),
      makeRound(3, 10),
      makeRound(4, 30),
      makeRound(5, 30),
    ];
    // average 18, latest two 30
    const form = { games: 2, weight: 0.5 };
    assert.equal(project(detail, { form }).starterPlayerAverage, 24);
    assert.equal(
      project(detail, { form: { games: 2, weight: 1 } }).starterPlayerAverage,
      30,
    );
  });

  it("takes all games as form when there are fewer", () => {
    const detail = [makeRound(1, 10), makeRound(2, 20)];
    assert.equal(
      project(detail, { form: { games: 3, weight: 1 } }).starterPlayerAverage,
      15,
    );
  });
});
