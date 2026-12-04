import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findMatchUrl,
  matchesLineupName,
  parseMatchPage,
  toInitialForm,
} from "./allrugby";

const player = (name: string) =>
  `<td class="x"><strong><a href="/joueurs/a-1.html" title="${name}">${name}</a></strong></td>`;
const row = (home: string, number: number, away: string) =>
  `<tr><td>9&#039;</td>${player(home)}<td class="c">${number}</td>${player(away)}</tr>`;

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
});
