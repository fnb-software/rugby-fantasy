/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS provides require.resolve for direct Node execution. */
const { copyFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

const FILES = [
  ["minizinc-worker.js", "minizinc/minizinc-worker.js"],
  ["minizinc.wasm", "minizinc/minizinc.wasm"],
  ["minizinc.data", "minizinc/minizinc.data"],
];

function copyMiniZinc(
  rootDir = path.resolve(__dirname, ".."),
  resolve = (request) => require.resolve(request),
) {
  const copies = FILES.map(([file, request]) => [file, resolve(request)]);
  const publicDir = path.join(rootDir, "public");
  mkdirSync(publicDir, { recursive: true });
  for (const [file, source] of copies)
    copyFileSync(source, path.join(publicDir, file));
}

if (require.main === module) copyMiniZinc();

module.exports = { copyMiniZinc };
