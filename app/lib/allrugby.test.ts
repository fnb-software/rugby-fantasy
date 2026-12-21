import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findMatchUrl,
  matchesLineupName,
  parseMatchInfo,
  parseMatchPage,
  toInitialForm,
} from "./allrugby";

const player = (name: string) =>
  `<td class="x"><strong><a href="/joueurs/a-1.html" title="${name}">${name}</a></strong></td>`;
const row = (home: string, number: number, away: string) =>
  `<tr><td>9&#039;</td>${player(home)}<td class="c">${number}</td>${player(away)}</tr>`;

const header = (date: string, time: string) => `
  <strong>Date : </strong>

      ${date}
      <strong>Coup d'envoi : </strong>${time}
      <strong>Stade : </strong>Stade Jean Dauger
  <strong>Competition : </strong>Top 14`;

describe("parseMatchInfo", () => {
  it("reads the stadium and the French summer time as UTC", () => {
    assert.deepEqual(
      parseMatchInfo(header("samedi 5 septembre 2026", "19h05")),
      { stadium: "Stade Jean Dauger", kickOff: "2026-09-05T17:05:00.000Z" },
    );
  });

  it("reads French winter time and accented months", () => {
    assert.equal(
      parseMatchInfo(header("samedi 19 décembre 2026", "14h30"))?.kickOff,
      "2026-12-19T13:30:00.000Z",
    );
  });

  it("keeps the stadium while the time is not announced", () => {
    assert.deepEqual(parseMatchInfo(header("samedi 2 janvier 2027", "")), {
      stadium: "Stade Jean Dauger",
      kickOff: undefined,
    });
  });

  it("gives nothing for a page without the header", () => {
    assert.equal(parseMatchInfo("<p>nothing</p>"), null);
  });
});

describe("parseMatchPage", () => {
  it("reads home on the left and away on the right of each number", () => {
    const html = `<table>${row("Andy BORDELAI", 1, "Kyle SINCKLER")}${row("Tom O&#039;FLAHERTY", 16, "Pierre DAMOND")}</table>`;
    assert.deepEqual(parseMatchPage(html), {
      home: [
        { number: 1, name: "Andy BORDELAI" },
        { number: 16, name: "Tom O'FLAHERTY" },
      ],
      away: [
        { number: 1, name: "Kyle SINCKLER" },
        { number: 16, name: "Pierre DAMOND" },
      ],
    });
  });

  it("ignores rows without a player next to a number", () => {
    const html = "<tr><td>Score</td><td>12</td><td>7</td></tr>";
    assert.deepEqual(parseMatchPage(html), { home: [], away: [] });
  });
});

describe("findMatchUrl", () => {
  const calendar = `<a href="/saison-2026-2027/matchs/paris-racing-92-26001.html">`;

  it("maps club names to the site's slugs, home side first", () => {
    const fixture = { clubdom: "Stade français", clubext: "Racing 92" };
    assert.equal(
      findMatchUrl(calendar, "2026-2027", fixture),
      "https://www.allrugby.com/saison-2026-2027/matchs/paris-racing-92-26001.html",
    );
  });

  it("does not return the reverse fixture", () => {
    const fixture = { clubdom: "Racing 92", clubext: "Stade français" };
    assert.equal(findMatchUrl(calendar, "2026-2027", fixture), null);
  });
});

describe("lineup names", () => {
  it("shortens to initial and capitalised surname", () => {
    assert.deepEqual(
      ["Rob DU PREEZ", "Tom McFARLAND"].map(toInitialForm),
      ["R. DU PREEZ", "T. McFARLAND"],
    );
  });

  it("matches a roster player whose full first name differs", () => {
    const p = { nom: "R. du Preez", nomcomplet: "Robert du Preez" };
    assert.ok(matchesLineupName(p, "Rob DU PREEZ"));
  });

  it("matches a compound surname written the other way round", () => {
    const p = { nom: "R. Bonnard Martin", nomcomplet: "Romeo Bonnard Martin" };
    assert.ok(matchesLineupName(p, "Roméo MARTIN-BONNARD"));
    assert.ok(matchesLineupName(p, "MARTIN-BONNARD"));
  });

  it("does not match on a single shared word without the initial form", () => {
    const p = { nom: "R. Bonnard Martin", nomcomplet: "Romeo Bonnard Martin" };
    assert.ok(!matchesLineupName(p, "Paul Martin"));
  });
});
