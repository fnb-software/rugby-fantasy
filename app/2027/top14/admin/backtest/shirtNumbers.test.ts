import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getShirtNumberStats } from "./shirtNumbers";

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

const stats = () =>
  getShirtNumberStats(
    [
      makePlayer(1, "Mover", [game(1, 10), game(2, 20)]),
      makePlayer(2, "Fixed", [game(1, 40)]),
    ],
    lineups,
  );

describe("getShirtNumberStats", () => {
  it("averages individual points by registered position and shirt", () => {
    const eight = stats().rows.find((r) => r.number === 8)!;
    assert.deepEqual([eight.starts, eight.per80], [2, 30]);
  });

  it("compares a number with the same player's other numbers", () => {
    const eight = stats().rows.find((r) => r.number === 8)!;
    assert.deepEqual([eight.versusOwn, eight.versusOwnStarts], [10, 1]);
  });

  it("counts starts it cannot find in the lineup", () => {
    const r = getShirtNumberStats([makePlayer(3, "Missing", [game(1, 1)])], lineups);
    assert.equal(r.unmatched, 1);
  });
});
