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
const PACKAGE_MANAGER_CONFIG_NAMES = new Set([
  ".npmrc",
  ".yarnrc",
  ".yarnrc.yml",
  ".pnpmrc",
  "bunfig.toml",
]);
const INSTALL_MARKER = ".no-install-main";
const LIFECYCLE_SCRIPTS = [
  "preinstall",
  "install",
  "postinstall",
  "preuninstall",
  "uninstall",
  "postuninstall",
  "preversion",
  "version",
  "postversion",
  "prepublish",
  "prepublishOnly",
  "publish",
  "postpublish",
  "preprepare",
  "prepare",
  "postprepare",
  "prepack",
  "postpack",
  "dependencies",
  "build",
];

// Keep install inputs together. Unrelated script edits are allowed, but npm
// lifecycle scripts can change what an install does and are compared too.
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
  "devEngines",
  "os",
  "gypfile",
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

function mainCheckoutRoot(worktree) {
  const commonDir = git(worktree, [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]).trim();
  return path.resolve(commonDir, "..");
}

function installMarkerPath(worktree) {
  return path.join(worktree, INSTALL_MARKER);
}

function clearInstallMarker(worktree) {
  fs.rmSync(installMarkerPath(worktree), { force: true });
}

function writeInstallMarker(worktree, mainRoot, baseSha) {
  fs.writeFileSync(
    installMarkerPath(worktree),
    JSON.stringify(
      {
        version: 1,
        worktree: path.resolve(worktree),
        mainRoot: path.resolve(mainRoot),
        baseSha,
      },
      null,
      2,
    ) + "\n",
  );
}

function isInstallFile(file) {
  const name = path.posix.basename(file);
  return (
    name === "package.json" ||
    LOCKFILE_NAMES.has(name) ||
    PACKAGE_MANAGER_CONFIG_NAMES.has(name)
  );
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
  const scripts = {};
  if (manifest.scripts && typeof manifest.scripts === "object") {
    for (const name of LIFECYCLE_SCRIPTS) {
      if (Object.hasOwn(manifest.scripts, name)) {
        scripts[name] = manifest.scripts[name];
      }
    }
  }
  if (Object.keys(scripts).length > 0) snapshot.scripts = scripts;
  return snapshot;
}

// Compare every install input in the index, the base and new files. Repository
// package-manager config is compared too; global/user config is not read or
// changed, and a passing check never runs npm install.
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
    .filter(isInstallFile)
    .sort();
  const problems = [];

  for (const file of files) {
    const before = baseFile(root, base, file);
    const after = currentFile(root, file);
    const name = path.posix.basename(file);
    if (before === null || after === null) {
      if (before !== after) {
        problems.push(`${file}: install file was added or deleted`);
      }
      continue;
    }
    if (normalizeText(before) === normalizeText(after)) continue;

    if (PACKAGE_MANAGER_CONFIG_NAMES.has(name)) {
      problems.push(`${file}: package-manager configuration changed`);
      continue;
    }
    if (name !== "package.json") {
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
      problems.push(`${file}: install-relevant manifest fields changed`);
    }
  }
  return problems;
}

function hostLibc() {
  if (process.platform !== "linux") return undefined;
  const configured = process.config?.variables?.node_libc;
  if (typeof configured === "string") return configured;
  try {
    if (process.report?.getReport().header.glibcVersionRuntime) return "glibc";
  } catch {
    // An unknown libc must not make a constrained optional package disappear.
  }
  return undefined;
}

// npm's checkList semantics: a single "any" matches everything; otherwise
// match no negated value and at least one positive value, if present.
function checkList(value, list) {
  const values = Array.isArray(list) ? list : [list];
  if (values.length === 1 && values[0] === "any") return true;
  let negated = 0;
  let match = false;
  for (const entry of values) {
    const negate = entry.charAt(0) === "!";
    const test = negate ? entry.slice(1) : entry;
    if (negate) {
      negated++;
      if (value === test) return false;
    } else {
      match = match || value === test;
    }
  }
  return match || negated === values.length;
}

function constraintExcludes(constraints, actual) {
  return !checkList(actual, constraints);
}

function excludesHost(
  entry,
  host = {
    os: process.platform,
    cpu: process.arch,
    libc: hostLibc(),
  },
) {
  return ["os", "cpu", "libc"].some(
    (field) =>
      entry[field] != null && constraintExcludes(entry[field], host[field]),
  );
}

function pathExists(folder) {
  try {
    fs.lstatSync(folder);
    return true;
  } catch {
    return false;
  }
}

