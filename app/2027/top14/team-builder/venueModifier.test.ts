import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getVenueModel,
  getVenueModifier,
  VENUE_STRENGTH,
} from "./venueModifier";

const fixture = (home: string, away: string, score: [number, number]) => ({
  clubdom: home,
  clubext: away,
  but_dom: score[0],
  but_ext: score[1],
});

const fixtures = {
  1: [fixture("Pau", "Lyon", [20, 10])],
  2: [fixture("Lyon", "Pau", [20, 10])],
  3: [fixture("Pau", "Lyon", [10, 20])],
};

const start = (numero: number, tackles: number) => ({
  numero,
  titulaire: true,
  minutes: 80,
  stats: [{ libelle: "lib_placages", total: tackles }],
});

// 5 more at home, 1 more per 2 points of margin
const detail = [start(1, 30), start(2, 15), start(3, 20)];
const player = { id: 1, club: "Pau", position: "lib_pilier", stats: { detail } };

const model = () => getVenueModel([player], fixtures, 4);
const modifier = (overrides: any = {}) =>
  getVenueModifier({
    model: model(),
    playerId: 1,
    isHome: true,
    margin: 10,
    ...overrides,
  });

describe("getVenueModel", () => {
  it("separates the home effect from the margin effect", () => {
    const { home, margin } = model();
    assert.deepEqual([home.toFixed(2), margin.toFixed(2)], ["5.00", "0.50"]);
  });

  it("fits each effect alone, which then takes what they share", () => {
    const { homeAlone, marginAlone } = model();
    assert.deepEqual(
      [homeAlone.toFixed(3), marginAlone.toFixed(3)],
      ["10.000", "0.625"],
    );
  });

  it("only uses earlier rounds", () => {
    assert.deepEqual(getVenueModel([player], fixtures, 1).history, {});
  });
});

describe("getVenueModifier", () => {
  it("applies part of the difference from the player's usual match", () => {
    // usual: 2/3 at home, margin -10/3
    const full = 5 * (1 / 3) + 0.5 * (10 + 10 / 3);
    assert.ok(Math.abs(modifier() - VENUE_STRENGTH * full) < 1e-9);
  });

  it("is lower away than at home", () => {
    assert.ok(modifier({ isHome: false }) < modifier());
  });

  it("is zero without an earlier start", () => {
    assert.equal(modifier({ playerId: 9 }), 0);
  });
});
