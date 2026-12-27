// The clean-up of what sessions leave behind, run by the lead when its session starts (agent-cleanup.mjs). It removes only
// what loses nothing:
// - a folder under .claude/worktrees/ that git no longer registers and that holds no file;
// - a `worktree-agent-*` branch with no commit missing from the base;
// - a branch of a merged pull request of this repository that still points at the merged head, here and on origin, unless
//   it looks long-lived: GitHub protects it or has rules on it, it has been the base of a pull request, or more than one
//   was merged from it. One that was merged from once and shows none of these cannot be told from a task branch.
// It never removes a registered worktree, the base or default branch, a branch a worktree uses, or one that is the head or
// base of an open pull request. What it cannot tell, it leaves: with any list unread, it deletes nothing that depends on
// it. It reports what it removed, with each branch's commit, and what it left and why. Tested by `npm test`.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmdirSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';

const AGENT = 'worktree-agent-';
/** A list this long may have been cut short. */
export const LIMIT = 1000;
/** Branches deleted on origin by one push: a command line has a length limit. */
const BATCH = 50;

function git(dir, ...args) {
  const done = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 60_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (done.status !== 0) throw new Error(`git ${args[0]}: ${done.stderr?.trim() || done.error?.message || `exit ${done.status}`}`);
  return done.stdout.trim();
}
const tried = (read, otherwise = null) => { try { return read(); } catch { return otherwise; } };
const lines = (text) => text.split(/\r?\n/).filter(Boolean);
const firstLine = (error) => lines(error.message)[0];

/** A path as the file system has it, comparable whatever case it was typed in. */
function canonical(path) {
  const found = tried(() => realpathSync.native(path), resolve(path));
  return process.platform === 'win32' || process.platform === 'darwin' ? found.toLowerCase() : found;
}
const within = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** `{ path, branch, locked }` of every worktree git registers, the main one first. */
function worktrees(root) {
  return git(root, 'worktree', 'list', '--porcelain').split(/\r?\n\r?\n/).map((block) => ({
    path: /^worktree (.+)$/m.exec(block)?.[1],
    branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null,
    locked: /^locked\b/m.test(block),
  })).filter((w) => w.path);
}

/** Why each branch in use by a worktree is: checked out, being rebased or bisected, or the branch of an agent whose worktree is there. */
function inUse(trees) {
  const used = new Map();
  for (const { path, branch, locked } of trees) {
    const by = `the ${locked ? 'locked ' : ''}worktree ${path}`;
    if (branch) used.set(branch, `checked out in ${by}`);
    const id = /^agent-(.+)$/.exec(basename(path))?.[1];
    if (id && !used.has(`${AGENT}${id}`)) used.set(`${AGENT}${id}`, `the branch of ${by}`);
    const dir = tried(() => resolve(path, git(path, 'rev-parse', '--git-dir')));
    if (!dir) continue;
    for (const file of ['rebase-merge/head-name', 'rebase-apply/head-name', 'BISECT_START']) {
      const name = tried(() => readFileSync(join(dir, file), 'utf8').trim().replace(/^refs\/heads\//, ''));
      if (name) used.set(name, `being rebased or bisected in ${by}`);
    }
  }
  return used;
}

// ---- Folders -----------------------------------------------------------------------------------------------------

/** Whether a folder holds folders only, at any depth. A link is not a folder. */
const hollow = (dir) => readdirSync(dir, { withFileTypes: true }).every((e) => e.isDirectory() && hollow(join(dir, e.name)));
/** Removes such a folder, the deepest first. rmdir removes no file, so one that appeared meanwhile stays. */
function removeHollow(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) removeHollow(join(dir, e.name));
  rmdirSync(dir);
}

function folders({ root, cwd, dryRun, trees, report }) {
  const registered = new Map(trees.map((w) => [canonical(w.path), w]));
  const seen = new Set();
  for (const tree of [root, ...trees.map((w) => w.path)]) {
    const dir = join(tree, '.claude', 'worktrees');
    if (seen.has(canonical(dir)) || !existsSync(dir)) continue;
    seen.add(canonical(dir));
    // Through a link, what is listed could be anywhere.
    if (canonical(dir) !== join(canonical(tree), '.claude', 'worktrees')) { report.left(`folder ${dir}`, 'it is, or is under, a link'); continue; }
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const what = `folder ${path}`;
      try {
        if (lstatSync(path).isSymbolicLink()) { report.left(what, 'a link'); continue; }
        if (!entry.isDirectory()) continue;
        const found = canonical(path);
        const tree = registered.get(found);
        if (tree) report.left(what, `a ${tree.locked ? 'locked' : 'registered'} worktree`);
        else if ([...registered.keys()].some((p) => within(p, found))) report.left(what, 'it holds a registered worktree');
        else if (within(canonical(cwd), found)) report.left(what, 'this command runs in it');
        else if (!hollow(path)) report.left(what, 'git does not register it, and it is not empty');
        else {
          if (!dryRun) removeHollow(path);
          report.removed(what, 'empty, and git does not register it');
        }
      } catch (error) {
        report.left(what, `it could not be removed (${error.code ?? error.message}): tried again at a later session start`);
      }
    }
  }
}

