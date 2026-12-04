import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyMinAppearances,
  blendAverage,
  getActualMargins,
  getPredictionErrors,
  getTopPredictions,
  getTypicalScores,
  predictRound,
  scoreTeam,
} from "./backtest";

const makeRound = (numero: number, tackles: number, overrides: any = {}) => ({
  numero,
  points: "0",
  minutes: 80,
  titulaire: true,
  remplacant: false,
  stats: [{ libelle: "lib_placages", total: tackles }],
  ...overrides,
});

const makePrediction = (id: number, overrides: any = {}) => ({
  id,
  id_club: 1,
  id_position: 12,
  valeur: 1,
  isTeamsheetStarter: true,
  isTeamsheetSub: false,
  hasTeamsheet: true as const,
  startCount: 3,
  subCount: 0,
  expectedStarterPoints: 20,
  expectedSubPoints: 0,
  actual: 10,
  ...overrides,
});

const match = {
  clubdom: "Pau",
  clubext: "Lyon",
  but_dom: 20,
  but_ext: 13,
  statut: "lib_match_gagnant",
};

describe("predictRound", () => {
  const predict = (detail: any[]) =>
    predictRound({
      players: [{ id: 1, club: "Pau", position: "lib_pilier", stats: { detail } }],
      matches: [match],
      round: 2,
      margins: {},
    });

  it("does not let the round being tested, or later ones, into the prediction", () => {
    const [p] = predict([makeRound(1, 10), makeRound(2, 50), makeRound(3, 90)]);
    // 10 tackles + home draw (2 team points)
    assert.equal(p.expectedStarterPoints, 12);
  });

  it("skips players who did not appear in the round", () => {
    const out = makeRound(2, 0, { titulaire: false, remplacant: false });
    assert.deepEqual(predict([makeRound(1, 10), out]), []);
  });
});

describe("getActualMargins", () => {
  it("gives each club its own side of the margin", () => {
    assert.deepEqual(getActualMargins([match]), { Pau: 7, Lyon: -7 });
  });

  it("returns null instead of treating an unplayed fixture as a draw", () => {
    const unplayed = { ...match, but_dom: "", but_ext: "", statut: "lib_match_a_venir" };
    assert.equal(getActualMargins([match, unplayed]), null);
  });
});

describe("scoreTeam", () => {
  // slots: 0 captain, 1 starter, 15 supersub, 16 sub
  const score = (supersub: any) => {
    const teamIds = Array(18).fill(-1);
    teamIds[0] = 1;
    teamIds[1] = 2;
    teamIds[15] = 3;
    teamIds[16] = 4;
    return scoreTeam({
      teamIds,
      captainId: 1,
      predictions: [1, 2, 4].map((id) => makePrediction(id)).concat(makePrediction(3, supersub)),
    });
  };

  it("triples a supersub who came off the bench", () => {
    assert.equal(score({ isTeamsheetStarter: false, isTeamsheetSub: true }), 20 + 10 + 30 + 5);
  });

  it("halves a supersub who started", () => {
    assert.equal(score({}), 20 + 10 + 5 + 5);
  });
});

describe("applyMinAppearances", () => {
  it("zeroes only the role with too little history", () => {
    const [p] = applyMinAppearances(
      [makePrediction(1, { startCount: 3, subCount: 1, expectedSubPoints: 5 })],
      3,
    );
    assert.deepEqual([p.expectedStarterPoints, p.expectedSubPoints], [20, 0]);
  });
});

describe("getPredictionErrors", () => {
  it("separates size of error from direction of error", () => {
    const errors = getPredictionErrors([
      makePrediction(1, { actual: 10 }),
      makePrediction(2, { actual: 30 }),
    ]);
    assert.deepEqual(errors["3+"], { count: 2, actual: 20, meanError: 10, bias: 0 });
  });
});

describe("blendAverage", () => {
  const blend = (average: number, count: number, weight = 3) =>
    blendAverage({ average, count, typical: 15, weight });

  it("ranks a proven player above a one-off performance", () => {
    assert.ok(blend(25, 10) > blend(40, 1));
  });

  it("gives the typical score to a player without history", () => {
    assert.equal(blend(0, 0), 15);
  });

  it("changes nothing with a weight of 0", () => {
    assert.deepEqual([blend(40, 1, 0), blend(0, 0, 0)], [40, 0]);
  });
});

describe("getTypicalScores", () => {
  const players = [
    { position: "lib_pilier", stats: { detail: [makeRound(1, 10), makeRound(2, 90)] } },
    { position: "lib_pilier", stats: { detail: [makeRound(1, 20)] } },
    {
      position: "lib_pilier",
      stats: { detail: [makeRound(1, 4, { titulaire: false, remplacant: true })] },
    },
  ];

  it("separates roles and ignores the round being tested", () => {
    assert.deepEqual(getTypicalScores(players, 2), {
      "lib_pilier:starter": 15,
      "lib_pilier:sub": 4,
    });
  });
});

describe("getTopPredictions", () => {
  it("takes the highest predictions of each role", () => {
    const sub = { isTeamsheetStarter: false, isTeamsheetSub: true };
    const top = getTopPredictions(
      [
        makePrediction(1, { expectedStarterPoints: 5 }),
        makePrediction(2, { expectedStarterPoints: 30 }),
        makePrediction(3, { ...sub, expectedSubPoints: 1 }),
        makePrediction(4, { ...sub, expectedSubPoints: 9 }),
      ],
      { starters: 1, subs: 1 },
    );
    assert.deepEqual(top.map((p) => p.id), [2, 4]);
  });
});
