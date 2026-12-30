/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS provides require.resolve for direct Node execution. */
const { execFileSync } = require("node:child_process");
const { copyFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

const FILES = [
  ["minizinc-worker.js", "minizinc/minizinc-worker.js"],
  ["minizinc.wasm", "minizinc/minizinc.wasm"],
  ["minizinc.data", "minizinc/minizinc.data"],
];

function mainCheckoutRoot() {
  const worktreeRoot = path.resolve(__dirname, "..");
  try {
    const commonDir = execFileSync(
      "git",
      [
        "-C",
        __dirname,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ],
      { encoding: "utf8" },
    ).trim();
    return path.resolve(commonDir, "..");
  } catch {
    // A source export may not have .git; its own install is the only option.
    return worktreeRoot;
  }
}

function resolveFromMain(request, rootDir = mainCheckoutRoot()) {
  // Do not let a worktree-local node_modules shadow the validated install.
  return require.resolve(request, { paths: [rootDir] });
}

function copyMiniZinc(
  rootDir = path.resolve(__dirname, ".."),
  resolve = (request) => resolveFromMain(request),
) {
  const copies = FILES.map(([file, request]) => [file, resolve(request)]);
  const publicDir = path.join(rootDir, "public");
  mkdirSync(publicDir, { recursive: true });
  for (const [file, source] of copies)
    copyFileSync(source, path.join(publicDir, file));
}

if (require.main === module) copyMiniZinc();

module.exports = { copyMiniZinc, mainCheckoutRoot, resolveFromMain };
