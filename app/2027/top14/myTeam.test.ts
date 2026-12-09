import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getLeaderPoints,
  getComparablePoints,
  getEachLeader,
  getLeaderTeams,
  getLeagueBestPoints,
  isSameTeam,
  getStoredRounds,
  mergePicks,
  MAX_TOP,
  getMyTeam,
  parsePicks,
  parseTeamSheets,
  readMyTeams,
  trimSlot,
  type Slot,
  type StoredPicks,
} from "./myTeam";

const slot = (
  id: number,
  place: Slot["place"],
  numplace: number,
  overrides = {},
): Slot => ({
  id,
  place,
  numplace,
  capitaine: false,
  supersub: 0,
  points: 10,
  tituremp: "1.0",
  ...overrides,
});

const makeSlots = (): Slot[] => [
  ...Array.from({ length: 15 }, (_, i) =>
    slot(i + 1, "terrain", i + 1, {
      capitaine: i === 7,
      tituremp: i === 7 ? "2.0" : "1.0",
    }),
  ),
  slot(16, "banc", 1, { tituremp: "0.5" }),
  slot(17, "banc", 2, { supersub: 1, tituremp: "3.0" }),
  slot(18, "banc", 3, { tituremp: "0.5" }),
];

describe("getMyTeam", () => {
  it("puts the supersub in slot 15 wherever it sits on the bench", () => {
    assert.deepEqual(getMyTeam(makeSlots())!.teamIds.slice(15), [17, 16, 18]);
  });

  it("finds the captain", () => {
    assert.equal(getMyTeam(makeSlots())!.captainId, 8);
  });

  it("weighs each slot's raw points by the game's multiplier", () => {
    // 14 starters at 10, captain 20, supersub 30, two subs at 5
    assert.equal(getMyTeam(makeSlots())!.gamePoints, 200);
  });

  it("keeps an empty slot as player 0", () => {
    const slots = makeSlots();
    delete slots[0]!.id;
    assert.equal(getMyTeam(slots)!.teamIds[0], 0);
  });
});

describe("trimSlot", () => {
  it("keeps everything a team is read from", () => {
    const slots = makeSlots();
    assert.deepEqual(getMyTeam(slots.map(trimSlot)), getMyTeam(slots));
  });

  it("drops the rest of the player card", () => {
    const card = { ...makeSlots()[0]!, forme: {} } as Slot;
    assert.equal("forme" in trimSlot(card), false);
  });
});

describe("readMyTeams", () => {
  it("lists rounds that do not make a team", () => {
    const result = readMyTeams({ "1": makeSlots(), "2": makeSlots().slice(1) });
    assert.deepEqual(
      [Object.keys(result.teams), result.unreadable],
      [["1"], [2]],
    );
  });

  it("ignores teams stored in the older, already calculated form", () => {
    const old = { teamIds: [], captainId: 1, gamePoints: 1 } as any;
    assert.deepEqual(readMyTeams({ "3": old }).teams, {});
  });
});

describe("parseTeamSheets", () => {
  it("accepts slots by round, whatever they hold", () => {
    const sheets = { "3": [{ anything: 1 }] };
    assert.deepEqual(parseTeamSheets(sheets), sheets);
  });

  it("refuses an empty save, which would wipe stored teams", () => {
    assert.equal(parseTeamSheets({}), null);
  });

  it("refuses the calculated form older extensions send", () => {
    assert.equal(parseTeamSheets({ "3": { teamIds: [1] } }), null);
  });
});

describe("parsePicks", () => {
  const sheets = { "3": [{ anything: 1 }] };
  const makeTop = (overrides = {}) => ({
    groupId: 1,
    rank: 1,
    idjg: 2,
    sheets,
    ...overrides,
  });

  it("keeps the leaders apart from your rounds", () => {
    assert.deepEqual(parsePicks({ ...sheets, top: [makeTop()] }), {
      sheets,
      top: [makeTop()],
      before: null,
    });
  });

  it("accepts the rounds alone, as older extensions send them", () => {
    assert.deepEqual(parsePicks(sheets), { sheets, top: null, before: null });
  });

  it("drops anything else sent about a leader", () => {
    const body = { ...sheets, top: [makeTop({ name: "someone" })] };
    assert.deepEqual(parsePicks(body)!.top, [makeTop()]);
  });

  it("refuses leaders without your own rounds", () => {
    assert.equal(parsePicks({ top: [makeTop()] }), null);
  });
});