// ---- Branches ----------------------------------------------------------------------------------------------------

const isText = (v) => typeof v === 'string' && v !== '';
/** What `gh` says as JSON, or a throw: an answer that is not as expected counts as unread. */
function ask(gh, args, sound) {
  const answer = JSON.parse(gh(args));
  if (!sound(answer)) throw new Error(`gh ${args[0]} ${args[1]} answered something else`);
  return answer;
}

/** The repository's default branch, whether it is a fork, and its open and merged pull requests. */
function fromGitHub(repo, gh) {
  const view = ask(gh, ['repo', 'view', repo, '--json', 'defaultBranchRef,isFork'], (v) => isText(v?.defaultBranchRef?.name) && typeof v.isFork === 'boolean');
  const list = (state, fields, sound) => ask(gh, ['pr', 'list', '-R', repo, '--state', state, '--limit', String(LIMIT), '--json', fields], (v) => Array.isArray(v) && v.every(sound));
  const open = list('open', 'headRefName,baseRefName', (p) => isText(p?.headRefName) && isText(p.baseRefName));
  if (open.length >= LIMIT) throw new Error('too many open pull requests to list them all');
  const merged = list('merged', 'number,headRefName,headRefOid,isCrossRepository', (p) => Number.isInteger(p?.number) && isText(p.headRefName) && isText(p.headRefOid) && typeof p.isCrossRepository === 'boolean');
  const guarded = new Set(lines(gh(['api', `repos/${repo}/branches?protected=true&per_page=100`, '--paginate', '--jq', '.[].name'])));
  return { guarded, defaultBranch: view.defaultBranchRef.name, fork: view.isFork, open: new Set(open.flatMap((p) => [p.headRefName, p.baseRefName])), merged: merged.filter((p) => !p.isCrossRepository) };
}

/** Why this branch at this commit is a merged pull request's, or why it cannot be told to be one. */
function mergedAs(merged, name, sha) {
  const named = merged.filter((p) => p.headRefName === name);
  const at = named.find((p) => p.headRefOid === sha);
  if (at) return { gone: `merged pull request #${at.number}` };
  return { kept: named.length ? `it is not at the head merged by pull request #${named[0].number}` : 'no merged pull request of this repository has it as its head' };
}

/** Whether rules of GitHub's rulesets apply to a branch of this name. */
function ruled(repo, gh, name) {
  try {
    return ask(gh, ['api', `repos/${repo}/rules/branches/${encodeURIComponent(name)}`], Array.isArray).length > 0;
  } catch (error) {
    // A private repository on a plan without rulesets answers this: there are none.
    if (/Upgrade to GitHub Pro/i.test(error.message)) return false;
    throw error;
  }
}

