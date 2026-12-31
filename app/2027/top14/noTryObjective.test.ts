import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NO_TRY_OBJECTIVE_LABEL,
  getAdminObjectiveOverrides,
  getExperimentFixtures,
  getNoTryObjectivePoints,
  getPastRoundObjectiveOverrides,
  getRoundCompletion,
  getTryPointDeduction,
} from "./noTryObjective";
import type { RawPlayer } from "./noTryObjective";
import type { Match } from "./admin/backtest/backtest";

type TestRound = {
  numero: number;
  points?: string;
  stats?: Array<{ libelle: string; total: number }>;
  titulaire?: boolean;
  remplacant?: boolean;
};

const detail = (
  numero: number,
  points: string,
  stats: NonNullable<TestRound["stats"]>,
  overrides: Partial<TestRound> = {},
) => ({
  numero,
  points,
  stats,
  titulaire: true,
  remplacant: false,
  ...overrides,
});

const makePlayer = (
  position: string,
  details: TestRound[],
  overrides: Partial<RawPlayer> = {},
) => ({
  id: 1,
  club: "A",
  position,
  stats: { detail: details },
  ...overrides,
});

const finishedMatch = {
  clubdom: "A",
  clubext: "B",
  but_dom: 20,
  but_ext: 10,
  statut: "lib_match_gagnant",
};

const appearancePlayers = (countA = 20, countB = 20) => [
  ...Array.from({ length: countA }, (_, i) => ({
    id: i + 1,
    club: "A",
    stats: {
      detail: [detail(1, "0", [])],
    },
  })),
  ...Array.from({ length: countB }, (_, i) => ({
    id: 1001 + i,
    club: "B",
    stats: {
      detail: [detail(1, "0", [])],
    },
  })),
];

describe("no-try objective points", () => {
  it("deducts every forward try and leaves other and team points intact", () => {
    const player = makePlayer("lib_pilier", [
      detail(2, "40", [
        { libelle: "lib_essai", total: 2 },
        { libelle: "lib_penalite", total: 1 },
        { libelle: "lib_placages", total: 4 },
      ]),
    ]);
    // 30 try points + 3 penalty + 4 tackles + 3 team points = 40.
    assert.equal(getTryPointDeduction(player, 2), 30);
    assert.equal(getNoTryObjectivePoints(player, 2), 10);
  });

  it("uses the back try value", () => {
    const player = makePlayer("lib_34aile", [
      detail(2, "17", [
        { libelle: "lib_essai", total: 1 },
        { libelle: "lib_transformation", total: 1 },
        { libelle: "lib_placages", total: 2 },
      ]),
    ]);
    // 10 try + 2 conversion + 2 tackles + 3 team points = 17.
    assert.equal(getTryPointDeduction(player, 2), 10);
    assert.equal(getNoTryObjectivePoints(player, 2), 7);
  });

  it("selects the requested 1-based round", () => {
    const player = makePlayer("lib_pilier", [
      detail(1, "100", [{ libelle: "lib_essai", total: 1 }]),
      detail(2, "40", [{ libelle: "lib_essai", total: 2 }]),
    ]);
    assert.equal(getNoTryObjectivePoints(player, 1), 85);
    assert.equal(getNoTryObjectivePoints(player, 2), 10);
    assert.throws(() => getNoTryObjectivePoints(player, 0), /1-based round/);
  });

  it("uses the exact public experiment label", () => {
    assert.equal(
      NO_TRY_OBJECTIVE_LABEL,
      "No-try objective experiment — displayed scores include tries.",
    );
  });
});

