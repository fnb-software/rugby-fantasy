import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getClubsWithoutTeamsheet } from "./teamsheets";

const matches = [
  { clubdom: "Pau", clubext: "Lyon" },
  { clubdom: "Toulon", clubext: "Castres" },
];

describe("getClubsWithoutTeamsheet", () => {
  it("lists clubs that are missing or have an empty teamsheet", () => {
    const teamsheets = {
      Pau: { starters: ["Robson"], subs: [] },
      Lyon: { starters: [], subs: [] },
      Toulon: { starters: [], subs: ["White"] },
    };
    assert.deepEqual(getClubsWithoutTeamsheet(matches, teamsheets), ["Lyon", "Castres"]);
  });
});
