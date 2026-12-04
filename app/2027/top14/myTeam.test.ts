import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getMyTeam, parseMyTeams } from "./myTeam";

const slot = (id: number, place: string, numplace: number, overrides = {}) => ({
  id,
  place,
  numplace,
  capitaine: false,
  supersub: 0,
  points: 10,
  tituremp: "1.0",
  ...overrides,
});

const makeBody = () => ({
  feuille: {
    postes: [
      ...Array.from({ length: 15 }, (_, i) =>
        slot(i + 1, "terrain", i + 1, {
          capitaine: i === 7,
          tituremp: i === 7 ? "2.0" : "1.0",
        }),
      ),
      slot(16, "banc", 1, { tituremp: "0.5" }),
      slot(17, "banc", 2, { supersub: 1, tituremp: "3.0" }),
      slot(18, "banc", 3, { tituremp: "0.5" }),
    ],
  },
});

describe("getMyTeam", () => {
  it("puts the supersub in slot 15 wherever it sits on the bench", () => {
    const team = getMyTeam(makeBody());
    assert.deepEqual(team.teamIds.slice(15), [17, 16, 18]);
  });

  it("finds the captain", () => {
    assert.equal(getMyTeam(makeBody()).captainId, 8);
  });

  it("weighs each slot's raw points by the game's multiplier", () => {
    // 14 starters at 10, captain 20, supersub 30, two subs at 5
    assert.equal(getMyTeam(makeBody()).gamePoints, 200);
  });

  it("keeps an empty slot as player 0", () => {
    const body = makeBody();
    (body.feuille.postes[0] as any).id = undefined;
    assert.equal(getMyTeam(body).teamIds[0], 0);
  });

  it("rejects an error response", () => {
    assert.throws(
      () => getMyTeam({ status: "error", message: "Unauthorized" }),
      /Unauthorized/,
    );
  });
});

describe("parseMyTeams", () => {
  const team = () => ({ ...getMyTeam(makeBody()) });

  it("accepts teams by round", () => {
    assert.deepEqual(parseMyTeams({ "3": team() }), { "3": team() });
  });

  it("refuses an empty save, which would wipe stored teams", () => {
    assert.equal(parseMyTeams({}), null);
  });

  it("refuses a team that is not 18 slots", () => {
    assert.equal(parseMyTeams({ "3": { ...team(), teamIds: [1] } }), null);
  });
});
