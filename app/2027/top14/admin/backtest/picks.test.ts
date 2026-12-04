import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparePicks, getRateEstimates } from "./picks";

const makePrediction = (id: number, overrides: any = {}) => ({
  id,
  id_club: 1,
  id_position: 12,
  valeur: 1,
  isTeamsheetStarter: false,
  isTeamsheetSub: true,
  hasTeamsheet: true as const,
  startCount: 0,
  subCount: 1,
  expectedStarterPoints: 0,
  expectedSubPoints: 10,
  actual: 10,
  ...overrides,
});

const compare = (overrides: any = {}) => {
  const current = [
    makePrediction(1, { expectedSubPoints: 20, actual: 5 }),
    makePrediction(2, { expectedSubPoints: 10, actual: 30 }),
    makePrediction(3, { isTeamsheetStarter: true, isTeamsheetSub: false, actual: 40 }),
  ];
  return comparePicks({
    role: "supersub",
    current,
    blended: current,
    shirt: current,
    venue: current,
    thin: current,
    all: current,
    rate: new Map([[2, 50]]),
    ...overrides,
  });
};

describe("comparePicks", () => {
  it("triples the bench player each method would have chosen", () => {
    const r = compare();
    assert.deepEqual([r.current, r.rate], [{ id: 1, points: 15 }, { id: 2, points: 90 }]);
  });

  it("halves your supersub if they ended up starting", () => {
    assert.deepEqual(compare({ yourId: 3 }).you, { id: 3, points: 20 });
  });

  it("scores your pick zero if they did not play", () => {
    assert.deepEqual(compare({ yourId: 9 }).you, { id: 9, points: 0 });
  });

  it("limits every method to the squad", () => {
    assert.equal(compare({ squad: [1] }).best?.id, 1);
  });
});

describe("getRateEstimates", () => {
  const game = (numero: number, tackles: number) => ({
    numero,
    minutes: 40,
    titulaire: true,
    remplacant: false,
    stats: [{ libelle: "lib_placages", total: tackles }],
  });
  const estimate = (second: number) =>
    getRateEstimates({
      players: [
        { id: 1, club: "Pau", position: "lib_pilier", stats: { detail: [game(1, 10), game(2, second)] } },
      ],
      matches: [{ clubdom: "Pau", clubext: "Lyon", but_dom: "", but_ext: "", statut: "" }],
      round: 2,
      margins: {},
    }).get(1);

  it("does not depend on what happened in the round tested", () => {
    assert.equal(estimate(0), estimate(99));
  });
});
