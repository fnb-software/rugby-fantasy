import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getEachLeader,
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
  ...overrides,
});

const makeSlots = (): Slot[] => [
  ...Array.from({ length: 15 }, (_, i) =>
    slot(i + 1, "terrain", i + 1, { capitaine: i === 7 }),
  ),
  slot(16, "banc", 1),
  slot(17, "banc", 2, { supersub: 1 }),
  slot(18, "banc", 3),
];

describe("getMyTeam", () => {
  it("puts the supersub in slot 15 wherever it sits on the bench", () => {
    assert.deepEqual(getMyTeam(makeSlots())!.teamIds.slice(15), [17, 16, 18]);
  });

  it("finds the captain", () => {
    assert.equal(getMyTeam(makeSlots())!.captainId, 8);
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

  it("drops the rest of the player card, its points included", () => {
    const card = {
      ...makeSlots()[0]!,
      forme: {},
      points: 12,
      tituremp: "2.0",
    } as Slot;
    assert.deepEqual(Object.keys(trimSlot(card)), [
      "place",
      "numplace",
      "id",
      "capitaine",
      "supersub",
    ]);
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

  it("drops the points stored before or sent by an older extension", () => {
    const old = () => makeSlots().map((s) => ({ ...s, points: 10, tituremp: "1.0" }));
    const other = () => old().map((s) => ({ ...s, id: s.id! + 100 }));
    const merged = mergePicks(
      stored({ "1": old(), top: [makeTop(2, [], { sheets: { "1": other() } })] }),
      { sheets: { "2": old() }, top: null, before: 3 },
    );
    assert.doesNotMatch(JSON.stringify(merged), /points|tituremp/);
    assert.deepEqual(Object.keys(merged.top![0].sheets), ["1"]);
  });

  it("drops a round stored already calculated", () => {
    const merged = mergePicks(
      stored({ "1": { teamIds: [1], gamePoints: 5 } }),
      { sheets: own([2]), top: null, before: 3 },
    );
    assert.deepEqual(Object.keys(merged), ["2"]);
  });

  it("lists the stored rounds by player", () => {
    assert.deepEqual(
      getStoredRounds(stored({ ...own([1, 2]), top: [makeTop(7, [1])] })),
      { own: [1, 2], top: { 7: [1] } },
    );
  });

  it("does not list a round that is not stored as slots", () => {
    const calculated = { "3": { teamIds: [1] } };
    const top = [makeTop(7, [], { sheets: calculated })];
    assert.deepEqual(
      getStoredRounds(stored({ ...own([1]), ...calculated, top })),
      { own: [1], top: { 7: [] } },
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
