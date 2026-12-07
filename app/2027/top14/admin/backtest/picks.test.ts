import { getBuilderPriceOrder } from './picks';
import { getChecklistOrder } from './picks';
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparePicks,
  getBestChosenPick, getRateEstimates } from "./picks";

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
    shirt: current,
    venue: current,
    thin: current,
    all: current,
    ...overrides,
  });
};

const makeChecks = (passes: number) =>
  (["home", "margin", "rate", "tries"] as const).map((key, i) => ({
    key,
    status: i < passes ? ("pass" as const) : ("fail" as const),
    label: key,
    value: key,
  }));

describe("comparePicks", () => {
  it("takes the player passing most checks over a higher projection", () => {
    const checks = new Map([
      [1, makeChecks(2)],
      [2, makeChecks(3)],
    ]);
    assert.deepEqual(compare({ checks }).checklist, { id: 2, points: 90 });
  });

  it("has no checklist pick for the captain", () => {
    const checks = new Map([[3, makeChecks(4)]]);
    assert.equal(compare({ role: "captain", checks }).checklist, null);
  });

  it("triples the bench player each method would have chosen", () => {
    const r = compare();
    assert.deepEqual([r.current, r.best], [{ id: 1, points: 15 }, { id: 2, points: 90 }]);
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

describe('getBestChosenPick', () => {
  const predictions = [
    { id: 1, actual: 10, isTeamsheetSub: true },
    { id: 2, actual: 40, isTeamsheetSub: false },
  ] as any[];

  it('takes the pick that paid most, with the supersub multiplier', () => {
    assert.deepEqual(getBestChosenPick(predictions, [2, 1], 'supersub'), {
      id: 1,
      points: 30,
    });
  });

  it('is empty without a team', () => {
    assert.equal(getBestChosenPick(predictions, [], 'supersub'), null);
  });
});

describe('getChecklistOrder', () => {
  const player = (id: number, points: number) =>
    ({ id, isTeamsheetSub: true, expectedSubPoints: points }) as any;
  const check = (status: string) => [{ key: 'home', status }] as any;
  const order = getChecklistOrder(
    [player(1, 40), player(2, 10), player(3, 99)],
    new Map([
      [1, check('fail')],
      [2, check('pass')],
    ]),
  );

  it('puts more checks above more expected points', () => {
    assert.deepEqual(
      order.map((p) => [p.id, p.expectedSubPoints]),
      [
        [2, 2],
        [1, 1],
      ],
    );
  });
});

describe('getBuilderPriceOrder', () => {
  const prediction = (id: number, points: number) =>
    ({ id, isTeamsheetSub: true, expectedSubPoints: points }) as any;
  const player = (id: number, price: number) => ({
    id,
    valeur: price,
    stats: { detail: [] },
  });

  it('adds the places on score and price, ties going to the score', () => {
    const order = getBuilderPriceOrder({
      predictions: [prediction(1, 30), prediction(2, 20), prediction(3, 10)],
      players: [player(1, 5), player(2, 20), player(3, 10)],
      round: 2,
    });
    assert.deepEqual(
      order.map((p) => p.id),
      [2, 1, 3],
    );
  });
});
