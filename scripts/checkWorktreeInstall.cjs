/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS keeps this checker directly runnable by Node. */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
]);

// package.json also contains scripts, which do not affect the installed tree.
// Keep the install-relevant fields together so a script-only edit can use the
// main checkout's dependencies.
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
  "peerDependenciesMeta",
  "bundledDependencies",
  "bundleDependencies",
  "workspaces",
  "overrides",
  "resolutions",
  "packageManager",
  "engines",
  "allowScripts",
];

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

function gitPaths(root, args) {
  return git(root, args).split("\0").filter(Boolean);
}

function isDependencyFile(file) {
  const name = path.posix.basename(file);
  return name === "package.json" || LOCKFILE_NAMES.has(name);
}

function currentFile(root, file) {
  const absolute = path.join(root, ...file.split("/"));
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : null;
}

function baseFile(root, base, file) {
  try {
    return git(root, ["show", `${base}:${file}`]);
  } catch {
    return null;
  }
}

function normalizeText(text) {
  return text.replace(/\r\n?/g, "\n");
}

function dependencySnapshot(manifest) {
  const snapshot = {};
  for (const field of DEPENDENCY_FIELDS) {
    if (Object.hasOwn(manifest, field)) snapshot[field] = manifest[field];
  }
  return snapshot;
}

// Compare every dependency manifest and lockfile in the index, the base and
// new files. A package.json may change its scripts, but not its install inputs.
function compareDependencyFiles(root, base) {
  const baseFiles = gitPaths(root, [
    "ls-tree",
    "-r",
    "--name-only",
    "-z",
    base,
    "--",
  ]);
  const currentFiles = [
    ...gitPaths(root, ["ls-files", "-z"]),
    ...gitPaths(root, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ];
  const files = [...new Set([...baseFiles, ...currentFiles])]
    .filter(isDependencyFile)
    .sort();
  const problems = [];

  for (const file of files) {
    const before = baseFile(root, base, file);
    const after = currentFile(root, file);
    if (before === null || after === null) {
      if (before !== after) {
        problems.push(`${file}: dependency file was added or deleted`);
      }
      continue;
    }
    if (normalizeText(before) === normalizeText(after)) continue;

    if (path.posix.basename(file) !== "package.json") {
      problems.push(`${file}: lockfile changed`);
      continue;
    }

    let beforeManifest;
    let afterManifest;
    try {
      beforeManifest = JSON.parse(before);
      afterManifest = JSON.parse(after);
    } catch (error) {
      problems.push(`${file}: cannot compare package.json (${error.message})`);
      continue;
    }
    if (
      !isDeepStrictEqual(
        dependencySnapshot(beforeManifest),
        dependencySnapshot(afterManifest),
      )
    ) {
      problems.push(`${file}: dependency declarations changed`);
    }
  }
  return problems;
}

// Return installed package paths keyed like the packages map in package-lock.
// Optional packages for other platforms are absent and are handled by the
// caller; an actually installed package still has to agree with the lockfile.
function installedPackages(root) {
  const packages = new Map();
  const nodeModules = path.join(root, "node_modules");
  if (!fs.existsSync(nodeModules)) return packages;

  function add(folder, key) {
    if (fs.existsSync(path.join(folder, "package.json")))
      packages.set(key, folder);
  }

  function walk(folder, prefix) {
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const absolute = path.join(folder, entry.name);
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      if (entry.name.startsWith("@")) {
        let scoped;
        try {
          scoped = fs.readdirSync(absolute, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const child of scoped) {
          if (child.name.startsWith(".")) continue;
          const childPath = path.join(absolute, child.name);
          if (!child.isDirectory() && !child.isSymbolicLink()) continue;
          const key = `${prefix}${entry.name}/${child.name}`;
          add(childPath, key);
          walk(path.join(childPath, "node_modules"), `${key}/node_modules/`);
        }
      } else {
        const key = prefix + entry.name;
        add(absolute, key);
        walk(path.join(absolute, "node_modules"), `${key}/node_modules/`);
      }
    }
  }

  walk(nodeModules, "node_modules/");
  return packages;
}

// Check the installed tree itself, not just package.json versus package-lock.
// Missing optional packages are normal on other platforms. Missing required,
// stale, invalid and extraneous installed packages all fail the check.
function checkInstalledTree(root, lock) {
  if (typeof lock === "string")
    lock = JSON.parse(fs.readFileSync(lock, "utf8"));
  if (
    !lock?.packages ||
    typeof lock.packages !== "object" ||
    Array.isArray(lock.packages)
  ) {
    return ["lockfile has no packages map"];
  }
  if (!fs.existsSync(path.join(root, "node_modules")))
    return ["node_modules is missing"];

  const expected = new Map();
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (
      key &&
      (key.startsWith("node_modules/") || key.includes("/node_modules/"))
    ) {
      expected.set(key, entry);
    }
  }
  const actual = installedPackages(root);
  const problems = [];

  for (const [key, entry] of expected) {
    if (entry.link) continue;
    const folder = actual.get(key);
    if (!folder) {
      if (!entry.optional) problems.push(`${key}: missing installed package`);
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(
        fs.readFileSync(path.join(folder, "package.json"), "utf8"),
      );
    } catch (error) {
      problems.push(
        `${key}: invalid installed package.json (${error.message})`,
      );
      continue;
    }
    if (entry.version && manifest.version !== entry.version) {
      problems.push(
        `${key}: installed version ${
          manifest.version ?? "unknown"
        } does not match lockfile ${entry.version}`,
      );
    }
  }
  for (const key of actual.keys()) {
    if (!expected.has(key))
      problems.push(`${key}: extraneous installed package`);
  }
  return problems;
}

