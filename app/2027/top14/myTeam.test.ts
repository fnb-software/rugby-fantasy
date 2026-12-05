import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getMyTeam,
  parsePicks,
  parseTeamSheets,
  readMyTeams,
  trimSlot,
  type Slot,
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
    });
  });

  it("accepts the rounds alone, as older extensions send them", () => {
    assert.deepEqual(parsePicks(sheets), { sheets, top: [] });
  });

  it("drops anything else sent about a leader", () => {
    const body = { ...sheets, top: [makeTop({ name: "someone" })] };
    assert.deepEqual(parsePicks(body)!.top, [makeTop()]);
  });

  it("refuses leaders without your own rounds", () => {
    assert.equal(parsePicks({ top: [makeTop()] }), null);
  });
});
