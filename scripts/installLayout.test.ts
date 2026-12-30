import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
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
const { validatedInstallRoot } = require("./installLayout.cjs") as {
  validatedInstallRoot: (rootDir: string) => string;
};
const { copyMiniZinc } = require("./copyMz.cjs") as {
  copyMiniZinc: (rootDir?: string) => void;
};
const { checkNoInstall, clearInstallMarker, writeInstallMarker } =
  require("./checkWorktreeInstall.cjs") as {
    checkNoInstall: (
      worktree: string,
      mainRoot: string,
      base: string,
    ) => string[];
    clearInstallMarker: (worktree: string) => void;
    writeInstallMarker: (
      worktree: string,
      mainRoot: string,
      baseSha: string,
    ) => void;
  };

const files = ["minizinc-worker.js", "minizinc.wasm", "minizinc.data"];

function git(root: string, ...args: string[]) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

function writeJson(file: string, value: object) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

function writeMiniZinc(root: string, version: string) {
  const folder = path.join(root, "node_modules/minizinc");
  writeJson(path.join(folder, "package.json"), {
    name: "minizinc",
    version,
    exports: Object.fromEntries(
      files.map((file) => [`./${file}`, `./dist/${file}`]),
    ),
  });
  mkdirSync(path.join(folder, "dist"), { recursive: true });
  for (const file of files) {
    writeFileSync(path.join(folder, "dist", file), `${version} ${file}`);
  }
}

function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), "install-layout-"));
  const main = path.join(root, "main");
  mkdirSync(main, { recursive: true });
  git(main, "init", "--quiet");
  git(main, "config", "user.email", "agent@example.invalid");
  git(main, "config", "user.name", "Agent Test");
  writeJson(path.join(main, "package.json"), {
    name: "fixture",
    version: "1.0.0",
    dependencies: { minizinc: "1.0.0" },
    scripts: { postinstall: "copy" },
  });
  writeJson(path.join(main, "package-lock.json"), {
    lockfileVersion: 3,
    packages: {
      "": { dependencies: { minizinc: "1.0.0" } },
      "node_modules/minizinc": { version: "1.0.0" },
    },
  });
  writeFileSync(
    path.join(main, ".gitignore"),
    "node_modules\n.no-install-main\n",
  );
  writeMiniZinc(main, "1.0.0");
  git(main, "add", ".");
  git(main, "commit", "--quiet", "-m", "base");
  const base = git(main, "rev-parse", "HEAD").trim();
  const nested = path.join(main, ".claude", "worktrees", "nested");
  mkdirSync(path.dirname(nested), { recursive: true });
  git(main, "worktree", "add", "--detach", nested, base);
  return { root, main, nested, base };
}

function withFixture(run: (fixture: ReturnType<typeof makeFixture>) => void) {
  const fixture = makeFixture();
  const external = path.join(fixture.root, "base");
  try {
    run(fixture);
  } finally {
    for (const worktree of [fixture.nested, external]) {
      if (!existsSync(worktree)) continue;
      try {
        git(fixture.main, "worktree", "remove", "--force", worktree);
      } catch {
        // The worktree was already removed.
      }
    }
    rmSync(fixture.root, { recursive: true, force: true });
  }
}

describe("validatedInstallRoot", () => {
  it("uses main only for a validated nested no-install worktree", () => {
    withFixture(({ main, nested, base }) => {
      assert.deepEqual(checkNoInstall(nested, main, base), []);
      writeInstallMarker(nested, main, base);
      assert.equal(validatedInstallRoot(nested), main);
      copyMiniZinc(nested);
      for (const file of files) {
        assert.equal(
          readFileSync(path.join(nested, "public", file), "utf8"),
          `1.0.0 ${file}`,
        );
      }
    });
  });

  it("uses the fallback worktree installation after a failed gate and install", () => {
    withFixture(({ main, nested, base }) => {
      writeInstallMarker(nested, main, base);
      const manifestFile = path.join(nested, "package.json");
      const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
      manifest.dependencies.minizinc = "2.0.0";
      writeFileSync(manifestFile, JSON.stringify(manifest));
      assert.ok(checkNoInstall(nested, main, base).length > 0);
      clearInstallMarker(nested); // the failed gate invalidates the marker
      writeMiniZinc(nested, "2.0.0"); // the fallback npm install result
      assert.equal(validatedInstallRoot(nested), nested);
      copyMiniZinc(nested);
      for (const file of files) {
        assert.equal(
          readFileSync(path.join(nested, "public", file), "utf8"),
          `2.0.0 ${file}`,
        );
      }
    });
  });

  it("uses an external linked worktree's own install for a CI base", () => {
    withFixture(({ main, base, root }) => {
      const external = path.join(root, "base");
      git(main, "worktree", "add", "--detach", external, base);
      writeMiniZinc(external, "base"); // the CI base npm ci result
      assert.equal(validatedInstallRoot(external), external);
      copyMiniZinc(external);
      for (const file of files) {
        assert.equal(
          readFileSync(path.join(external, "public", file), "utf8"),
          `base ${file}`,
        );
      }
    });
  });
});
