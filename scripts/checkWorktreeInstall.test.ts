import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const {
  checkInstalledTree,
  compareDependencyFiles,
  excludesHost,
  shadowingNodeModules,
} = require("./checkWorktreeInstall.cjs") as {
  checkInstalledTree: (root: string, lock: object) => string[];
  compareDependencyFiles: (root: string, base: string) => string[];
  excludesHost: (
    entry: LockEntry,
    host: { os: string; cpu: string; libc?: string },
  ) => boolean;
  shadowingNodeModules: (worktree: string, mainRoot: string) => string[];
};

type LockEntry = {
  version?: string;
  optional?: boolean;
  link?: boolean;
  resolved?: string;
  os?: string | string[];
  cpu?: string | string[];
  libc?: string | string[];
};
type Lock = { packages: Record<string, LockEntry> };
type Manifest = {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devEngines: { runtime: { name: string; version: string } };
  os: string[];
  gypfile: boolean;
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
      "node_modules/optional": {
        version: "1.0.0",
        optional: true,
        os: ["another-os"],
      },
      "node_modules/workspace": { resolved: "workspace", link: true },
    },
  };
  writePackage(root, "node_modules/required", "1.0.0");
  writePackage(root, "workspace", "1.0.0");
  symlinkSync(
    path.join(root, "workspace"),
    path.join(root, "node_modules/workspace"),
    process.platform === "win32" ? "junction" : "dir",
  );
  try {
    run(root, lock);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("excludesHost", () => {
  it("recognizes os, cpu and libc constraints", () => {
    const host = { os: "linux", cpu: "x64", libc: "glibc" };
    assert.equal(excludesHost({ os: ["darwin"] }, host), true);
    assert.equal(excludesHost({ cpu: ["arm64"] }, host), true);
    assert.equal(excludesHost({ libc: ["musl"] }, host), true);
    assert.equal(excludesHost({ os: ["any"] }, host), false);
    assert.equal(excludesHost({ cpu: ["any"] }, host), false);
    assert.equal(excludesHost({ libc: ["any"] }, host), false);
    assert.equal(excludesHost({ os: "any" }, host), false);
    assert.equal(
      excludesHost({ os: ["linux"], cpu: ["x64"], libc: ["glibc"] }, host),
      false,
    );
  });
});

describe("checkInstalledTree", () => {
  it("accepts matching packages, a valid workspace link and an excluded optional package", () => {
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

  it("does not excuse a missing optional package for the current platform", () => {
    withInstalledTree((root, lock) => {
      lock.packages["node_modules/optional"].os = [process.platform];
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /optional: missing installed package/,
      );
    });
  });

  it("does not excuse a missing optional package for the current CPU", () => {
    withInstalledTree((root, lock) => {
      lock.packages["node_modules/optional"].os = undefined;
      lock.packages["node_modules/optional"].cpu = [process.arch];
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /optional: missing installed package/,
      );
    });
  });

  it("does not excuse missing optional packages with an any constraint", () => {
    for (const field of ["os", "cpu", "libc"] as const) {
      withInstalledTree((root, lock) => {
        const optional = lock.packages["node_modules/optional"];
        optional.os = undefined;
        optional.cpu = undefined;
        optional.libc = undefined;
        optional[field] = ["any"];
        assert.match(
          checkInstalledTree(root, lock).join("\n"),
          /optional: missing installed package/,
        );
      });
    }
  });

  it("detects a missing workspace link", () => {
    withInstalledTree((root, lock) => {
      unlinkSync(path.join(root, "node_modules/workspace"));
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /workspace: missing workspace link/,
      );
    });
  });

  it("detects a workspace link with a missing target", () => {
    withInstalledTree((root, lock) => {
      rmSync(path.join(root, "workspace"), { recursive: true });
      assert.match(
        checkInstalledTree(root, lock).join("\n"),
        /workspace link target is missing/,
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
        scripts: {
          copy: "old",
          postinstall: "old-post",
          dependencies: "old-dependencies",
          prepack: "old-prepack",
          build: "old-build",
        },
        dependencies: { example: "1.0.0" },
        devEngines: { runtime: { name: "node", version: "1" } },
        os: ["linux"],
        gypfile: false,
      }),
    );
    writeFileSync(
      path.join(root, "package-lock.json"),
      '{"lockfileVersion":3,"packages":{}}',
    );
    writeFileSync(path.join(root, ".npmrc"), "fund=false\n");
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

function withManifestChange(change: (manifest: Manifest) => void) {
  withRepository((root, base) => {
    const file = path.join(root, "package.json");
    const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
    change(manifest);
    writeFileSync(file, JSON.stringify(manifest));
    assert.match(
      compareDependencyFiles(root, base).join("\n"),
      /install-relevant manifest fields changed/,
    );
  });
}

describe("compareDependencyFiles", () => {
  it("allows an unrelated package.json script change", () => {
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
        /install-relevant manifest fields changed/,
      );
    });
  });

  it("rejects a postinstall-only change", () => {
    withRepository((root, base) => {
      const file = path.join(root, "package.json");
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      manifest.scripts.postinstall = "new-post";
      writeFileSync(file, JSON.stringify(manifest));
      assert.match(
        compareDependencyFiles(root, base).join("\n"),
        /install-relevant manifest fields changed/,
      );
    });
  });

  it("rejects scripts.dependencies changes", () => {
    withManifestChange((manifest) => {
      manifest.scripts.dependencies = "new-dependencies";
    });
  });

  it("rejects scripts.prepack changes", () => {
    withManifestChange((manifest) => {
      manifest.scripts.prepack = "new-prepack";
    });
  });

  it("rejects scripts.build changes", () => {
    withManifestChange((manifest) => {
      manifest.scripts.build = "new-build";
    });
  });

  it("rejects devEngines changes", () => {
    withManifestChange((manifest) => {
      manifest.devEngines.runtime.version = "2";
    });
  });

  it("rejects os changes", () => {
    withManifestChange((manifest) => {
      manifest.os = ["win32"];
    });
  });

  it("rejects gypfile changes", () => {
    withManifestChange((manifest) => {
      manifest.gypfile = true;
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

  it("rejects package-manager configuration changes", () => {
    withRepository((root, base) => {
      writeFileSync(path.join(root, ".npmrc"), "fund=true\n");
      assert.match(
        compareDependencyFiles(root, base).join("\n"),
        /\.npmrc: package-manager configuration changed/,
      );
    });
  });
});

describe("shadowingNodeModules", () => {
  it("finds a stale worktree-local minizinc installation", () => {
    const root = mkdtempSync(path.join(tmpdir(), "shadowing-"));
    const main = path.join(root, "main");
    const worktree = path.join(main, ".claude", "worktrees", "test");
    try {
      writePackage(main, "node_modules/minizinc", "1.0.0");
      writePackage(worktree, "node_modules/minizinc", "0.0.1");
      assert.deepEqual(shadowingNodeModules(worktree, main), [
        path.join(worktree, "node_modules"),
      ]);
      assert.match(
        checkInstalledTree(worktree, {
          packages: { "node_modules/minizinc": { version: "1.0.0" } },
        }).join("\n"),
        /minizinc.*does not match lockfile 1.0.0/,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
