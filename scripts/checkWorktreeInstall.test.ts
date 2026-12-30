import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
const { checkInstalledTree, compareDependencyFiles } =
  require("./checkWorktreeInstall.cjs") as {
    checkInstalledTree: (root: string, lock: object) => string[];
    compareDependencyFiles: (root: string, base: string) => string[];
  };

type Lock = {
  packages: Record<string, { version?: string; optional?: boolean }>;
};

function writePackage(root: string, key: string, version: string) {
  const folder = path.join(root, ...key.split("/"));
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "package.json"), JSON.stringify({ version }));
}

function withInstalledTree(run: (root: string, lock: Lock) => void) {
  const root = mkdtempSync(path.join(tmpdir(), "install-tree-"));
  const lock: Lock = {
    packages: {
      "": {},
      "node_modules/required": { version: "1.0.0" },
      "node_modules/optional": { version: "1.0.0", optional: true },
    },
  };
  writePackage(root, "node_modules/required", "1.0.0");
  try {
    run(root, lock);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("checkInstalledTree", () => {
  it("accepts matching packages and an absent optional platform package", () => {
    withInstalledTree((root, lock) => {
      assert.deepEqual(checkInstalledTree(root, lock), []);
    });
  });

  it("detects a missing required package", () => {
    withInstalledTree((root, lock) => {
      rmSync(path.join(root, "node_modules/required"), { recursive: true });
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /required: missing/,
      );
    });
  });

  it("detects a stale installed package", () => {
    withInstalledTree((root, lock) => {
      writePackage(root, "node_modules/required", "2.0.0");
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /does not match lockfile 1.0.0/,
      );
    });
  });

  it("detects an installed package absent from the lockfile", () => {
    withInstalledTree((root, lock) => {
      writePackage(root, "node_modules/extra", "1.0.0");
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /extra: extraneous/,
      );
    });
  });
});

function git(root: string, ...args: string[]) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

function withRepository(run: (root: string, base: string) => void) {
  const root = mkdtempSync(path.join(tmpdir(), "install-gate-"));
  try {
    git(root, "init", "--quiet");
    git(root, "config", "user.email", "agent@example.invalid");
    git(root, "config", "user.name", "Agent Test");
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({
        scripts: { copy: "old" },
        dependencies: { example: "1.0.0" },
      }),
    );
    writeFileSync(
      path.join(root, "package-lock.json"),
      '{"lockfileVersion":3,"packages":{}}',
    );
    mkdirSync(path.join(root, "extension"));
    writeFileSync(
      path.join(root, "extension/package.json"),
      '{"dependencies":{}}',
    );
    writeFileSync(
      path.join(root, "extension/package-lock.json"),
      '{"lockfileVersion":3,"packages":{}}',
    );
    git(root, "add", ".");
    git(root, "commit", "--quiet", "-m", "base");
    run(root, git(root, "rev-parse", "HEAD").trim());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("compareDependencyFiles", () => {
  it("allows a package.json script-only change", () => {
    withRepository((root, base) => {
      const file = path.join(root, "package.json");
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      manifest.scripts.copy = "new";
      writeFileSync(file, JSON.stringify(manifest));
      assert.deepEqual(compareDependencyFiles(root, base), []);
    });
  });

  it("rejects a dependency declaration change", () => {
    withRepository((root, base) => {
      const file = path.join(root, "package.json");
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      manifest.dependencies.example = "2.0.0";
      writeFileSync(file, JSON.stringify(manifest));
      assert.match(
        compareDependencyFiles(root, base).join("\n"),
        /package.json: dependency declarations changed/,
      );
    });
  });

  it("includes extension lockfiles in the comparison", () => {
    withRepository((root, base) => {
      writeFileSync(
        path.join(root, "extension/package-lock.json"),
        '{"changed":true}',
      );
      assert.match(
        compareDependencyFiles(root, base).join("\n"),
        /extension.*package-lock\.json: lockfile changed/,
      );
    });
  });
});
