// The clean-up of what sessions leave behind, run by the lead when its session starts (agent-cleanup.mjs). It removes what
// loses nothing:
// - a folder under .claude/worktrees/ that git no longer registers and that holds only folders and, on Windows, dangling
//   links whose missing target would be inside that same folder; a link is removed itself, never followed;
// - a `worktree-agent-*` branch with no commit missing from the base;
// - a branch of a merged pull request of this repository that still points at the merged head, here and on origin, unless
//   it looks long-lived: GitHub protects it or has rules on it, it has been the base of a pull request, or more than one
//   was merged from it. One that was merged from once and shows none of these cannot be told from a task branch.
// It never removes a registered worktree, the base or default branch, a branch a worktree uses, or one that is the head or
// base of an open pull request.
// It also removes one thing whose content is then lost: `refs/screenshots/pr-<number>` on origin, three UTC calendar months
// after that pull request of this repository was merged or closed. Images embedded from it in the pull request's comments
// then no longer display. Nothing else under refs/screenshots/ is removed.
// What it cannot tell, it leaves: with any list or pull request unread, it deletes nothing that depends on it. It reports
// what it removed, with each branch's commit, and what it left and why. Tested by `npm test`.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const AGENT = 'worktree-agent-';
/** A list this long may have been cut short. */
export const LIMIT = 1000;
const SHOTS = 'refs/screenshots/';
/** Months a screenshot ref is kept after its pull request is merged or closed. */
const KEPT_MONTHS = 3;
/** Refs deleted on origin by one push: a command line has a length limit. */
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
export function canonical(path) {
  const found = tried(() => realpathSync.native(path), resolve(path));
  return process.platform === 'win32' || process.platform === 'darwin' ? found.toLowerCase() : found;
}
const within = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** `{ path, branch, locked }` of every worktree git registers, the main one first. */
export function worktrees(root) {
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

/** Why a link keeps its leftover folder `root`, or null: on Windows, when its target is missing and would be in `root`. */
function linkKeeps(link, root) {
  if (process.platform !== 'win32') return 'is only removed on Windows';
  const unknown = (error) => `has a target that cannot be determined (${error.code ?? error.message})`;
  let target;
  try {
    target = resolve(dirname(link), readlinkSync(link));
    // Written with the folder's path as it is here, or as the file system has it.
    const inside = (base) => { const path = relative(base, target); return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path); };
    if (!inside(root) && !inside(realpathSync.native(root))) return `has its target outside the leftover folder (${target})`;
  } catch (error) { return unknown(error); }
  // A target reached through another link may really be elsewhere: that link then keeps the folder itself.
  try { lstatSync(target); } catch (error) { return error.code === 'ENOENT' ? null : unknown(error); }
  return `has a target that exists (${target})`;
}

/** Null when a folder holds only folders and, at any depth, links that may go, which are added to `links`. Else what to
 * add to "it is not empty": the first link that keeps it and why, or nothing for a file. */
function keeps(dir, root, links) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    let why = '';
    if (e.isDirectory()) why = keeps(path, root, links);
    else if (e.isSymbolicLink()) {
      const problem = linkKeeps(path, root);
      why = problem && `: link ${path} ${problem}`;
      if (!problem) links.push(path);
    }
    if (why !== null) return why;
  }
  return null;
}
/** Removes such a folder, the deepest first. rmdir removes no file, so one that appeared meanwhile stays. A link goes by
 * rmdir too, never unlink: it removes a junction itself, and cannot delete a file swapped in since the check. */
