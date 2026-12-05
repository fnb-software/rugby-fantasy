import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getMinutesFactor,
  getSquadMinutesRole,
  parseStoredMinutes,
} from "./minutesOverride";

describe("getMinutesFactor", () => {
  it("leaves an untouched player alone", () => {
    assert.equal(getMinutesFactor(undefined, 60), 1);
  });

  it("scales with the typed minutes against the usual ones", () => {
    assert.equal(getMinutesFactor(30, 60), 0.5);
  });

  it("gives nothing to a player typed out of the match", () => {
    assert.equal(getMinutesFactor(0, 60), 0);
  });

  it("does not divide by zero usual minutes", () => {
    assert.equal(getMinutesFactor(20, 0), 1);
  });
});

describe("parseStoredMinutes", () => {
  it("reads typed minutes for both roles", () => {
    assert.deepEqual(parseStoredMinutes('{"starter:1":40,"sub:2":0}'), {
      "starter:1": 40,
      "sub:2": 0,
    });
  });

  it("drops entries that are not a match's minutes", () => {
    assert.deepEqual(
      parseStoredMinutes('{"starter:1":90,"sub:2":"20","other:3":10}'),
      {},
    );
  });

  it("reads broken or missing storage as nothing typed", () => {
    assert.deepEqual(
      [parseStoredMinutes("{"), parseStoredMinutes(null)],
      [{}, {}],
    );
  });
});

describe("getSquadMinutesRole", () => {
  const bench = {
    isSupersubSlot: false,
    filterByTeamsheet: true,
    isTeamsheetStarter: false,
    isTeamsheetSub: true,
  };

  it("edits bench minutes for a bench player", () => {
    assert.equal(getSquadMinutesRole(bench), "sub");
  });

  it("edits starting minutes for a bench player scored as a starter", () => {
    assert.equal(getSquadMinutesRole({ ...bench, filterByTeamsheet: false }), "starter");
  });

  it("keeps bench minutes in the supersub slot without the filter", () => {
    assert.equal(
      getSquadMinutesRole({ ...bench, filterByTeamsheet: false, isSupersubSlot: true }),
      "sub",
    );
  });

  it("edits starting minutes for a named starter, supersub slot included", () => {
    assert.equal(
      getSquadMinutesRole({ ...bench, isTeamsheetSub: false, isTeamsheetStarter: true, isSupersubSlot: true }),
      "starter",
    );
  });
});
