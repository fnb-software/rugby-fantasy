import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getShirtStarts, mergeLineups } from "./shirtNumbers";

const game = (numero: number, tackles: number) => ({
  numero,
  minutes: 80,
  titulaire: true,
  remplacant: false,
  stats: [{ libelle: "lib_placages", total: tackles }],
});

const makePlayer = (id: number, name: string, detail: any[]) => ({
  id,
  nom: `X. ${name}`,
  nomcomplet: `Xavier ${name}`,
  club: "Pau",
  position: "lib_3emeligne",
  stats: { detail },
});

const sheet = (...entries: [string, number][]) => ({
  Pau: { starters: entries.map(([name, number]) => ({ name, number })), subs: [] },
});

const lineups = {
  "1": sheet(["Xavier MOVER", 6], ["Xavier FIXED", 8]),
  "2": sheet(["Xavier MOVER", 8]),
};

describe("getShirtStarts", () => {
  const starts = (name: string) =>
    getShirtStarts([makePlayer(1, name, [game(1, 10)])], lineups);

  it("reads the number worn from the lineup", () => {
    assert.deepEqual(
      starts("Mover").starts.map((s) => [s.round, s.number, s.points]),
      [[1, 6, 10]],
    );
  });

  it("counts starts it cannot find in the lineup", () => {
    assert.equal(starts("Missing").unmatched, 1);
  });
});

describe("mergeLineups", () => {
  const history = { "1": sheet(["A", 6]) };

  it("adds saved teamsheets for rounds the history lacks", () => {
    const merged = mergeLineups(history, { "2": sheet(["B", 7]) });
    assert.deepEqual(merged["2"], sheet(["B", 7]));
  });

  it("keeps the history over a saved sheet of the same round", () => {
    const merged = mergeLineups(history, { "1": sheet(["B", 7]) });
    assert.deepEqual(merged["1"], history["1"]);
  });

  it("ignores saved sheets without shirt numbers", () => {
    const probable = { Pau: { starters: ["B"], subs: [] } };
    assert.equal(mergeLineups(history, { "2": probable })["2"], undefined);
  });
});
