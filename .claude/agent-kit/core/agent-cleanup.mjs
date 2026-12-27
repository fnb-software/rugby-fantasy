// The lead's clean-up (cleanup.mjs), run through the project's own copy of the entry file:
//   node .claude/agent-cleanup.mjs [--dry-run]
// It acts on the repository this kit is installed in and its origin only, and only when run from one of its folders. It
// reads GitHub with plain `gh` and deletes on origin through agent-gh.mjs, so that it shows as the agents' GitHub App. A
// failure says so and exits 0: it never holds up a session. The git guard refuses it to subagents, but with --dry-run.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup } from './cleanup.mjs';
import { github, originUrls } from './github.mjs';

// <project>/, this file being <project>/.claude/agent-kit/core/agent-cleanup.mjs.
const PROJECT = fileURLToPath(new URL('../../../', import.meta.url));

/** What a command prints, or a throw with what it said. */
function run(program, args) {
  const done = spawnSync(program, args, { encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } });
  if (done.status !== 0) throw new Error(done.stderr?.trim() || done.error?.message || `${program} exit ${done.status}`);
  return done;
}
/** The repository a folder belongs to: its common git folder, the same for every worktree. */
const repository = (dir) => realpathSync.native(resolve(dir, run('git', ['-C', dir, 'rev-parse', '--git-common-dir']).stdout.trim())).toLowerCase();

/** `<owner>/<name>` of origin, and why nothing may be deleted there: every push address has to name the same repository. */
function origin(root) {
  const slug = (url) => { const found = github(url); return found && `${found.owner}/${found.repo}`; };
  const repo = slug(originUrls(root)[0] ?? '');
  if (!repo) return { repo: null, noRepo: 'origin is not a GitHub repository, so its pull requests cannot be read' };
  const pushes = originUrls(root, ['--push', '--all']).map((url) => slug(url)?.toLowerCase());
  return { repo, noPush: pushes.length && pushes.every((p) => p === repo.toLowerCase()) ? null : 'origin does not push to the repository it fetches from' };
}

const args = process.argv.slice(2);
if (args.some((a) => a !== '--dry-run')) {
  console.error('usage: agent-cleanup.mjs [--dry-run]. Nothing was removed.');
  process.exit(1);
}
try {
  if (repository('.') !== repository(PROJECT)) throw new Error(`it runs in a folder of ${PROJECT} only`);
  cleanup({
    root: PROJECT,
    cwd: process.cwd(),
    dryRun: args.length > 0,
    ...origin(PROJECT),
    gh: (words) => run('gh', words).stdout,
    push: (words) => {
      // A project's pre-push hook runs here, once for all the branches of a push. A refused ref is told apart by the output.
      const done = spawnSync(process.execPath, [resolve(PROJECT, '.claude', 'agent-gh.mjs'), 'git', '-C', PROJECT, 'push', ...words],
        { encoding: 'utf8', timeout: 480_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
      const stderr = done.stderr || done.error?.message || '';
      // What the wrapper says of itself, such as that it used the user's account.
      for (const line of stderr.split(/\r?\n/).filter((l) => l.startsWith('agent-gh:'))) console.log(line);
      return { stdout: done.stdout ?? '', stderr: stderr.split(/\r?\n/).filter((l) => !l.startsWith('agent-gh:')).join('\n') };
    },
    say: (line) => console.log(line),
  });
} catch (error) {
  console.log(`agent-cleanup: stopped (${error.message.split(/\r?\n/)[0]}): nothing more is removed.`);
}
