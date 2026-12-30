/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS is shared by Node scripts and next.config.js. */
const fs = require("node:fs");
const path = require("node:path");
const {
  checkNoInstall,
  installMarkerPath,
  isNestedWorktree,
  mainCheckoutRoot,
} = require("./checkWorktreeInstall.cjs");

// The main installation is used only after the gate has validated this exact
// nested layout. Every other case keeps the worktree's own installation,
// including fallback installs, external linked worktrees and CI base checkouts.
function validatedInstallRoot(rootDir) {
  const worktree = path.resolve(rootDir);
  try {
    const mainRoot = mainCheckoutRoot(worktree);
    if (!isNestedWorktree(worktree, mainRoot)) return worktree;

    const marker = JSON.parse(
      fs.readFileSync(installMarkerPath(worktree), "utf8"),
    );
    if (
      marker.version !== 1 ||
      marker.worktree !== worktree ||
      marker.mainRoot !== mainRoot ||
      typeof marker.baseSha !== "string" ||
      marker.baseSha.length === 0
    ) {
      return worktree;
    }

    // Revalidate rather than trusting a stale marker. checkNoInstall also
    // rejects any worktree/ancestor node_modules that could shadow main.
    const problems = checkNoInstall(worktree, mainRoot, marker.baseSha);
    return problems.length === 0 ? mainRoot : worktree;
  } catch {
    return worktree;
  }
}

module.exports = { validatedInstallRoot };
