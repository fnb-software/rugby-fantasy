import { getRoleTypicalScores } from "./backtest";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyMinAppearances,
  blendAverage,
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

describe("scoreTeam without the supersub", () => {
  const predictions = Array.from({ length: 18 }, (_, id) => ({
    id,
    actual: 10,
    isTeamsheetSub: id === 15,
  })) as any[];
  const team = {
    teamIds: predictions.map((p) => p.id),
    captainId: 0,
    predictions,
  };

  it("leaves out only the supersub slot", () => {
    assert.equal(
      scoreTeam(team) - scoreTeam({ ...team, withoutSupersub: true }),
      30,
    );
  });
});

describe("scoreTeam without the captain bonus", () => {
  const predictions = [{ id: 1, actual: 10 }] as any[];
  const team = { teamIds: [1], captainId: 1, predictions };

  it("counts the captain once", () => {
    assert.equal(scoreTeam({ ...team, withoutCaptainBonus: true }), 10);
  });
});

describe("getRoleTypicalScores", () => {
  // two tries as a starter and two off the bench, for a back
  const game = (numero: number, titulaire: boolean) => ({
    numero,
    titulaire,
    remplacant: !titulaire,
    stats: [{ libelle: "lib_essai", total: 2 }],
  });
  const players = [
    {
      position: "lib_34aile",
      stats: { detail: [game(1, true), game(2, false)] },
    },
  ];
  const { thin, bench } = getRoleTypicalScores(players, 3, {
    maxTries: 1,
    benchMaxTries: 0.5,
  });

  it("mixes each role under its own cap", () => {
    assert.equal(thin["lib_34aile:starter"], 2 * thin["lib_34aile:sub"]);
  });

  it("puts every role under the bench cap to scale starts", () => {
    assert.equal(bench["lib_34aile:starter"], bench["lib_34aile:sub"]);
  });
});
