// What the entry files of the lead's scripts share (agent-cleanup.mjs, agent-screenshots.mjs): the folder and the origin
// they may act on, and a write through the GitHub App wrapper.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { github, originUrls } from './github.mjs';

// <project>/, this file being <project>/.claude/agent-kit/core/lead-script.mjs.
export const PROJECT = fileURLToPath(new URL('../../../', import.meta.url));

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' };

/** What a command prints, or a throw with what it said. */
export function run(program, args) {
  const done = spawnSync(program, args, { encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: ENV });
  if (done.status !== 0) throw new Error(done.stderr?.trim() || done.error?.message || `${program} exit ${done.status}`);
  return done;
}

/** The repository a folder belongs to: its common git folder, the same for every worktree. */
const repository = (dir) => realpathSync.native(resolve(dir, run('git', ['-C', dir, 'rev-parse', '--git-common-dir']).stdout.trim())).toLowerCase();

export function onlyFromProject() {
  if (repository('.') !== repository(PROJECT)) throw new Error(`it runs in a folder of ${PROJECT} only`);
}

/** `<owner>/<name>` of origin, and why nothing may be written there: every push address has to name the same repository. */
export function origin() {
  const slug = (url) => { const found = github(url); return found && `${found.owner}/${found.repo}`; };
  const repo = slug(originUrls(PROJECT)[0] ?? '');
  if (!repo) return { repo: null, noRepo: 'origin is not a GitHub repository, so its pull requests cannot be read' };
  const pushes = originUrls(PROJECT, ['--push', '--all']).map((url) => slug(url)?.toLowerCase());
  return { repo, noPush: pushes.length && pushes.every((p) => p === repo.toLowerCase()) ? null : 'origin does not push to the repository it fetches from' };
}

/** `git <words>` in the project through agent-gh.mjs. What the wrapper says of itself, such as that it used the user's
 * account, goes to `note`, a line each. */
export function asApp(words, note) {
  const done = spawnSync(process.execPath, [resolve(PROJECT, '.claude', 'agent-gh.mjs'), 'git', '-C', PROJECT, ...words],
    { encoding: 'utf8', timeout: 480_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const stderr = done.stderr || done.error?.message || '';
  for (const line of stderr.split(/\r?\n/).filter((l) => l.startsWith('agent-gh:'))) note(line);
  return { status: done.status, stdout: done.stdout ?? '', stderr: stderr.split(/\r?\n/).filter((l) => !l.startsWith('agent-gh:')).join('\n') };
}
