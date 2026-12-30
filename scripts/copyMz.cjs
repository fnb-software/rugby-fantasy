/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS provides require.resolve for direct Node execution. */
const { copyFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const { validatedInstallRoot } = require("./installLayout.cjs");

const FILES = [
  ["minizinc-worker.js", "minizinc/minizinc-worker.js"],
  ["minizinc.wasm", "minizinc/minizinc.wasm"],
  ["minizinc.data", "minizinc/minizinc.data"],
];

function resolveFromInstall(
  request,
  rootDir = validatedInstallRoot(path.resolve(__dirname, "..")),
) {
  // The layout helper chooses main only for a currently validated nested
  // no-install worktree; fallback and external worktrees use their own tree.
  return require.resolve(request, { paths: [rootDir] });
}

function copyMiniZinc(
  rootDir = path.resolve(__dirname, ".."),
  resolve = (request) =>
    resolveFromInstall(request, validatedInstallRoot(rootDir)),
) {
  const copies = FILES.map(([file, request]) => [file, resolve(request)]);
  const publicDir = path.join(rootDir, "public");
  mkdirSync(publicDir, { recursive: true });
  for (const [file, source] of copies)
    copyFileSync(source, path.join(publicDir, file));
}

if (require.main === module) copyMiniZinc();

module.exports = { copyMiniZinc, resolveFromInstall };