describe("getLeaderPoints", () => {
  // every slot scores 10 times its multiplier: 15 x 10 + 10 extra for the captain
  // + 5 + 30 + 5 on the bench
  const sheetOf = (points: number) =>
    Object.fromEntries([["3", makeSlots().map((s) => ({ ...s, points }))]]);
  const leader = (groupId: number, rank: number, points: number) => ({
    groupId,
    rank,
    idjg: 1,
    sheets: sheetOf(points),
  });
  const total = (points: number) => getComparablePoints(getMyTeam(makeSlots().map((s) => ({ ...s, points })))!);

  it("averages the leaders of group 1 by round", () => {
    const result = getLeaderPoints([leader(1, 1, 10), leader(1, 2, 20), leader(1, 3, 30)]);
    assert.equal(result["3"], total(20));
  });

  it("leaves out the other groups", () => {
    const result = getLeaderPoints([leader(1, 1, 10), leader(3, 1, 99)]);
    assert.equal(result["3"], total(10));
  });

  it("takes the first group when there is no group 1", () => {
    const result = getLeaderPoints([leader(2, 1, 10), leader(3, 1, 99)]);
    assert.equal(result["3"], total(10));
  });

  it("is empty without leaders", () => {
    assert.deepEqual(getLeaderPoints([]), {});
  });
});

describe("getLeaderTeams", () => {
  const sheetOf = (id: number, points: number) => ({
    "3": makeSlots().map((s) => ({ ...s, id: (s.id ?? 0) + id, points })),
  });
  const leader = (groupId: number, rank: number, points: number) => ({
    groupId,
    rank,
    idjg: rank + groupId * 100,
    sheets: sheetOf(rank * 1000, points),
  });

  it("keeps the best team of the top 3 of group 1 for each round", () => {
    const result = getLeaderTeams([leader(1, 1, 10), leader(1, 2, 30), leader(1, 3, 20)]);
    assert.equal(result["3"].teamIds[0], (makeSlots()[0].id ?? 0) + 2000);
  });

  it("leaves out ranks below 3 and the other groups", () => {
    const result = getLeaderTeams([leader(1, 1, 10), leader(1, 4, 99), leader(3, 1, 99)]);
    assert.equal(
      getComparablePoints(result["3"]),
      getLeaderPoints([leader(1, 1, 10)])["3"],
    );
  });

  it("leaves out your own team", () => {
    const mine = leader(1, 1, 99).sheets;
    const result = getLeaderTeams([leader(1, 1, 99), leader(1, 2, 10)], mine);
    assert.equal(result["3"].teamIds[0], (makeSlots()[0].id ?? 0) + 2000);
  });
});

describe("getEachLeader", () => {
  const leader = (groupId: number, rank: number) => ({
    groupId,
    rank,
    idjg: rank,
    sheets: {},
  });

  it("lists the top 3 of the leaders' group by rank", () => {
    const result = getEachLeader(
      [3, 1, 4, 2].map((rank) => leader(1, rank)).concat(leader(3, 1)),
    );
    assert.deepEqual(
      result.map((l) => l.rank),
      [1, 2, 3],
    );
  });
});

describe("getLeagueBestPoints", () => {
  const sheets = (points: number) => ({
    "3": makeSlots().map((s) => ({ ...s, points })),
  });
  const player = (groupId: number, rank: number, points: number) => ({
    groupId,
    rank,
    idjg: 1,
    sheets: sheets(points),
  });
  const total = (points: number) =>
    getComparablePoints(getMyTeam(makeSlots().map((s) => ({ ...s, points })))!);

  it("takes the best of the last group, not the leaders' group", () => {
    const result = getLeagueBestPoints([
      player(1, 1, 99),
      player(7, 1, 10),
      player(7, 2, 30),
      player(7, 3, 20),
    ]);
    assert.equal(result["3"], total(30));
  });

  it("leaves out your own team", () => {
    // your team has players nobody else picked
    const own = {
      "3": makeSlots().map((s) => ({ ...s, id: (s.id ?? 0) + 1000, points: 99 })),
    };
    const result = getLeagueBestPoints(
      [
        player(1, 1, 50),
        { groupId: 7, rank: 1, idjg: 9, sheets: own },
        player(7, 2, 30),
        player(7, 3, 20),
      ],
      own,
    );
    assert.equal(result["3"], total(30));
  });

  it("is empty with only the leaders' group", () => {
    assert.deepEqual(getLeagueBestPoints([player(1, 1, 10)]), {});
  });
});

describe("saved top players", () => {
  const sheets = { "3": makeSlots() };
  const top = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      groupId: 1,
      rank: i + 1,
      idjg: i + 1,
      sheets,
    }));

  it("accepts two groups of ten", () => {
    assert.equal(parsePicks({ ...sheets, top: top(MAX_TOP) })!.top!.length, MAX_TOP);
  });

  it("refuses more than that", () => {
    assert.equal(parsePicks({ ...sheets, top: top(MAX_TOP + 1) }), null);
  });

  it("counts only the first three as the leaders", () => {
    const players = top(10).map((t, i) => ({
      ...t,
      sheets: { "3": makeSlots().map((s) => ({ ...s, points: i < 3 ? 10 : 99 })) },
    }));
    const expected = getComparablePoints(getMyTeam(makeSlots().map((s) => ({ ...s, points: 10 })))!);
    assert.equal(getLeaderPoints(players)["3"], expected);
  });
});