/** Why a merged branch is left all the same, as one that may be long-lived, or null. What cannot be asked leaves it. */
function lasting(repo, gh, hub, name) {
  if (hub.guarded.has(name)) return 'GitHub protects it';
  if (hub.merged.filter((p) => p.headRefName === name).length > 1) return 'more than one pull request was merged from it, so it may be long-lived';
  try {
    if (ask(gh, ['pr', 'list', '-R', repo, '--state', 'all', '--base', name, '--limit', '1', '--json', 'number'], Array.isArray).length) return 'it has been the base of a pull request';
    return ruled(repo, gh, name) ? 'GitHub has rules on it' : null;
  } catch (error) {
    return `it could not be told whether it is long-lived (${firstLine(error)})`;
  }
}

/** The line of a failed push that says why. */
function reason(output) {
  const all = lines(output);
  for (const pattern of [/^\s*! \[/, /^remote: error/, /^(error|fatal):/]) {
    const found = all.find((line) => pattern.test(line));
    if (found) return found.trim();
  }
  return all[0]?.trim() ?? 'the push failed';
}

/** Deletes branches on origin with one push, each only if origin still has it at its commit (a lease on the sha). Returns
 * why each one stayed, by name; none for one that went. */
function deleteOnOrigin(push, deletions) {
  const done = push(['--porcelain', '--no-follow-tags', ...deletions.map((d) => `--force-with-lease=refs/heads/${d.name}:${d.sha}`),
    'origin', ...deletions.map((d) => `:refs/heads/${d.name}`)]);
  // `<flag>\t<from>:<to>\t<summary>`, one line for each ref.
  const results = new Map(lines(done.stdout).map((line) => line.split('\t')).filter((f) => f.length === 3).map(([flag, refs, summary]) => [refs.slice(refs.indexOf(':') + 1), { flag, summary }]));
  return new Map(deletions.flatMap(({ name }) => {
    const result = results.get(`refs/heads/${name}`);
    if (result?.flag === '-') return [];
    return [[name, result?.flag === '!' ? result.summary : reason(done.stderr)]];
  }));
}

/** Whether every commit of `sha` is on the base, as this clone has it or as origin last did. */
const onBase = (root, base, sha) => [`refs/heads/${base}`, `refs/remotes/origin/${base}`]
  .some((ref) => tried(() => git(root, 'rev-list', '--count', `${ref}..${sha}`)) === '0');

function branches({ root, cwd, dryRun, trees, repo, noRepo, noPush, gh, push, report }) {
  if (!repo) return report.left('every branch', noRepo);
  let hub;
  try { hub = fromGitHub(repo, gh); } catch (error) { return report.left('every branch', `GitHub could not be read (${firstLine(error)})`); }
  const base = tried(() => git(cwd, 'branch', '--show-current')) || null;
  const head = tried(() => git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'))?.replace(/^origin\//, '');
  const never = new Set([base, trees[0]?.branch, head, hub.defaultBranch, 'main', 'master'].filter(Boolean));
  const used = inUse(trees);
  const why = (name) => used.get(name) ?? (hub.open.has(name) ? 'an open pull request has it as its head or base' : null);
  const asked = new Map();
  const merged = (name, sha) => {
    const found = mergedAs(hub.merged, name, sha);
    if (!found.gone) return found;
    if (!asked.has(name)) asked.set(name, lasting(repo, gh, hub, name));
    return asked.get(name) ? { kept: asked.get(name) } : found;
  };

  for (const line of lines(git(root, 'for-each-ref', '--format=%(refname)%09%(objectname)%09%(symref)', 'refs/heads'))) {
    const [ref, sha, symref] = line.split('\t');
    const name = ref.slice('refs/heads/'.length);
    if (never.has(name)) continue;
    const what = `branch ${name} (${sha.slice(0, 12)})`;
    const busy = symref ? 'a symbolic ref' : why(name);
    if (busy) { report.left(what, busy); continue; }
    const agent = name.startsWith(AGENT);
    const found = agent && base && onBase(root, base, sha) ? { gone: `no commit missing from ${base}` } : merged(name, sha);
    if (!found.gone) {
      // An agent's branch is mostly here for its own commits: that says more than it having no pull request.
      const own = agent && !hub.merged.some((p) => p.headRefName === name);
      report.left(what, own ? (base ? `it has commits missing from ${base}` : 'no base branch to compare with (detached HEAD)') : found.kept);
      continue;
    }
    try {
      if (!dryRun) {
        if (git(root, 'rev-parse', '--verify', ref) !== sha) throw new Error('it has moved since it was checked');
        // git itself refuses a branch a worktree uses.
        git(root, 'branch', '-D', name);
      }
      report.removed(what, found.gone);
    } catch (error) {
      report.left(what, firstLine(error));
    }
  }

  let remote;
  try { remote = lines(git(root, 'ls-remote', '--heads', 'origin')); } catch (error) { return report.left('every branch on origin', `origin could not be listed (${firstLine(error)})`); }
  const blocked = noPush ?? (hub.fork ? 'origin is a fork: a branch there may be the head of a pull request in the parent repository' : null);
  if (blocked) return report.left('every branch on origin', blocked);
  const deletions = [];
  for (const line of remote) {
    const [sha, ref] = line.split('\t');
    const name = ref.slice('refs/heads/'.length);
    if (never.has(name)) continue;
    const what = `branch ${name} on origin (${sha.slice(0, 12)})`;
    const found = why(name) ? { kept: why(name) } : merged(name, sha);
    if (!found.gone) report.left(what, found.kept);
    else deletions.push({ name, sha, what, gone: found.gone });
  }
  for (let n = 0; n < deletions.length; n += BATCH) {
    const batch = deletions.slice(n, n + BATCH);
    let kept;
    try { kept = dryRun ? new Map() : deleteOnOrigin(push, batch); } catch (error) { kept = new Map(batch.map((d) => [d.name, firstLine(error)])); }
    for (const { name, what, gone } of batch) {
      if (kept.has(name)) report.left(what, `origin refused: ${kept.get(name)}`);
      else report.removed(what, gone);
    }
  }
}

/**
 * `root`: the project's folder. `cwd`: where the command runs, whose branch is the base. `repo`: `<owner>/<name>` of origin
 * on GitHub, or null with `noRepo`, why. `noPush`: why nothing on origin may be deleted, or null. `gh(args)` returns what
 * gh prints and throws when it fails; `push(args)` runs `git push` with them and returns its `{ stdout, stderr }`, whatever
 * its status. `say(line)` gets the report.
 */
export function cleanup({ root, cwd, dryRun, repo, noRepo = '', noPush = null, gh, push, say }) {
  const count = { removed: 0, left: 0 };
  const report = {
    removed: (what, why) => { count.removed++; say(`${dryRun ? 'would remove' : 'removed'}: ${what}: ${why}`); },
    left: (what, why) => { count.left++; say(`left: ${what}: ${why}`); },
  };
  if (dryRun) say('agent-cleanup (dry run): nothing is removed.');
  let trees;
  try { trees = worktrees(root); } catch (error) { return say(`agent-cleanup: nothing removed, the worktrees could not be listed (${firstLine(error)}).`); }
  const options = { root, cwd, dryRun, trees, repo, noRepo, noPush, gh, push, report };
  for (const [kind, step] of [['folders', folders], ['branches', branches]]) {
    try { step(options); } catch (error) { report.left(`the other ${kind}`, firstLine(error)); }
  }
  say(`agent-cleanup: ${count.removed} ${dryRun ? 'to remove' : 'removed'}, ${count.left} left.`);
}
