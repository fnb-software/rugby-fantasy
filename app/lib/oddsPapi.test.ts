import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import {
  fetchRoundOdds,
  findFixture,
  getBookmakerMargin,
  getGapReason,
  getHandicapLines,
  toFixtureOdds,
  type ApiMarkets,
} from "./oddsPapi";
import {
  formatBookmakerMargin,
  toWholeMargin,
} from "../2027/top14/bookmakerOdds";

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

  it("rejects a lopsided line below the highest handicap", () => {
    assert.equal(margin(market(10, price(1.37), price(2.7))), "oneSided");
  });

  it("gives the highest handicap for a home favourite beyond it", () => {
    assert.equal(margin(market(20, price(1.37), price(2.7))), 10.5);
  });

  it("gives the highest handicap for an away favourite beyond it", () => {
    const both = getHandicapLines([definition(20, -10.5), definition(30, 10.5)]);
    const markets = market(30, price(2.7), price(1.37));
    assert.equal(getBookmakerMargin(markets, both, asOf), -10.5);
  });

  it("rejects the highest handicap when the other side is favoured there", () => {
    assert.equal(margin(market(20, price(2.7), price(1.37))), "oneSided");
  });

  it("says when prices exist only from after the deadline", () => {
    const later = [price(1.9, "2026-09-05T14:00:00.000000+00:00")];
    assert.equal(margin(market(10, later, later)), "afterDeadline");
  });

  it("says when there is no handicap", () => {
    assert.equal(margin({}), "noHandicap");
  });

  it("does not call a price suspended before the deadline a late one", () => {
    const off = [
      { ...price(1.9, "2026-09-05T10:00:00.000000+00:00"), active: false },
    ];
    assert.equal(margin(market(10, off, off)), "noHandicap");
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

describe("fetchRoundOdds", () => {
  const first = "2026-09-05T13:00:00.000Z";
  const matches = [
    { clubdom: "Pau", clubext: "Lyon", date_match: first },
    {
      clubdom: "Toulouse",
      clubext: "Toulon",
      date_match: "2026-09-06T19:00:00.000Z",
    },
  ];
  const ids: Record<string, [number, number]> = {
    Pau: [78973, 52812],
    Toulouse: [4217, 5760],
  };
  const fixtures = matches.map((m) => ({
    fixtureId: m.clubdom,
    participant1Id: ids[m.clubdom]![0],
    participant2Id: ids[m.clubdom]![1],
    startTime: m.date_match,
  }));
  const saved = { Pau: { margin: 3, books: { bet365: 3 }, fetchedAt: first } };
  const beforeRound = new Date("2026-09-04T12:00:00.000Z");
  const firstDay = new Date("2026-09-05T18:00:00.000Z");
  const afterRound = new Date("2026-09-07T12:00:00.000Z");

  let requests: string[];
  // when the prices in the history were made
  let historyTime: string;

  const respond = (endpoint: string) => {
    if (endpoint === "markets") return [definition(10, -4.5)];
    if (endpoint === "fixtures") return fixtures;
    const markets = (createdAt?: string) =>
      market(10, price(1.9, createdAt), price(1.9, createdAt));
    if (endpoint === "historical-odds") {
      const history = market(
        10,
        [price(1.9, historyTime)],
        [price(1.9, historyTime)],
      );
      return { bookmakers: { bet365: { markets: history } } };
    }
    return fixtures.map((f) => ({
      ...f,
      bookmakerOdds: { bet365: { markets: markets() } },
    }));
  };

  beforeEach(() => {
    requests = [];
    historyTime = "2026-09-05T10:00:00.000Z";
    process.env.ODDSPAPI_KEY = "fake";
    mock.method(globalThis, "fetch", async (url: string) => {
      const endpoint = new URL(url).pathname.split("/").at(-1)!;
      requests.push(endpoint);
      return Response.json(respond(endpoint));
    });
    // no waiting between calls
    mock.method(globalThis, "setTimeout", (done: () => void) => done());
  });
  afterEach(() => {
    mock.restoreAll();
    delete process.env.ODDSPAPI_KEY;
  });

  it("uses current odds before the round starts", async () => {
    const { odds } = await fetchRoundOdds(matches, {}, beforeRound);
    assert.equal(odds.Toulouse?.margin, 4.5);
  });

  it("says why an unplayed match of a started round is empty", async () => {
    const { missing } = await fetchRoundOdds(matches, saved, firstDay);
    assert.deepEqual(missing, [
      { match: "Toulouse - Toulon", reason: "roundStarted" },
    ]);
  });

  it("asks nothing when only unplayed matches are left", async () => {
    const { noOdds } = await fetchRoundOdds(matches, saved, firstDay);
    assert.deepEqual([requests, noOdds], [[], []]);
  });

  it("asks for no current odds once the round has started", async () => {
    await fetchRoundOdds(matches, {}, firstDay);
    assert.deepEqual(requests, ["markets", "fixtures", "historical-odds"]);
  });

  it("reads a played match's odds from before the deadline", async () => {
    const { odds } = await fetchRoundOdds(matches, saved, afterRound);
    assert.equal(odds.Toulouse?.margin, 4.5);
  });

  it("does not use a played match's later odds", async () => {
    historyTime = "2026-09-05T14:00:00.000Z";
    const { missing } = await fetchRoundOdds(matches, saved, afterRound);
    assert.deepEqual(missing, [
      { match: "Toulouse - Toulon", reason: "afterDeadline" },
    ]);
  });

  it("keeps a saved margin once the round has started", async () => {
    const { odds } = await fetchRoundOdds(matches, saved, afterRound);
    assert.equal(odds.Pau?.margin, 3);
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

describe("getGapReason", () => {
  it("prefers handicaps that were read to late ones", () => {
    const reasons = ["noHandicap", "afterDeadline", "oneSided"] as const;
    assert.equal(getGapReason([...reasons]), "oneSided");
  });

  it("prefers late handicaps to none", () => {
    assert.equal(
      getGapReason(["noHandicap", "afterDeadline"]),
      "afterDeadline",
    );
  });

  it("says no handicap for a match not found", () => {
    assert.equal(getGapReason(undefined), "noHandicap");
  });
});

describe("formatBookmakerMargin", () => {
  it("says a margin at the limit may be more, home and away", () => {
    assert.deepEqual(
      [formatBookmakerMargin(24.5), formatBookmakerMargin(-24.5)],
      ["+24.5 or\u00a0more", "-24.5 or\u00a0more"],
    );
  });

  it("leaves a margin just under the limit as it is", () => {
    assert.deepEqual(
      [formatBookmakerMargin(23.5), formatBookmakerMargin(-23.5)],
      ["+23.5", "-23.5"],
    );
  });
});

describe("toWholeMargin", () => {
  it("rounds home and away favourites alike", () => {
    assert.deepEqual([toWholeMargin(4.5), toWholeMargin(-4.5)], [5, -5]);
  });
});
