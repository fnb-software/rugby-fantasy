import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatReport, getCopyNotes } from "./formatReport";

const cell = (text: string, colSpan = 1) => ({ text, colSpan });

describe("formatReport", () => {
  it("keeps columns aligned under a heading that spans several", () => {
    const report = formatReport(
      ["blend 3"],
      [
        {
          title: "Scores",
          rows: [
            [cell(""), cell("Current", 2), cell("Blended", 2)],
            [cell("4"), cell("1"), cell("2"), cell("3"), cell("4 ")],
          ],
        },
      ],
    );
    assert.equal(
      report,
      "blend 3\n\nScores\n\tCurrent\t\tBlended\t\n4\t1\t2\t3\t4",
    );
  });
});

const makeState = (overrides = {}) => ({
  computed: { Margins: true, Supersub: true },
  running: false,
  ...overrides,
});

describe("getCopyNotes", () => {
  it("is empty when everything was computed and nothing ran", () => {
    assert.deepEqual(getCopyNotes(makeState()), []);
  });

  it("names the sections left out", () => {
    assert.deepEqual(
      getCopyNotes(makeState({ computed: { Margins: false, Captain: false } })),
      ["Not computed, so not included: Margins, Captain."],
    );
  });

  it("says how the team scores were run", () => {
    assert.deepEqual(getCopyNotes(makeState({ scoredWith: 0, running: true })), [
      "Team scores: min appearances 0.",
      "Team scores are incomplete: the run had not finished.",
    ]);
  });
});
