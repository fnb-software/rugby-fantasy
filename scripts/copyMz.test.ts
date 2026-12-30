import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { copyMiniZinc, resolveFromInstall } = require("./copyMz.cjs") as {
  copyMiniZinc: (
    rootDir?: string,
    resolve?: (request: string) => string,
  ) => void;
  resolveFromInstall: (request: string, rootDir?: string) => string;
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

function makeMiniZinc(root: string, version: string, prefix: string) {
  const folder = path.join(root, "node_modules/minizinc");
  mkdirSync(path.join(folder, "dist"), { recursive: true });
  writeFileSync(
    path.join(folder, "package.json"),
    JSON.stringify({
      name: "minizinc",
      version,
      exports: Object.fromEntries(
        files.map((file) => [`./${file}`, `./dist/${file}`]),
      ),
    }),
  );
  for (const file of files) {
    writeFileSync(path.join(folder, "dist", file), `${prefix} ${file}`);
  }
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

  it("uses the main minizinc instead of a stale worktree-local copy", () => {
    const root = mkdtempSync(path.join(tmpdir(), "copy-mz-shadow-"));
    const main = path.join(root, "main");
    const worktree = path.join(root, "worktree");
    try {
      makeMiniZinc(main, "1.0.0", "main");
      makeMiniZinc(worktree, "0.0.1", "stale");
      copyMiniZinc(worktree, (request) => resolveFromInstall(request, main));
      for (const file of files) {
        assert.equal(
          readFileSync(path.join(worktree, "public", file), "utf8"),
          `main ${file}`,
        );
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
