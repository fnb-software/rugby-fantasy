import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  estimatePoints,
  getBaselines,
  getDefaultMinutes,
  getForm,
} from "./shortlist";

const makeGame = (
  numero: number,
  { tackles = 0, tries = 0, minutes = 80, titulaire = true } = {},
) => ({
  numero,
  minutes,
  titulaire,
  remplacant: !titulaire,
  stats: [
    { libelle: "lib_placages", total: tackles },
    { libelle: "lib_essai", total: tries },
  ],
});

const makePlayer = (detail: any[]) => ({
  position: "lib_pilier",
  stats: { detail },
});

const baseline = { pointsPerMinute: 0.2, starterMinutes: 60, subMinutes: 25 };

describe("getForm", () => {
  it("ranks a proven player above a two-try cameo", () => {
    const cameo = makePlayer([
      makeGame(1, { tries: 2, minutes: 20, titulaire: false }),
    ]);
    const proven = makePlayer(
      [1, 2, 3, 4, 5, 6].map((n) => makeGame(n, { tackles: 40 })),
    );
    assert.ok(
      getForm(proven, baseline).pointsPerMinute >
        getForm(cameo, baseline).pointsPerMinute,
    );
  });

  it("separates try points from the rest", () => {
    const { tryPointsPer80, otherPer80 } = getForm(
      makePlayer([makeGame(1, { tackles: 10, tries: 1 })]),
      baseline,
    );
    assert.deepEqual([tryPointsPer80, otherPer80], [15, 10]);
  });

  it("counts tries, not their points, for the try rate", () => {
    const { triesPer80 } = getForm(
      makePlayer([makeGame(1, { tries: 1, minutes: 40 })]),
      baseline,
    );
    assert.equal(triesPer80, 2);
  });

  it("lists the latest games first", () => {
    const { recent } = getForm(
      makePlayer([1, 2, 3, 4, 5].map((n) => makeGame(n))),
      baseline,
    );
    assert.deepEqual(recent.map((g) => g.round), [5, 4, 3, 2]);
  });

  it("gives a player without games the typical rate", () => {
    assert.equal(getForm(makePlayer([]), baseline).pointsPerMinute, 0.2);
  });
});

describe("getBaselines", () => {
  it("averages bench minutes apart from starter minutes", () => {
    const b = getBaselines([
      makePlayer([makeGame(1, { minutes: 70 })]),
      makePlayer([makeGame(1, { minutes: 30, titulaire: false })]),
    ])["lib_pilier"];
    assert.deepEqual([b.starterMinutes, b.subMinutes], [70, 30]);
  });
});

describe("getDefaultMinutes", () => {
  it("gives a player without a start the minutes he is scored on", () => {
    const player = { startCount: 0, starterMinutes: 60, subMinutes: 20 };
    assert.equal(getDefaultMinutes(player, "starter"), 60);
  });

  it("rounds the role's own minutes", () => {
    const player = { starterMinutes: 60, subMinutes: 23.6 };
    assert.equal(getDefaultMinutes(player, "sub"), 24);
  });
});

describe("estimatePoints", () => {
  it("pro-rates both individual and team points by minutes", () => {
    assert.equal(
      estimatePoints({ pointsPerMinute: 0.5, teamPoints: 8, minutes: 40 }),
      24,
    );
  });
});
