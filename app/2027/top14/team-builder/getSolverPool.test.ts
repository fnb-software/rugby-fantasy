import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSolverPool } from "./getSolverPool";

const makePlayer = (id: number, overrides: any = {}) => ({
  id,
  proprietaire: { id: "", nom: undefined },
  hasTeamsheet: true,
  isTeamsheetStarter: true,
  isTeamsheetSub: false,
  expectedStarterPoints: 10,
  expectedSubPoints: 4,
  ...overrides,
});

const owned = (nom: string) => ({ proprietaire: { id: nom, nom } });

const poolIds = (players: any[], overrides: any = {}) =>
  getSolverPool({
    players,
    owner: "",
    filterByTeamsheet: true,
    lockedIds: [],
    reserveIds: [],
    excludedStarterIds: [],
    excludedSubIds: [],
    ...overrides,
  }).map((p: any) => p.id);

describe("getSolverPool", () => {
  it("keeps only the owner's and free players for 'owner + free'", () => {
    const players = [makePlayer(1), makePlayer(2, owned("me")), makePlayer(3, owned("rival"))];
    assert.deepEqual(poolIds(players, { owner: "free__me" }), [1, 2]);
  });

  it("keeps a locked player the owner filter would drop", () => {
    const players = [makePlayer(1, owned("rival")), makePlayer(2)];
    assert.deepEqual(poolIds(players, { owner: "__free__", lockedIds: [1] }), [1, 2]);
  });

  it("keeps a locked player who is not on a teamsheet", () => {
    const players = [makePlayer(1, { isTeamsheetStarter: false }), makePlayer(2)];
    assert.deepEqual(poolIds(players, { lockedIds: [1] }), [1, 2]);
  });

  it("drops players not on a teamsheet when the teamsheet filter is on", () => {
    const players = [makePlayer(1, { isTeamsheetStarter: false }), makePlayer(2)];
    assert.deepEqual(poolIds(players), [2]);
  });

  it("drops reserves", () => {
    assert.deepEqual(poolIds([makePlayer(1), makePlayer(2)], { reserveIds: [1] }), [2]);
  });
});
