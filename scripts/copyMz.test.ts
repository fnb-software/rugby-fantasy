import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { copyMiniZinc } = require("./copyMz.cjs") as {
  copyMiniZinc: (
    rootDir?: string,
    resolve?: (request: string) => string,
  ) => void;
};

const files = ["minizinc-worker.js", "minizinc.wasm", "minizinc.data"];

function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), "copy-mz-"));
  const sources = new Map<string, string>();
  mkdirSync(path.join(root, "sources"));
  mkdirSync(path.join(root, "public"));
  for (const file of files) {
    const source = path.join(root, "sources", file);
    writeFileSync(source, `new ${file}`);
    writeFileSync(path.join(root, "public", file), `old ${file}`);
    sources.set(`minizinc/${file}`, source);
  }
  return { root, sources };
}

describe("copyMiniZinc", () => {
  it("resolves the three package files and overwrites them flat in public", () => {
    const { root, sources } = makeFixture();
    try {
      const requests: string[] = [];
      copyMiniZinc(root, (request) => {
        requests.push(request);
        return sources.get(request)!;
      });
      assert.deepEqual(
        requests,
        files.map((file) => `minizinc/${file}`),
      );
      for (const file of files) {
        assert.equal(
          readFileSync(path.join(root, "public", file), "utf8"),
          `new ${file}`,
        );
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
