import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COMPARABLE,
  getLeaderPoints,
  getLeaderTeams,
  getLeagueBestPoints,
  getTeamScorer,
  getTeamScores,
  type SnapshotPlayer,
} from "./myTeamScore";
import type { Slot, TeamSheets, TopPicks } from "./myTeam";

// slots 0-14 starters, 15 supersub, 16-17 subs; the captain is player 8
const makeTeam = (offset = 0) => ({
  teamIds: Array.from({ length: 18 }, (_, i) => i + 1 + offset),
  captainId: 8 + offset,
});

// the slots of makeTeam(offset), as saved
const makeSlots = (offset = 0): Slot[] =>
  makeTeam(offset).teamIds.map((id, i) => ({
    id,
    place: i < 15 ? "terrain" : "banc",
    numplace: i < 15 ? i + 1 : i - 14,
    capitaine: id === makeTeam(offset).captainId,
    supersub: i === 15 ? 1 : 0,
  }));

// everyone of makeTeam(offset) scored `points` in round 3, players 16-18 off the bench
const makePlayers = (points = 10, offset = 0, overrides: Record<number, object> = {}) =>
  makeTeam(offset).teamIds.map((id, i) => ({
    id,
    stats: {
      detail: [
        {
          numero: 3,
          points: String(points),
          titulaire: i < 15,
          remplacant: i >= 15,
          ...overrides[id],
        },
      ],
    },
  }));

describe("getTeamScorer", () => {
  const score = (players: SnapshotPlayer[], options = {}) =>
    getTeamScorer(players)(makeTeam(), 3, options);

  it("counts the captain twice, a supersub off the bench triple and subs half", () => {
    // 15 x 10 + 10 for the captain + 30 + 5 + 5
    assert.equal(score(makePlayers()), 200);
  });

  it("counts a supersub who started at half", () => {
    const players = makePlayers(10, 0, { 16: { titulaire: true, remplacant: false } });
    assert.equal(score(players), 175);
  });

  it("gives nothing for a supersub who did not come on", () => {
    const players = makePlayers(10, 0, { 16: { titulaire: false, remplacant: false } });
    assert.equal(score(players), 170);
  });

  it("gives nothing for a captain who did not play", () => {
    const players = makePlayers(10, 0, { 8: { titulaire: false } });
    assert.equal(score(players), 180);
  });

  it("leaves out the supersub and the captain's bonus when comparing", () => {
    assert.equal(score(makePlayers(), COMPARABLE), 160);
  });

  it("gives no score for a round nobody appeared in", () => {
    assert.equal(getTeamScorer(makePlayers())(makeTeam(), 4), undefined);
  });

  it("gives 0, not nothing, when others appeared but none of the team", () => {
    assert.equal(score(makePlayers(10, 100)), 0);
  });
});

describe("getTeamScores", () => {
  it("leaves out the rounds without stats", () => {
    const teams = { "3": makeTeam(), "4": makeTeam() };
    assert.deepEqual(getTeamScores(teams, makePlayers()), { "3": 200 });
  });
});

// three squads with different players, who scored 10, 30 and 20 each
const players = [
  ...makePlayers(10, 1000),
  ...makePlayers(30, 2000),
  ...makePlayers(20, 3000),
  ...makePlayers(99, 4000),
];
const leader = (groupId: number, rank: number, offset: number): TopPicks => ({
  groupId,
  rank,
  idjg: offset,
  sheets: { "3": makeSlots(offset) },
});
const mine: TeamSheets = { "3": makeSlots(4000) };

describe("getLeaderPoints", () => {
  it("averages the comparable scores of the top 3 of group 1", () => {
    const top = [
      leader(1, 1, 1000),
      leader(1, 2, 2000),
      leader(1, 3, 3000),
      leader(1, 4, 4000),
      leader(7, 1, 4000),
    ];
    // 16 counted slots of 20 points on average
    assert.equal(getLeaderPoints(top, players)["3"], 320);
  });

  it("takes the first group when there is no group 1", () => {
    const top = [leader(2, 1, 1000), leader(3, 1, 2000)];
    assert.equal(getLeaderPoints(top, players)["3"], 160);
  });

  it("has no round without stats", () => {
    assert.deepEqual(getLeaderPoints([leader(1, 1, 1000)], []), {});
  });
});

describe("getLeaderTeams", () => {
  it("keeps the best team of the top 3 of group 1 by full score", () => {
    const top = [
      leader(1, 1, 1000),
      leader(1, 2, 2000),
      leader(1, 4, 4000),
      leader(7, 1, 4000),
    ];
    assert.deepEqual(getLeaderTeams(top, players)["3"], makeTeam(2000));
  });

  it("leaves out your own team", () => {
    const top = [leader(1, 1, 4000), leader(1, 2, 1000)];
    assert.deepEqual(getLeaderTeams(top, players, mine)["3"], makeTeam(1000));
  });

  it("has no team for a round without stats", () => {
    assert.deepEqual(getLeaderTeams([leader(1, 1, 1000)], []), {});
  });
});

describe("getLeagueBestPoints", () => {
  it("takes the best of the last group, you left out", () => {
    const top = [
      leader(1, 1, 4000),
      leader(7, 1, 4000),
      leader(7, 2, 2000),
      leader(7, 3, 3000),
    ];
    assert.equal(getLeagueBestPoints(top, players, mine)["3"], 480);
  });

  it("is empty with only the leaders' group", () => {
    assert.deepEqual(getLeagueBestPoints([leader(1, 1, 1000)], players), {});
  });
});