describe("saving only what is new", () => {
  const slots = (n: number) => [{ id: n }] as unknown as Slot[];
  const stored = (x: object) => x as StoredPicks;
  const makeTop = (idjg: number, rounds: number[], overrides = {}) => ({
    groupId: 1,
    rank: 1,
    idjg,
    // other players than yours, or the server takes them for you
    sheets: Object.fromEntries(rounds.map((r) => [r, slots(r + 100)])),
    ...overrides,
  });
  const own = (rounds: number[]) =>
    Object.fromEntries(rounds.map((r) => [r, slots(r)]));

  it("accepts nothing new once the round is known", () => {
    assert.ok(parsePicks({ before: 5, top: [makeTop(2, [])] }));
  });

  it("refuses nothing new without the round", () => {
    assert.equal(parsePicks({ top: [makeTop(2, [])] }), null);
  });

  it("refuses a round that is not a number", () => {
    assert.equal(parsePicks({ ...own([1]), before: "5" }), null);
  });

  it("adds new rounds to the stored ones", () => {
    const merged = mergePicks(stored(own([1, 2])), {
      sheets: own([3]),
      top: null,
      before: 4,
    });
    assert.deepEqual(Object.keys(merged), ["1", "2", "3"]);
  });

  it("never keeps the current round or later, even stored", () => {
    const merged = mergePicks(
      stored({ ...own([1, 2, 3]), top: [makeTop(2, [1, 3])] }),
      { sheets: own([3]), top: [makeTop(2, [3])], before: 3 },
    );
    assert.deepEqual(Object.keys(merged).filter((k) => k !== "top"), ["1", "2"]);
    assert.deepEqual(Object.keys(merged.top![0].sheets), ["1"]);
  });

  it("completes a top player with the rounds stored for them", () => {
    const merged = mergePicks(
      stored({ ...own([1]), top: [makeTop(2, [1, 2], { rank: 5 })] }),
      { sheets: {}, top: [makeTop(2, [3], { rank: 1 })], before: 4 },
    );
    assert.deepEqual(Object.keys(merged.top![0].sheets), ["1", "2", "3"]);
    assert.equal(merged.top![0].rank, 1);
  });

  it("drops a player who left the top", () => {
    const merged = mergePicks(
      stored({ ...own([1]), top: [makeTop(2, [1]), makeTop(3, [1])] }),
      { sheets: {}, top: [makeTop(3, [])], before: 2 },
    );
    assert.deepEqual(merged.top!.map((t) => t.idjg), [3]);
  });

  it("keeps the stored top players when none are sent", () => {
    const merged = mergePicks(
      stored({ ...own([1]), top: [makeTop(2, [1])] }),
      { sheets: own([2]), top: null, before: 3 },
    );
    assert.equal(merged.top!.length, 1);
  });

  it("drops a top player who is you", () => {
    const merged = mergePicks(
      stored({ ...own([1, 2]), top: [makeTop(2, [1, 2], { sheets: own([1, 2]) }), makeTop(3, [1])] }),
      { sheets: {}, top: null, before: 3 },
    );
    assert.deepEqual(merged.top!.map((t) => t.idjg), [3]);
  });

  it("lists the stored rounds by player", () => {
    assert.deepEqual(
      getStoredRounds(stored({ ...own([1, 2]), top: [makeTop(7, [1])] })),
      { own: [1, 2], top: { 7: [1] } },
    );
  });
});

describe("isSameTeam", () => {
  const sheet = (ids: number[]) => ({
    "3": ids.map((id, i) => ({ place: "terrain", numplace: i + 1, id, capitaine: i === 0 })) as any,
  });

  it("matches the same players and captain", () => {
    assert.equal(isSameTeam(sheet([1, 2]), sheet([1, 2])), true);
  });

  it("differs when one player does", () => {
    assert.equal(isSameTeam(sheet([1, 2]), sheet([1, 3])), false);
  });

  it("needs a round in common", () => {
    assert.equal(isSameTeam(sheet([1]), { "4": sheet([1])["3"] }), false);
  });
});

describe("getComparablePoints", () => {
  it("takes off the supersub and counts the captain once", () => {
    const slots = makeSlots().map((s) =>
      s.supersub ? { ...s, points: 30, tituremp: "3" } : s,
    );
    const others = slots.filter((s) => !s.supersub);
    const expected = others.reduce(
      (sum, s) =>
        sum +
        (Number(s.points) || 0) *
          (s.capitaine ? 1 : Number(s.tituremp) || 0),
      0,
    );
    assert.equal(getComparablePoints(getMyTeam(slots)!), expected);
  });
});