function isNestedWorktree(worktree, mainRoot) {
  const relative = path.relative(
    path.join(mainRoot, ".claude", "worktrees"),
    worktree,
  );
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

function checkNoInstall(worktree, mainRoot, base) {
  const problems = compareDependencyFiles(worktree, base);
  const worktreeManifest = currentFile(worktree, "package.json");
  const mainManifest = currentFile(mainRoot, "package.json");
  const worktreeLock = currentFile(worktree, "package-lock.json");
  const mainLock = currentFile(mainRoot, "package-lock.json");

  if (worktreeManifest === null || mainManifest === null) {
    problems.push("package.json is missing from the worktree or main checkout");
  } else {
    try {
      if (
        !isDeepStrictEqual(
          dependencySnapshot(JSON.parse(worktreeManifest)),
          dependencySnapshot(JSON.parse(mainManifest)),
        )
      ) {
        problems.push(
          "main checkout package.json dependency declarations differ from the worktree",
        );
      }
    } catch (error) {
      problems.push(`cannot compare main package.json (${error.message})`);
    }
  }
  if (worktreeLock === null || mainLock === null) {
    problems.push(
      "package-lock.json is missing from the worktree or main checkout",
    );
  } else if (normalizeText(worktreeLock) !== normalizeText(mainLock)) {
    problems.push("main checkout package-lock.json differs from the worktree");
  }

  if (worktreeLock !== null) {
    try {
      problems.push(...checkInstalledTree(mainRoot, JSON.parse(worktreeLock)));
    } catch (error) {
      problems.push(`cannot check the main node_modules (${error.message})`);
    }
  }
  return problems;
}

function main() {
  const base = process.argv[2];
  if (!base) {
    console.error(
      "Usage: node scripts/checkWorktreeInstall.cjs <base-branch-or-sha>",
    );
    process.exitCode = 2;
    return;
  }
  const worktree = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const commonDir = git(worktree, [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]).trim();
  const mainRoot = path.resolve(commonDir, "..");
  if (!isNestedWorktree(worktree, mainRoot)) {
    throw new Error(
      "this checker is only for a worktree under the main checkout's .claude/worktrees",
    );
  }
  git(worktree, ["rev-parse", "--verify", `${base}^{commit}`]);
  const problems = checkNoInstall(worktree, mainRoot, base);
  if (problems.length > 0) {
    for (const problem of problems.slice(0, 20)) console.error(`- ${problem}`);
    if (problems.length > 20)
      console.error(`- ... and ${problems.length - 20} more`);
    console.error("Run npm install in this worktree.");
    process.exitCode = 1;
    return;
  }
  console.log("No-install check passed. Run npm run copy:mz in this worktree.");
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`No-install check failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  checkInstalledTree,
  checkNoInstall,
  compareDependencyFiles,
  dependencySnapshot,
  isNestedWorktree,
};
