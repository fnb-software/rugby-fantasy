// Runs one check of the full check in two checkouts, the pull request's head and
// its merge base, and fails on what the head adds. Called by ci.sh.
//   tsx run.ts <lint|tsc|test|extension-tsc> <headDir> <baseDir>
// Both checkouts need their dependencies installed, and nothing built.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  Finding,
  findNew,
  parseLint,
  parseRenames,
  parseTests,
  parseTsc,
} from './compare';

const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;

const CHECKS: Record<string, (root: string) => Finding[]> = {
  lint: runLint,
  tsc: (root) => runTsc(root, root),
  'extension-tsc': (root) => runTsc(root, path.join(root, 'extension')),
  test: runTests,
};

main();

function main() {
  const [name, headDir, baseDir] = process.argv.slice(2);
  const check = CHECKS[name];
  if (!check || !headDir || !baseDir) {
    throw new Error(
      `Usage: run.ts <${Object.keys(CHECKS).join('|')}> <headDir> <baseDir>`
    );
  }
  const head = path.resolve(headDir);
  const base = path.resolve(baseDir);
  const renames = getRenames(head, base);

  console.log(`Checking the base (${base})`);
  const baseFindings = check(base);
  console.log(`Checking the head (${head})`);
  const headFindings = check(head);

  const added = findNew(baseFindings, headFindings, renames);
  console.log(
    `${name}: ${baseFindings.length} on the base, ${headFindings.length} on the head`
  );
  if (added.length === 0) {
    console.log('Nothing new.');
    return;
  }
  for (const { key, baseCount, occurrences } of added) {
    console.log(`\nNEW: ${key} (${baseCount} -> ${occurrences.length})`);
    for (const { detail } of occurrences) console.log(`  ${detail}`);
  }
  process.exitCode = 1;
}

function runLint(root: string) {
  const report = tempFile('lint.json');
  const { status } = run(root, [
    'node_modules/eslint/bin/eslint.js',
    '.',
    '--format',
    'json',
    '--output-file',
    report,
  ]);
  return parseLint(readFileSync(report, 'utf8'), status, root);
}

function runTsc(root: string, cwd: string) {
  const { status, stdout } = run(cwd, [
    'node_modules/typescript/bin/tsc',
    '--noEmit',
    '--pretty',
    'false',
  ]);
  return parseTsc(stdout, status, root, cwd);
}

function runTests(root: string) {
  const report = tempFile('tests.jsonl');
  // the head's reporter, for both
  const reporter = pathToFileURL(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'testReporter.mjs')
  ).href;
  const { status } = run(root, [
    'node_modules/tsx/dist/cli.mjs',
    '--test',
    `--test-reporter=${reporter}`,
    `--test-reporter-destination=${report}`,
    'app/**/*.test.ts',
    '2027/**/*.test.ts',
    'scripts/*.test.ts',
  ]);
  return parseTests(readFileSync(report, 'utf8'), status, root);
}

// Runs a Node program; a timeout or a signal gives a null status
function run(cwd: string, args: string[]) {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: COMMAND_TIMEOUT_MS,
  });
  if (stderr) process.stderr.write(stderr);
  if (error) throw error;
  return { status, stdout };
}

function getRenames(head: string, base: string) {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  const baseSha = git(base, 'rev-parse', 'HEAD').trim();
  return parseRenames(
    git(head, 'diff', '--name-status', '-z', '-M', baseSha, 'HEAD')
  );
}

function tempFile(name: string) {
  return path.join(mkdtempSync(path.join(tmpdir(), 'full-check-')), name);
}
