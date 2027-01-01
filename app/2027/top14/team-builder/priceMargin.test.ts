import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getPlayedClubMargins,
  getPlayedPriceMargins,
  getPriceMargins,
  MIN_PRICED_PLAYERS,
} from "./priceMargin";

// 23 players per club, all at `price`, appearing in rounds 1 to 15
const makeClub = (club: string, price: number) =>
  Array.from({ length: 23 }, (_, i) => ({
    club,
    nom: `X. ${club}${String.fromCharCode(97 + i)}`,
    nomcomplet: `Xavier ${club}${String.fromCharCode(97 + i)}`,
    valeur: String(price),
    stats: {
      detail: Array.from({ length: 14 }, (_, r) => ({
        numero: r + 1,
        titulaire: true,
        valeuravant: String(price),
      })),
    },
  }));
const players = [...makeClub("Rich", 20), ...makeClub("Poor", 10)];
const match = (clubdom: string, clubext: string, margin?: number) => ({
  clubdom,
  clubext,
  but_dom: margin === undefined ? "" : 30 + margin,
  but_ext: margin === undefined ? "" : 30,
});
// home advantage 5, plus 2 per point of price gap (gap 10)
const fixtures = Object.fromEntries(
  Array.from({ length: 15 }, (_, i) => [
    i + 1,
    i === 14
      ? [match("Poor", "Rich")]
      : [i % 2 ? match("Poor", "Rich", -15) : match("Rich", "Poor", 25)],
  ]),
);
const sheet = (club: string, size = 23) => ({
  starters: players
    .filter((p) => p.club === club)
    .slice(0, size)
    .map((p) => p.nomcomplet.split(" ")[1]!),
  subs: [],
});
const margins = (teamsheets: Record<string, ReturnType<typeof sheet>>, round = 15) =>
  getPriceMargins({ players, fixtures, round, teamsheets });

describe("getPriceMargins", () => {
  it("combines home advantage with the price gap", () => {
    const result = margins({ Poor: sheet("Poor"), Rich: sheet("Rich") });
    assert.equal(Math.round(result["Poor"]!), -15);
  });

  it("skips a fixture with too few of a side's players found", () => {
    const short = sheet("Rich", MIN_PRICED_PLAYERS - 1);
    assert.deepEqual(margins({ Poor: sheet("Poor"), Rich: short }), {});
  });

  it("gives nothing before there are enough results to fit", () => {
    assert.deepEqual(margins({ Poor: sheet("Poor"), Rich: sheet("Rich") }, 5), {});
  });
});

// the same players, appearing in round 15 too
const played = players.map((p) => ({
  ...p,
  stats: {
    detail: [
      ...p.stats.detail,
      { numero: 15, titulaire: true, valeuravant: p.valeur },
    ],
  },
}));

describe("getPlayedClubMargins", () => {
  it("gives each club its own side of the margin", () => {
    const result = getPlayedClubMargins(played, fixtures, 15);
    assert.equal(Math.round(result["Poor"]!), -15);
    assert.equal(result["Rich"], -result["Poor"]!);
  });

  it("is empty for a round that cannot be priced", () => {
    assert.deepEqual(getPlayedClubMargins(played, fixtures, 5), {});
  });
});

describe("getPlayedPriceMargins", () => {
  it("predicts a round from earlier ones, once there are enough", () => {
    const result = getPlayedPriceMargins(played, fixtures);
    // one match a round: only round 15 has 14 before it
    assert.deepEqual(Object.keys(result), ["15"]);
    assert.equal(Math.round(result["15"]!["Poor"]!), -15);
  });
});