describe("past-round objective overrides", () => {
  const starter = makePlayer("lib_pilier", [
    detail(2, "40", [{ libelle: "lib_essai", total: 2 }]),
  ]);
  const sub = makePlayer(
    "lib_34aile",
    [detail(2, "17", [{ libelle: "lib_essai", total: 1 }])],
    { id: 2 },
  );
  const predictions = [
    {
      id: 1,
      isTeamsheetStarter: true,
      isTeamsheetSub: false,
      hasTeamsheet: true,
    },
    {
      id: 2,
      isTeamsheetStarter: false,
      isTeamsheetSub: true,
      hasTeamsheet: true,
    },
  ];

  it("masks starter and sub objectives like the normal solver pool", () => {
    const overrides = getPastRoundObjectiveOverrides({
      players: [starter, sub],
      predictions,
      round: 2,
    });
    assert.deepEqual(overrides.get(1), { value: 10, subValue: 0 });
    assert.deepEqual(overrides.get(2), { value: 7, subValue: 7 });
  });

  it("gives fake fillers zero without requiring raw details", () => {
    const fake = { id: -1, id_position: 10, id_club: -1 };
    const overrides = getPastRoundObjectiveOverrides({
      players: [starter, sub, fake],
      predictions: [...predictions, { id: -1 }],
      round: 2,
    });
    assert.deepEqual(overrides.get(-1), { value: 0, subValue: 0 });
  });

  it("does not mutate players, predictions or fixtures", () => {
    const players = [starter, sub];
    const fixtures = { 2: [finishedMatch] };
    const before = JSON.parse(JSON.stringify({ players, predictions, fixtures }));
    getPastRoundObjectiveOverrides({ players, predictions, round: 2 });
    getRoundCompletion({ players, fixtures, round: 2 });
    assert.deepEqual({ players, predictions, fixtures }, before);
  });

  it("throws clear experimental errors for missing raw data", () => {
    const noDetail = makePlayer("lib_pilier", []);
    assert.throws(
      () => getNoTryObjectivePoints(noDetail, 2),
      /No-try objective experiment: missing raw stats for player 1 in round 2/,
    );
    const noStats = makePlayer("lib_pilier", [
      { numero: 2, points: "4", titulaire: true },
    ]);
    assert.throws(
      () =>
        getPastRoundObjectiveOverrides({
          players: [noStats],
          predictions: [predictions[0]],
          round: 2,
        }),
      /No-try objective experiment: missing raw stat details for player 1 in round 2/,
    );
  });
});

describe("admin objective overrides", () => {
  it("overrides eligible players and leaves absent non candidates alone", () => {
    const eligible = makePlayer("lib_pilier", [
      detail(2, "40", [{ libelle: "lib_essai", total: 2 }]),
    ]);
    const notPlayed = makePlayer("lib_pilier", [], { id: 2 });
    const fake = { id: -1 };
    const overrides = getAdminObjectiveOverrides({
      players: [eligible, notPlayed, fake],
      round: 2,
    });
    assert.deepEqual(overrides.get(1), { value: 10 });
    assert.equal(overrides.has(2), false);
    assert.deepEqual(overrides.get(-1), { value: 0, subValue: 0 });
  });
});

describe("experiment fixture loading", () => {
  it("does not read fixtures for non-admins", async () => {
    let calls = 0;
    const fixtures = await getExperimentFixtures({
      isAdmin: false,
      loadFixtures: async () => {
        calls += 1;
        throw new Error("non-admin read must not happen");
      },
    });
    assert.deepEqual(fixtures, {});
    assert.equal(calls, 0);
  });

  it("preserves admin fixture loading failure", async () => {
    const fixtures = await getExperimentFixtures({
      isAdmin: true,
      loadFixtures: async () => {
        throw new Error("malformed results JSON");
      },
    });
    assert.equal(fixtures, null);
  });

  it("returns admin fixtures when loading succeeds", async () => {
    const expected = { 1: [] };
    const fixtures = await getExperimentFixtures({
      isAdmin: true,
      loadFixtures: async () => expected,
    });
    assert.equal(fixtures, expected);
  });
});

describe("completed-round check", () => {
  it("accepts finished matches with twenty appearances per club", () => {
    const players = appearancePlayers();
    const fixtures = { 1: [finishedMatch] };
    assert.deepEqual(getRoundCompletion({ players, fixtures, round: 1 }), {
      complete: true,
      reason: undefined,
    });
  });

  it("rejects unfinished matches", () => {
    const players = appearancePlayers();
    const fixtures = { 1: [{ ...finishedMatch, but_dom: "" }] };
    assert.deepEqual(getRoundCompletion({ players, fixtures, round: 1 }), {
      complete: false,
      reason: "unfinished matches",
    });
  });

  it("reports unavailable fixture data separately from unfinished matches", () => {
    assert.deepEqual(
      getRoundCompletion({
        players: appearancePlayers(),
        fixtures: {},
        round: 1,
        fixturesUnavailable: true,
      }),
      { complete: false, reason: "fixture data unavailable" },
    );
  });

  it("rejects short player data", () => {
    const players = appearancePlayers(19, 20);
    const fixtures = { 1: [finishedMatch] };
    assert.deepEqual(getRoundCompletion({ players, fixtures, round: 1 }), {
      complete: false,
      reason: "short player data",
    });
  });

  it("treats an absent round as unfinished without mutating fixtures", () => {
    const fixtures: Record<number, Match[]> = {};
    const before = JSON.stringify(fixtures);
    assert.deepEqual(
      getRoundCompletion({ players: appearancePlayers(), fixtures, round: 1 }),
      { complete: false, reason: "unfinished matches" },
    );
    assert.equal(JSON.stringify(fixtures), before);
  });
});
