import { getChecklistOrder, getSupersubRank,
  getAverageLines, getPickStats,
} from './picks';
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparePicks,
  getBestChosenPick, getRateEstimates, getTopPick } from "./picks";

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
    all: current,
    ...overrides,
  });
};

describe("comparePicks", () => {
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

  it('picks the player passing most checks over a higher projection', () => {
    assert.equal(getTopPick(order, 'supersub')?.id, 2);
  });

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

describe('getSupersubRank', () => {
  const bench = [
    makePrediction(1, { actual: 30 }),
    makePrediction(2, { actual: 12 }),
    makePrediction(3, { actual: 12 }),
    makePrediction(4, { actual: 50, isTeamsheetStarter: true, isTeamsheetSub: false }),
  ] as any[];

  it('ranks among the bench players only, best first', () => {
    assert.deepEqual(getSupersubRank(bench, 1), { rank: 1, of: 3 });
  });

  it('gives tied players the same place', () => {
    assert.deepEqual(
      [getSupersubRank(bench, 2), getSupersubRank(bench, 3)],
      [
        { rank: 2, of: 3 },
        { rank: 2, of: 3 },
      ],
    );
  });

  it('has no place for someone not on the bench', () => {
    assert.equal(getSupersubRank(bench, 4), null);
  });
});

describe('getPickStats', () => {
  const bench = [
    makePrediction(1, { actual: 30 }),
    makePrediction(2, { actual: 12 }),
    makePrediction(3, { actual: 12 }),
    makePrediction(4, {
      actual: 50,
      isTeamsheetStarter: true,
      isTeamsheetSub: false,
    }),
  ];

  it('averages points and top-10 finishes over the same picked rounds', () => {
    assert.deepEqual(
      getPickStats([
        { predictions: bench, pick: { id: 1, points: 90 } },
        { predictions: bench, pick: { id: 2, points: 36 } },
        { predictions: bench, pick: null },
      ]),
      { points: 63, top10: 2, rounds: 2 },
    );
  });

  it('keeps a zero-point pick without a bench rank in the denominator', () => {
    assert.deepEqual(
      getPickStats([
        { predictions: bench, pick: { id: 2, points: 36 } },
        { predictions: bench, pick: { id: 99, points: 0 } },
      ]),
      { points: 18, top10: 1, rounds: 2 },
    );
  });

  it('has no statistics without a pick', () => {
    assert.equal(getPickStats([{ predictions: bench, pick: null }]), null);
  });
});

describe('getAverageLines', () => {
  const rounds = [{ round: 2 }, { round: 4 }, { round: 5 }];

  it('adds the average from a round that leaves some out', () => {
    assert.deepEqual(getAverageLines(rounds, 4)[1], {
      title: 'Average from round 4',
      over: [{ round: 4 }, { round: 5 }],
    });
  });

  it('keeps one line when nothing is left out', () => {
    assert.equal(getAverageLines(rounds, 2).length, 1);
  });

  it('keeps one line without a round', () => {
    assert.equal(getAverageLines(rounds).length, 1);
  });
});
