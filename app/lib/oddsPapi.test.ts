import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findFixture,
  getBookmakerMargin,
  getHandicapLines,
  toFixtureOdds,
  type ApiMarkets,
} from "./oddsPapi";
import { toWholeMargin } from "../2027/top14/bookmakerOdds";

const definition = (marketId: number, handicap: number) => ({
  marketId,
  sportId: 26,
  marketType: "spreads",
  period: "fulltime",
  handicap,
  outcomes: [
    { outcomeId: marketId, outcomeName: "1" },
    { outcomeId: marketId + 1, outcomeName: "2" },
  ],
});
const lines = getHandicapLines([definition(10, -4.5), definition(20, -10.5)]);

const price = (value: number, createdAt?: string) => ({
  price: value,
  active: true,
  createdAt,
});
const market = (id: number, home: any, away: any) => ({
  [id]: {
    outcomes: {
      [id]: { players: { "0": home } },
      [id + 1]: { players: { "0": away } },
    },
  },
});
const asOf = "2026-09-05T13:00:00.000Z";
const margin = (markets: ApiMarkets) =>
  getBookmakerMargin(markets, lines, asOf);

describe("getBookmakerMargin", () => {
  it("reads a home handicap of -4.5 as the home side by 4.5", () => {
    assert.equal(margin(market(10, price(1.9), price(1.9))), 4.5);
  });

  it("picks the line priced closest to even", () => {
    const markets = {
      ...market(20, price(2.7), price(1.37)),
      ...market(10, price(1.86), price(1.76)),
    };
    assert.equal(margin(markets), 4.5);
  });

  it("gives nothing when only a lopsided line is offered", () => {
    assert.equal(margin(market(20, price(2.7), price(1.37))), null);
  });

  it("ignores price changes made after the deadline", () => {
    const home = [
      price(5, "2026-09-05T14:00:00.000000+00:00"),
      price(1.9, "2026-09-05T10:00:00.000000+00:00"),
    ];
    const away = [price(1.9, "2026-09-05T10:00:00.000000+00:00")];
    assert.equal(margin(market(10, home, away)), 4.5);
  });
});

describe("findFixture", () => {
  const fixtures = [
    {
      fixtureId: "a",
      participant1Id: 78973,
      participant2Id: 52812,
      startTime: "2026-09-05T15:00:00.000Z",
    },
  ];
  const match = (clubdom: string, clubext: string, date_match: string) => ({
    clubdom,
    clubext,
    date_match,
  });

  it("matches the clubs the same way round", () => {
    const date = "2026-09-05T15:00:00.000Z";
    assert.equal(
      findFixture(fixtures, match("Pau", "Lyon", date))?.fixtureId,
      "a",
    );
    assert.equal(findFixture(fixtures, match("Lyon", "Pau", date)), undefined);
  });

  it("rejects the same pairing months apart", () => {
    const later = match("Pau", "Lyon", "2027-03-05T15:00:00.000Z");
    assert.equal(findFixture(fixtures, later), undefined);
  });
});

describe("toFixtureOdds", () => {
  const now = new Date(asOf);

  it("takes the middle bookmaker", () => {
    assert.equal(toFixtureOdds({ a: 4, b: 12, c: 5 }, now).margin, 5);
  });

  it("averages two bookmakers", () => {
    assert.equal(toFixtureOdds({ a: 4, b: 5 }, now).margin, 4.5);
  });
});

describe("toWholeMargin", () => {
  it("rounds home and away favourites alike", () => {
    assert.deepEqual([toWholeMargin(4.5), toWholeMargin(-4.5)], [5, -5]);
  });
});
