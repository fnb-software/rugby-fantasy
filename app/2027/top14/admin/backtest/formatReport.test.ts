import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatReport } from "./formatReport";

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