function removeHollow(dir, root) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isDirectory()) removeHollow(path, root);
    else if (e.isSymbolicLink() && !linkKeeps(path, root)) rmdirSync(path);
  }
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
        else {
          const links = [];
          const why = keeps(path, path, links);
          if (why !== null) { report.left(what, `git does not register it, and it is not empty${why}`); continue; }
          if (!dryRun) removeHollow(path, path);
          report.removed(what, `${links.length ? 'only folders and dangling links into itself' : 'empty'}, and git does not register it`);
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
export function reason(output) {
  const all = lines(output);
  for (const pattern of [/^\s*! \[/, /^remote: error/, /^(error|fatal):/]) {
    const found = all.find((line) => pattern.test(line));
    if (found) return found.trim();
  }
  return all[0]?.trim() ?? 'the push failed';
}

/** Deletes refs on origin with one push, each only if origin still has it at its commit (a lease on the sha). Returns
 * why each one stayed, by ref; none for one that went. */
function deleteOnOrigin(push, deletions) {
  const done = push(['--porcelain', '--no-follow-tags', ...deletions.map((d) => `--force-with-lease=${d.ref}:${d.sha}`),
    'origin', ...deletions.map((d) => `:${d.ref}`)]);
  // `<flag>\t<from>:<to>\t<summary>`, one line for each ref.
  const results = new Map(lines(done.stdout).map((line) => line.split('\t')).filter((f) => f.length === 3).map(([flag, refs, summary]) => [refs.slice(refs.indexOf(':') + 1), { flag, summary }]));
  return new Map(deletions.flatMap(({ ref }) => {
    const result = results.get(ref);
    if (result?.flag === '-') return [];
    return [[ref, result?.flag === '!' ? result.summary : reason(done.stderr)]];
  }));
}

/** Deletes `{ ref, sha, what, gone }` of each on origin, a batch to a push, and reports each one. */
function removeOnOrigin({ dryRun, push, report }, deletions) {
  for (let n = 0; n < deletions.length; n += BATCH) {
    const batch = deletions.slice(n, n + BATCH);
    let kept;
    try { kept = dryRun ? new Map() : deleteOnOrigin(push, batch); } catch (error) { kept = new Map(batch.map((d) => [d.ref, firstLine(error)])); }
    for (const { ref, what, gone } of batch) {
      if (kept.has(ref)) report.left(what, `origin refused: ${kept.get(ref)}`);
      else report.removed(what, gone);
    }
  }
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
    else deletions.push({ ref, sha, what, gone: found.gone });
  }
  removeOnOrigin({ dryRun, push, report }, deletions);
}

// ---- Screenshot refs ---------------------------------------------------------------------------------------------

/** Until when a screenshot ref is kept: the same day and time `KEPT_MONTHS` later in UTC, or that month's last day when it
 * has no such day. */
export function keptUntil(closed) {
  const at = new Date(closed);
  const day = at.getUTCDate();
  at.setUTCMonth(at.getUTCMonth() + KEPT_MONTHS + 1, 0);
  at.setUTCDate(Math.min(day, at.getUTCDate()));
  return at;
}

/** Why the screenshot ref of this pull request goes, or why it stays. A throw or an answer out of shape leaves it. */
function expired(repo, gh, now, number) {
  const pr = ask(gh, ['pr', 'view', String(number), '-R', repo, '--json', 'number,state,closedAt'], (v) => v?.number === number
    && (v.state === 'OPEN' || ((v.state === 'MERGED' || v.state === 'CLOSED') && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v.closedAt))));
  if (pr.state === 'OPEN') return { kept: `pull request #${number} is open` };
  const closed = `pull request #${number} was ${pr.state.toLowerCase()} on ${pr.closedAt.slice(0, 10)}`;
  const until = keptUntil(pr.closedAt);
  // Written so that a time that cannot be compared keeps the ref.
  if (!(now >= until)) return { kept: `${closed}: kept until ${until.toISOString()}` };
  return { gone: `${closed}: images embedded from it in that pull request's comments no longer display` };
}

function screenshots({ root, dryRun, repo, noRepo, noPush, now, gh, push, report }) {
  const every = 'every screenshot ref on origin';
  if (!repo) return report.left(every, noRepo);
  let listed;
  try { listed = lines(git(root, 'ls-remote', '--refs', 'origin', `${SHOTS}*`)); } catch (error) { return report.left(every, `origin could not be listed (${firstLine(error)})`); }
  // The pattern matches the end of a name too.
  const refs = listed.map((line) => line.split('\t')).filter(([, ref]) => ref.startsWith(SHOTS));
  if (!refs.length) return;
  if (noPush) return report.left(every, noPush);
  if (ask(gh, ['repo', 'view', repo, '--json', 'isFork'], (v) => typeof v?.isFork === 'boolean').isFork) return report.left(every, 'origin is a fork');
  const deletions = [];
  for (const [sha, ref] of refs) {
    const what = `screenshot ref ${ref} on origin (${sha.slice(0, 12)})`;
    const number = Number(/^pr-([1-9]\d*)$/.exec(ref.slice(SHOTS.length))?.[1]);
    if (!number) { report.left(what, `its name is not ${SHOTS}pr-<number>`); continue; }
    let found;
    try { found = expired(repo, gh, now, number); } catch (error) { found = { kept: `pull request #${number} could not be read (${firstLine(error)})` }; }
    if (!found.gone) report.left(what, found.kept);
    else deletions.push({ ref, sha, what, gone: found.gone });
  }
  removeOnOrigin({ dryRun, push, report }, deletions);
}

/**
 * `root`: the project's folder. `cwd`: where the command runs, whose branch is the base. `repo`: `<owner>/<name>` of origin
 * on GitHub, or null with `noRepo`, why. `noPush`: why nothing on origin may be deleted, or null. `gh(args)` returns what
 * gh prints and throws when it fails; `push(args)` runs `git push` with them and returns its `{ stdout, stderr }`, whatever
 * its status. `say(line)` gets the report. `now`: the time the age of a screenshot ref is told by.
 */
export function cleanup({ root, cwd, dryRun, repo, noRepo = '', noPush = null, now = new Date(), gh, push, say }) {
  const count = { removed: 0, left: 0 };
  const report = {
    removed: (what, why) => { count.removed++; say(`${dryRun ? 'would remove' : 'removed'}: ${what}: ${why}`); },
    left: (what, why) => { count.left++; say(`left: ${what}: ${why}`); },
  };
  if (dryRun) say('agent-cleanup (dry run): nothing is removed.');
  let trees;
  try { trees = worktrees(root); } catch (error) { return say(`agent-cleanup: nothing removed, the worktrees could not be listed (${firstLine(error)}).`); }
  const options = { root, cwd, dryRun, trees, repo, noRepo, noPush, now, gh, push, report };
  for (const [kind, step] of [['folders', folders], ['branches', branches], ['screenshot refs', screenshots]]) {
    try { step(options); } catch (error) { report.left(`the other ${kind}`, firstLine(error)); }
  }
  say(`agent-cleanup: ${count.removed} ${dryRun ? 'to remove' : 'removed'}, ${count.left} left.`);
}