// Return installed package paths keyed like the packages map in package-lock.
function installedPackages(root) {
  const packages = new Map();
  const nodeModules = path.join(root, "node_modules");
  if (!pathExists(nodeModules)) return packages;

  function add(folder, key) {
    if (pathExists(path.join(folder, "package.json"))) {
      packages.set(key, folder);
    }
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

function checkWorkspaceLink(root, key, entry) {
  const link = path.join(root, ...key.split("/"));
  if (!pathExists(link)) return [`${key}: missing workspace link`];
  if (!entry.resolved) return [`${key}: workspace link has no target`];
  const target = path.resolve(root, entry.resolved);
  try {
    if (!fs.statSync(target).isDirectory()) {
      return [`${key}: workspace link target is not a directory`];
    }
    const actualTarget = fs.realpathSync(link);
    const expectedTarget = fs.realpathSync(target);
    if (actualTarget !== expectedTarget) {
      return [
        `${key}: workspace link points to ${actualTarget}, expected ${expectedTarget}`,
      ];
    }
  } catch (error) {
    return [`${key}: workspace link target is missing (${error.message})`];
  }
  return [];
}

function dependencyKey(packages, parent, name) {
  let base = parent;
  while (base) {
    const nested = `${base}/node_modules/${name}`;
    if (packages[nested]) return nested;
    const index = base.lastIndexOf("/node_modules/");
    base = index >= 0 ? base.slice(0, index) : "";
  }
  const root = `node_modules/${name}`;
  return packages[root] ? root : null;
}

// Work out which lock entries are reachable on this host. An optional package
// below a host-excluded package is absent for the same reason; an
// unconstrained optional package on a current-host path is still required.
function hostDependencySets(lock) {
  const packages = lock.packages;
  const required = new Set();
  const excluded = new Set();
  const seenExcluded = new Set();

  function visit(key, viaExcluded = false) {
    const entry = packages[key];
    if (!entry) return;
    const isExcluded = viaExcluded || excludesHost(entry);
    if (isExcluded) {
      excluded.add(key);
      if (seenExcluded.has(key)) return;
      seenExcluded.add(key);
    } else {
      if (required.has(key)) return;
      required.add(key);
    }
    for (const field of [
      "dependencies",
      "optionalDependencies",
      "devDependencies",
    ]) {
      for (const name of Object.keys(entry[field] || {})) {
        const dependency = dependencyKey(packages, key, name);
        if (dependency) visit(dependency, isExcluded);
      }
    }
  }

  for (const key of Object.keys(packages)) {
    if (!key || !key.includes("node_modules/")) visit(key);
  }
  return { required, excluded };
}

// Check the installed tree itself, not just package.json versus package-lock.
// Only optional packages constrained away from this host, or below such a
// package, may be absent. Links must exist and resolve to their locked targets.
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
  if (!pathExists(path.join(root, "node_modules")))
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
  const { required, excluded } = hostDependencySets(lock);
  const problems = [];

  for (const [key, entry] of expected) {
    if (entry.link) {
      problems.push(...checkWorkspaceLink(root, key, entry));
      continue;
    }
    const folder = actual.get(key);
    if (!folder) {
      const mayBeAbsent =
        entry.optional &&
        !required.has(key) &&
        (excludesHost(entry) || excluded.has(key));
      if (!mayBeAbsent) problems.push(`${key}: missing installed package`);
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

// Node resolves from the worktree upwards. Find any such node_modules before
// the validated main checkout so each one can be validated instead of winning
// silently through a stale local copy.
function shadowingNodeModules(worktree, mainRoot) {
  const found = [];
  const main = path.resolve(mainRoot);
  let current = path.resolve(worktree);
  while (current !== main) {
    const relative = path.relative(main, current);
    if (
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    ) {
      break;
    }
    const candidate = path.join(current, "node_modules");
    if (pathExists(candidate)) found.push(candidate);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return found;
}

function checkNoInstall(worktree, mainRoot, base) {
  const problems = compareDependencyFiles(worktree, base);
  for (const folder of shadowingNodeModules(worktree, mainRoot)) {
    problems.push(
      `${
        path.relative(worktree, folder) || folder
      }: node_modules shadows the validated main installation`,
    );
  }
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
          "main checkout package.json install-relevant fields differ from the worktree",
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
      const lock = JSON.parse(worktreeLock);
      problems.push(...checkInstalledTree(mainRoot, lock));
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
  clearInstallMarker(worktree);
  try {
    const mainRoot = mainCheckoutRoot(worktree);
    if (!isNestedWorktree(worktree, mainRoot)) {
      throw new Error(
        "this checker is only for a worktree under the main checkout's .claude/worktrees",
      );
    }
    const baseSha = git(worktree, [
      "rev-parse",
      "--verify",
      `${base}^{commit}`,
    ]).trim();
    const problems = checkNoInstall(worktree, mainRoot, baseSha);
    if (problems.length > 0) {
      for (const problem of problems.slice(0, 20))
        console.error(`- ${problem}`);
      if (problems.length > 20)
        console.error(`- ... and ${problems.length - 20} more`);
      console.error("Run npm install in this worktree.");
      process.exitCode = 1;
      return;
    }
    writeInstallMarker(worktree, mainRoot, baseSha);
    console.log(
      "No-install check passed. Run npm run copy:mz in this worktree.",
    );
  } catch (error) {
    clearInstallMarker(worktree);
    throw error;
  }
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
  checkList,
  checkNoInstall,
  compareDependencyFiles,
  dependencySnapshot,
  excludesHost,
  installMarkerPath,
  isNestedWorktree,
  mainCheckoutRoot,
  shadowingNodeModules,
  clearInstallMarker,
  writeInstallMarker,
};
