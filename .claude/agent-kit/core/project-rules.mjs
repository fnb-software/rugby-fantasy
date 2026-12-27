// The own-project guard, for every session, the main one included: agents change nothing outside their own project. That is
// the repository the session was started in, with its worktrees, plus temporary folders (and what the tool adapter adds,
// such as the tool's own data about this project). It refuses a file edit, a file command of the shell, a git write and a
// gh write that would land elsewhere; reading stays open. The one write in another repository, a new issue, goes through
// `agent-gh.mjs file-issue`. A tool adapter calls `configure` once, then `refusal` or `fileRefusal`. Tested by `npm test`.
// An adapter may ask for more, inside the project too: folders no write may touch (`sealed`), no write in the main working
// tree for a caller that works in a worktree (`worktreeOnly`), and scripts only the tool itself runs (`hookOnly`). The
// same limits hold for these: what gets past below gets past them.
// It reads the command text to catch mistakes, and refuses only what is clearly outside: a path or a repository it cannot
// read passes. It is not a sandbox. Among what gets past: a script, an alias, a variable or a substitution holding a path
// or a repository (only `~` and the home variables are read), a path given by a pipe or a file (`xargs rm`,
// `... | Remove-Item`), a command it cannot read, file commands it does not know (`rsync`, `curl -o`, `wget`, `tar`,
// `unzip`, `patch`, `perl -i`, .NET calls, output options of other programs), package managers and build tools pointed
// elsewhere, `robocopy` (`/MIR` deletes), `xcopy`, `Expand-Archive`, `Compress-Archive`, `Invoke-WebRequest -OutFile`,
// `mklink`, `git fetch` in another repository (`--prune` included), `gh api graphql` and `gh api` paths outside `repos/`,
// `gh repo create` and `fork`, `gh auth`, `config`, `gist`, `alias` and `extension`, a `git worktree add` inside another
// project, `curl` on the GitHub API, MCP tools that write files or to GitHub, and an edit of this file.
// It can also refuse what changes nothing: a `>` in a bash arithmetic test run from a folder outside, a file command that
// would only print its help there, or, in another repository, a git command that only reads but is not known here as such
// (`git branch -avv`, with its flags combined).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { apiWrites, GH_LOCAL, GH_READS, positionals, reads } from './git-rules.mjs';
import { KEYWORDS, name, parse, WRAPPERS } from './shell.mjs';

const WINDOWS = process.platform === 'win32';
const WRAPPER = 'agent-gh.mjs';

let PROJECT; // the folder the session was started in
let EXTRA; // (trees) => more folders that belong to this project
let FILE_ISSUE; // how an agent files an issue in another repository
let TOOL;
let SEALED; // folders no agent writes to, whatever else holds them
let WORKTREE_ONLY; // whether the caller writes in no main working tree
let HOOK_ONLY; // the paths of scripts no command may run, or null
let cache;

/**
 * `project`: the folder the session was started in. `extra(trees)`: folders the agent tool keeps for this project, given
 * its trees. `fileIssue`: the command that files an issue elsewhere. `tool`: the agent tool's name. `temp`: the temporary
 * folders, for the checks only. `sealed`: folders no write may touch, such as where the adapter records who is calling.
 * `worktreeOnly`: also refuse the main working tree and the folder the session was started in, their linked worktrees
 * apart. It holds for what this guard reads, not for a script or a build tool run there. `hookOnly`: a pattern of the
 * scripts no shell command may run: seen run by their name, or by node and the like with their name among its words.
 */
export function configure({ project, extra = () => [], fileIssue, tool, temp, sealed = [], worktreeOnly = false, hookOnly = null }) {
  [PROJECT, EXTRA, FILE_ISSUE, TOOL] = [project, extra, fileIssue, tool];
  [SEALED, WORKTREE_ONLY, HOOK_ONLY] = [sealed, worktreeOnly, hookOnly];
  cache = { temp };
}

// ---- What is inside ------------------------------------------------------------------------------------------------

function git(dir, ...args) {
  try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { return null; }
}

/** A path as the file system has it, as far as it exists, comparable whatever case it was typed in. `follow`: through a
 * link at its end too, which a deletion or a rename of the link itself does not do. */
function canonical(path, follow = true) {
  let found = resolve(path);
  const rest = [];
  if (!follow && dirname(found) !== found) { rest.push(basename(found)); found = dirname(found); }
  while (!existsSync(found) && dirname(found) !== found) { rest.unshift(basename(found)); found = dirname(found); }
  try { found = realpathSync.native(found); } catch { /* compared as written */ }
  const whole = join(found, ...rest);
  return WINDOWS || process.platform === 'darwin' ? whole.toLowerCase() : whole;
}
const within = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** What git says of the project: its own tree, every worktree (the main one first) and the common git folder. */
function layout() {
  cache.layout ??= {
    top: git(PROJECT, 'rev-parse', '--show-toplevel'),
    listed: (git(PROJECT, 'worktree', 'list', '--porcelain') ?? '').split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)),
    common: git(PROJECT, 'rev-parse', '--git-common-dir'),
  };
  return cache.layout;
}

/** The project's folder, its repository and every worktree of it. */
function trees() {
  if (cache.trees) return cache.trees;
  const { top, listed, common } = layout();
  const home = canonical(homedir());
  // A repository that holds the home folder (dotfiles) would make everything inside.
  const found = [top, ...listed, common && resolve(PROJECT, common)].filter((p) => p && !within(home, canonical(p)));
  cache.trees = [PROJECT, ...found];
  return cache.trees;
}

function roots() {
  cache.roots ??= [
    ...trees(), ...EXTRA(trees()),
    ...(cache.temp ?? [tmpdir(), ...(WINDOWS ? [] : ['/tmp', '/var/tmp', process.env.TMPDIR])]),
  ].filter(Boolean).map((p) => canonical(p));
  return cache.roots;
}

/** The trees only worktrees are written beside (`closed`), and those worktrees (`open`). */
function shared() {
  if (cache.shared) return cache.shared;
  const { top, listed: [main, ...linked], common } = layout();
  const closed = [PROJECT, top, main, common && resolve(PROJECT, common)].filter(Boolean).map((p) => canonical(p));
  cache.shared = { closed, open: linked.map((p) => canonical(p)).filter((p) => !closed.includes(p)) };
  return cache.shared;
}
/** Whether the nearest tree holding this path is a closed one. A worktree may lie inside the main tree. */
function inShared(found, added) {
  const { closed, open } = shared();
  const nearest = (trees) => Math.max(0, ...trees.filter((tree) => within(found, tree)).map((tree) => tree.length));
  return nearest(closed) > nearest([...open, ...added]);
}

const device = (word) => /^\/dev\//.test(word) || /^\$null$/i.test(word) || (WINDOWS && /(^|[\\/])(nul|con)$/i.test(word));
/** Why this absolute path may not be written, removed or renamed, or null. `added`: worktrees the command creates. */
function barred(path, follow, added = []) {
  const found = canonical(path, follow);
  if (SEALED.some((folder) => within(found, canonical(folder)))) return `${path} ${RECORD}`;
  if (![...roots(), ...added].some((root) => within(found, root))) return `${path} is outside this project`;
  return WORKTREE_ONLY && inShared(found, added) ? `${path} ${SHARED}` : null;
}

const HOME = /^(~|\$HOME|\$\{HOME\}|\$env:(HOME|USERPROFILE)|%USERPROFILE%)(?=$|[\\/])/i;

/** The absolute path a shell word names in `dir` (null: unknown), or null when the text does not say. */
function locate(word, dir, ps) {
  if (!word) return null;
  let path = word.replace(HOME, () => homedir());
  if (/[$`]|%\w+%/.test(path)) return null;
  // A pattern is judged by the folder it is matched in.
  const parts = path.split(/(?<=[\\/])/);
  const glob = parts.findIndex((p) => /[*?[{]/.test(p));
  if (glob >= 0) path = parts.slice(0, glob).join('') || '.';
  // A URL, a PowerShell drive such as env:, or a path relative to another drive's folder.
  if (/^[a-z]{2,}:/i.test(path) || /^[a-z]:(?![\\/])/i.test(path)) return null;
  // Git Bash's own names for a drive and for the temporary folder.
  if (WINDOWS && !ps) path = path.replace(/^\/(cygdrive\/)?([a-z])(?=\/|$)/i, '$2:/').replace(/^\/tmp(?=\/|$)/, () => tmpdir());
  if (!isAbsolute(path) && dir === null) return null;
  return resolve(dir ?? '.', path);
}

/** Why the shell may not write, remove or rename this, or null. */
function change(word, state, { follow = true } = {}) {
  if (word === undefined || device(word)) return null;
  const path = locate(word, state.dir, state.ps);
  return path === null ? null : barred(path, follow || /[\\/*]$/.test(word), state.added);
}
const first = (reasons) => reasons.find(Boolean) ?? null;

// ---- Repositories ------------------------------------------------------------------------------------------------

/** `owner/repo` of a repository written as such, with its host or as a URL; null when it cannot be read. */
function slug(text) {
  if (!text || /[$`%{}]/.test(text)) return null;
  const found = /([^/:\\]+)\/([^/\\]+?)(?:\.git)?\/?$/.exec(text);
  return found ? `${found[1]}/${found[2]}`.toLowerCase() : null;
}
/** Whether a remote's address is another machine's, not a folder. */
const isUrl = (url) => (/^[a-z][a-z+.-]*:\/\//i.test(url) && !/^file:/i.test(url)) || /^[^/\\]{2,}:(?!\\)/.test(url) && !/^file:/i.test(url);

/** The repository a bare `gh` writes to from this folder, or null. */
function ghRepository(dir) {
  const resolved = git(dir, 'config', '--get-regexp', '^remote\\..*\\.gh-resolved$');
  const [, remote, value] = /^remote\.(.+)\.gh-resolved (.+)$/m.exec(resolved ?? '') ?? [];
  if (value && value !== 'base') return slug(value);
  const names = (git(dir, 'remote') ?? '').split(/\r?\n/).filter(Boolean);
  const chosen = remote ?? (names.includes('origin') ? 'origin' : names[0]);
  const url = chosen && git(dir, 'remote', 'get-url', chosen);
  return url && isUrl(url) ? slug(url) : null;
}

/** This project's repositories on the server: `origin`, and the one `gh` was told to use. Without `origin`, every remote. */
function own() {
  if (cache.own) return cache.own;
  const origin = git(PROJECT, 'remote', 'get-url', 'origin');
  const others = origin ? [] : (git(PROJECT, 'remote') ?? '').split(/\r?\n/).filter(Boolean).map((r) => git(PROJECT, 'remote', 'get-url', r));
  cache.own = new Set([...[origin, ...others].map((url) => url && slug(url)), ghRepository(PROJECT)].filter(Boolean));
  return cache.own;
}
const foreign = (repository) => repository !== null && !own().has(repository);
const elsewhere = (repository) => `${repository} is another project's repository`;

// ---- git ---------------------------------------------------------------------------------------------------------

const CLONE_VALUES = ['-b', '--branch', '--depth', '-o', '--origin', '--reference', '--reference-if-able', '--separate-git-dir',
  '-c', '--config', '--template', '-j', '--jobs', '--filter', '--shallow-since', '--shallow-exclude', '-u', '--upload-pack'];

/** Whether a git command not known to `reads` changes nothing either: reading elsewhere stays open. */
function looks(sub, args) {
  const [word] = positionals(args);
  if (['fsck', 'verify-commit', 'verify-tag', 'verify-pack'].includes(sub)) return !args.includes('--lost-found');
  if (sub === 'submodule') return word === undefined || word === 'summary';
  if (sub === 'bisect') return word === 'log';
  if (sub === 'sparse-checkout') return word === 'list';
  if (sub === 'lfs') return ['ls-files', 'status', 'env'].includes(word);
  return sub === 'bundle' && ['verify', 'list-heads'].includes(word);
}

/** A worktree this command creates is the project's from here on: it is not listed until git has run. */
function adding(args, state) {
  if (state.dir === null || !trees().some((tree) => within(canonical(state.dir), canonical(tree)))) return;
  const path = locate(positionals(args, ['-b', '-B', '--reason'])[0], state.dir, state.ps);
  if (path && vacant(path)) state.added.push(canonical(path));
}
/** Whether git could make a worktree there: nothing yet, or an empty folder. */
function vacant(path) {
  try { return !readdirSync(path).length; } catch (error) { return error.code === 'ENOENT'; }
}

/** Why this push would reach another project, or null. */
function push(args, dir, state) {
  const words = positionals(args, ['-o', '--push-option', '--receive-pack', '--exec', '--repo']);
  const repo = args.find((a) => a.startsWith('--repo='))?.slice(7);
  const branch = dir && git(dir, 'branch', '--show-current');
  const config = (key) => dir && git(dir, 'config', '--get', key);
  const to = words[0] ?? repo ?? (branch && config(`branch.${branch}.pushRemote`)) ?? config('remote.pushDefault')
    ?? (branch && config(`branch.${branch}.remote`)) ?? 'origin';
  if (/[$`]/.test(to)) return null;
  const url = (dir && git(dir, 'remote', 'get-url', '--push', to)) ?? (/[\\/:]|^\.\.?$/.test(to) ? to : null);
  if (!url) return null;
  if (!isUrl(url)) return change(url.replace(/^file:\/\//i, '').replace(/^\/(?=[a-z]:)/i, ''), { ...state, dir });
  const repository = slug(url);
  return foreign(repository) ? elsewhere(repository) : null;
}

function judgeGit(args, state, env) {
  let dir = state.dir;
  let gitDir = env.GIT_DIR;
  let workTree = env.GIT_WORK_TREE;
  let n = 0;
  for (; args[n]?.startsWith('-'); n++) {
    const [, option, attached] = /^(--git-dir|--work-tree|--namespace)(?:=(.*))?$/s.exec(args[n]) ?? [];
    if (args[n] === '-C') dir = locate(args[++n], dir, state.ps);
    else if (args[n] === '-c') n++;
    else if (option) {
      const value = attached ?? args[++n];
      if (option === '--git-dir') gitDir = value;
      if (option === '--work-tree') workTree = value;
    }
  }
  const sub = args[n];
  const rest = args.slice(n + 1);
  const at = { ...state, dir };
  if (!sub || rest.includes('--help') || rest.includes('-h')) return null;
  if (sub === 'clone' || sub === 'init') {
    const words = positionals(rest, CLONE_VALUES);
    return change((sub === 'clone' ? words[1] : words[0]) ?? '.', at);
  }
  if (reads(sub, rest) || looks(sub, rest)) return null;
  if (sub === 'archive') {
    // It reads the repository: only the file it writes counts.
    const n = rest.findIndex((a) => /^(-o|--output)/.test(a));
    return n < 0 ? null : change(rest[n].replace(/^(-o|--output=?)/, '') || rest[n + 1], at);
  }
  if (sub === 'config') {
    if (rest.some((a) => a === '--global' || a === '--system')) return "git config --global and --system change the user's own settings";
    const file = rest.findIndex((a) => a === '-f' || a === '--file');
    if (file >= 0) return change(rest[file + 1], at);
  }
  // Where the write lands: the folders named for it, else the one it runs in.
  const places = [gitDir, workTree, env.GIT_COMMON_DIR, env.GIT_INDEX_FILE, gitDir === undefined ? '.' : undefined];
  const reason = first(places.map((p) => change(p, at)));
  if (!reason && sub === 'worktree' && rest[0] === 'add') adding(rest.slice(1), at);
  if (reason || sub !== 'push') return reason && `git ${sub}: ${reason}`;
  const from = gitDir === undefined ? dir : locate(gitDir, dir, state.ps);
  const pushed = push(rest, from, state);
  return pushed && `git push: ${pushed}`;
}

// ---- gh ----------------------------------------------------------------------------------------------------------

const GH_MORE_READS = { secret: ['list'], variable: ['list', 'get'], cache: ['list'], ruleset: ['list', 'view', 'check'] };
/** The areas whose writes change a repository. */
const GH_REPOSITORY = ['pr', 'issue', 'label', 'release', 'run', 'workflow', 'repo', 'secret', 'variable', 'cache', 'ruleset'];
/** The options that carry a text, which may hold an address that names no target. */
const TEXT_VALUES = ['-b', '--body', '-t', '--title', '--subject', '-F', '--body-file', '-c', '--comment'];
/** The options of `gh repo` whose value could read as the repository. */
const REPO_VALUES = ['-d', '--description', '-h', '--homepage', '--visibility', '--default-branch', '--add-topic', '--remove-topic', '-b', '--branch', '-s', '--source', '--squash-merge-commit-message'];
const API_VALUES = ['-X', '--method', '-f', '-F', '--field', '--raw-field', '-H', '--header', '--input', '-q', '--jq', '-t', '--template', '--hostname', '--cache', '-p', '--preview'];

function judgeGh(input, state, env) {
  let named = env.GH_REPO;
  const args = [];
  for (let n = 0; n < input.length; n++) {
    const [, attached] = /^(?:--repo=|-R=?(?=.))(.*)$/s.exec(input[n]) ?? [];
    if (input[n] === '-R' || input[n] === '--repo') named = input[++n];
    else if (attached !== undefined) named = attached;
    else args.push(input[n]);
  }
  const at = args.findIndex((a) => !a.startsWith('-'));
  if (at < 0 || args.includes('--help') || ['help', 'version', 'status', 'search'].includes(args[at])) return null;
  const area = args[at];
  const rest = args.slice(at + 1);
  const here = () => (state.dir === null ? null : ghRepository(state.dir));
  const to = (text) => { const repository = text === undefined ? here() : slug(text); return foreign(repository) ? elsewhere(repository) : null; };

  if (area === 'api') {
    if (!apiWrites(rest)) return null;
    const path = positionals(rest, API_VALUES)[0] ?? '';
    const [, owner, repo] = /^(?:https:\/\/api\.github\.com)?\/?repos\/([^/]+)\/([^/?]+)/.exec(path) ?? [];
    if (!repo) return null;
    return /^[{:]/.test(owner) ? to(named) : to(`${owner}/${repo}`);
  }
  const action = positionals(rest)[0];
  if (!action || GH_READS[area]?.includes(action) || GH_MORE_READS[area]?.includes(action)) return null;
  const listed = positionals(rest)[1];
  if (area === 'repo' && ['deploy-key', 'autolink'].includes(action) && ['list', 'view'].includes(listed)) return null;
  const after = rest.slice(rest.indexOf(action) + 1);
  const words = positionals(after);
  const option = (...names) => { const n = rest.findIndex((a) => names.includes(a)); return n >= 0 ? rest[n + 1] : rest.find((a) => names.some((o) => a.startsWith(`${o}=`)))?.replace(/^[^=]*=/, ''); };
  if (area === 'repo' && action === 'clone') return change(words[1] ?? '.', state);
  if (GH_LOCAL[area]?.includes(action)) {
    if (action === 'download') return change(option('-D', '--dir', '-O', '--output') ?? '.', state);
    if (action === 'set-default') return words[0] ? first([change('.', state), to(words[0])]) : null;
    return change('.', state); // gh pr checkout
  }
  if (!GH_REPOSITORY.includes(area) || (area === 'repo' && ['create', 'fork'].includes(action))) return null;
  if (area === 'issue' && action === 'transfer' && words[1]) { const reason = to(words[1]); if (reason) return reason; }
  // A pull request or an issue given by its address, or the repository `gh repo` is given.
  // `gh pr review -c` is a switch, not a comment's text.
  const texts = action === 'review' ? TEXT_VALUES.filter((o) => o !== '-c' && o !== '--comment') : TEXT_VALUES;
  const url = ['pr', 'issue'].includes(area)
    ? positionals(after, texts).map((w) => /^https?:\/\/[^/\s]+\/([^/\s]+\/[^/\s]+)\/(pull|issues)\/\d+\S*$/.exec(w)?.[1]).find(Boolean) : undefined;
  const given = area === 'repo' && ['edit', 'delete', 'archive', 'unarchive', 'sync'].includes(action)
    ? positionals(after, REPO_VALUES).find((w) => /^(https?:\/\/\S+|(([\w.-]+\/)?[\w.-]+\/)?[\w.-]+)$/.test(w)) : undefined;
  // A name without its owner is a repository of the signed-in account.
  if (given && !given.includes('/')) return [...own()].some((r) => r.split('/')[1] === given.toLowerCase()) ? null : `${given} is not this project's repository`;
  return to(url ?? given ?? named);
}

// ---- File commands -----------------------------------------------------------------------------------------------

/** The PowerShell cmdlets and their aliases, by what they change. */
const CMDLETS = {
  'remove-item': 'remove', ri: 'remove', del: 'remove', erase: 'remove', rd: 'remove', 'move-item': 'move', mi: 'move', move: 'move',
  'copy-item': 'copy', cpi: 'copy', copy: 'copy', 'rename-item': 'rename', rni: 'rename', ren: 'rename', 'new-item': 'new', ni: 'new',
  'set-content': 'content', 'add-content': 'content', 'clear-content': 'content', ac: 'content', clc: 'content', 'out-file': 'content',
  'tee-object': 'content', 'export-csv': 'content', 'export-clixml': 'content',
};
const PS_ONLY = { rm: 'remove', rmdir: 'remove', mv: 'move', cp: 'copy', sc: 'content', tee: 'content' };
const SWITCHES = ['recurse', 'force', 'confirm', 'whatif', 'verbose', 'debug', 'passthru', 'nonewline', 'append', 'noclobber', 'container', 'asbytestream', 'notypeinformation'];
const PATHS = ['path', 'literalpath', 'filepath', 'pspath'];

/** A cmdlet's `{ paths, words, destination, name }`: parameters are matched by any beginning of their name. */
function cmdlet(args) {
  const found = { paths: [], words: [] };
  const list = (value) => (value ?? '').split(',').filter(Boolean);
  for (let n = 0; n < args.length; n++) {
    const [, flag, attached] = /^-([a-z]+)(?::(.*))?$/is.exec(args[n]) ?? [];
    if (!flag) { found.words.push(...list(args[n])); continue; }
    const full = (names) => names.find((x) => x.startsWith(flag.toLowerCase()));
    if (full(SWITCHES)) continue;
    const value = attached ?? args[++n];
    if (full(PATHS)) found.paths.push(...list(value));
    else if (full(['destination'])) found.destination = value;
    else if (flag.toLowerCase() === 'name') found.name = value;
  }
  return found;
}

function judgeCmdlet(kind, args, state) {
  const { paths, words, destination, name: leaf } = cmdlet(args);
  const all = [...paths, ...words];
  if (kind === 'remove') return first(all.map((p) => change(p, state, { follow: false })));
  if (kind === 'move') {
    const from = paths.length || destination !== undefined ? all : words.slice(0, -1);
    const to = destination ?? (paths.length ? words[0] : words.length > 1 ? words.at(-1) : undefined);
    return first([...from.map((p) => change(p, state, { follow: false })), change(to, state)]);
  }
  if (kind === 'copy') return change(destination ?? (paths.length ? words[0] : words.length > 1 ? words.at(-1) : undefined), state);
  if (kind === 'rename') return change(all[0], state, { follow: false });
  if (kind === 'new') {
    const base = all[0];
    return change(leaf === undefined ? base : join(base ?? '.', leaf), state);
  }
  return change(all[0], state); // a file that gets content: what follows the path is the content
}

/** Unix commands that change the files they are given; `values`: their options that take the next word. */
const UNIX = {
  rm: { all: true, keep: true }, rmdir: { all: true, keep: true }, unlink: { all: true, keep: true }, shred: { all: true, values: ['-n', '-s'] },
  mkdir: { all: true, values: ['-m', '--mode'] }, touch: { all: true, values: ['-d', '-r', '-t', '--date', '--reference'] },
  truncate: { all: true, values: ['-s', '-r', '--size', '--reference'] }, tee: { all: true },
  md: { all: true }, del: { all: true, keep: true }, erase: { all: true, keep: true }, rd: { all: true, keep: true }, ren: { one: true },
  mv: { move: true }, move: { move: true }, cp: { copy: true }, copy: { copy: true }, ln: { copy: true }, install: { copy: true, values: ['-m', '-o', '-g'] },
  chmod: { mode: /^-[rwxXst]+$/ }, chown: { mode: null }, chgrp: { mode: null },
};

function judgeUnix(program, input, state) {
  const spec = UNIX[program];
  // In cmd, `/q` is an option.
  const args = state.cmd ? input.filter((a) => !/^\/[a-z?](:.*)?$/i.test(a)) : input;
  let target = null;
  const words = [];
  let options = true;
  for (let n = 0; n < args.length; n++) {
    const a = args[n];
    // `-t` may close a group of flags, as in `cp -rt dir`.
    const [, attached] = /^(?:--target-directory=|-[a-su-zA-Z]*t(?=.))(.*)$/s.exec(a) ?? [];
    if (options && a === '--') options = false;
    else if (options && (spec.move || spec.copy) && (/^-[a-su-zA-Z]*t$/.test(a) || a === '--target-directory')) target = args[++n];
    else if (options && (spec.move || spec.copy) && attached !== undefined) target = attached;
    else if (options && a.startsWith('-') && a.length > 1) { if (spec.values?.includes(a)) n++; }
    else if (a) words.push(a);
  }
  const keep = { follow: false };
  // `install -d` makes every folder it is given.
  if (program === 'install' && args.some((a) => /^(-[a-zA-Z]*d|--directory$)/.test(a))) return first(words.map((w) => change(w, state)));
  if (spec.all) return first(words.map((w) => change(w, state, spec.keep ? keep : {})));
  if (spec.one) return change(words[0], state, keep);
  if (spec.move) return first([...words.slice(0, target === null && words.length > 1 ? -1 : undefined).map((w) => change(w, state, keep)), change(target ?? (words.length > 1 ? words.at(-1) : undefined), state)]);
  if (spec.copy) return change(target ?? (words.length > 1 ? words.at(-1) : undefined), state);
  // chmod and the like take the mode or the owner first.
  const skip = spec.mode && args.some((a) => spec.mode.test(a)) ? 0 : 1;
  return first(words.slice(skip).map((w) => change(w, state)));
}

function judgeSed(args, state) {
  if (!args.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a))) return null;
  const given = args.some((a) => /^(-e|-f|--expression|--file)/.test(a));
  const words = positionals(args, ['-e', '-f', '--expression', '--file']).filter(Boolean);
  return first(words.slice(given ? 0 : 1).map((w) => change(w, state)));
}

// ---- Commands ----------------------------------------------------------------------------------------------------

const REDIRECTED = /^(\$env:|env:)?(GIT_DIR|GIT_WORK_TREE|GIT_COMMON_DIR|GIT_INDEX_FILE|GH_REPO)\+?=(.*)$/is;
const copy = (state) => ({ ...state, env: { ...state.env }, stack: [...state.stack] });

/** The programs that run a script they are given. */
const RUNNERS = ['node', 'nodejs', 'bun', 'deno', 'tsx', 'ts-node', 'npx'];

function judgeWords(words, cmd, state) {
  const { ps } = state;
  const env = { ...state.env };
  const assign = (word) => {
    const [, , key, value] = REDIRECTED.exec(word) ?? [];
    if (key) env[key.toUpperCase()] = value;
  };
  let n = 0;
  for (;;) {
    const w = words[n];
    // Nothing but assignments: they hold for the commands after it.
    if (w === undefined) { Object.assign(state.env, env); return null; }
    if (ps && /^\$env:\w+$/i.test(w) && words[n + 1] === '=') { assign(`${w.slice(5)}=${words[n + 2] ?? ''}`); Object.assign(state.env, env); n += 3; }
    else if (/^([A-Za-z_]\w*\+?=|\$env:\w+=)/i.test(w)) { assign(w); n++; }
    else if (KEYWORDS.has(w)) n++;
    else if (ps && w.startsWith('$') && words[n + 1] === '=') n += 2;
    else if (w === 'export' || (state.cmd && w.toLowerCase() === 'set')) { words.slice(n + 1).forEach(assign); Object.assign(state.env, env); return null; }
    else if (Object.hasOwn(WRAPPERS, name(w)) && !(ps && name(w) === 'sl')) {
      const wrapper = name(w);
      for (n++; /^(-|\d+(\.\d+)?[smhd]?$|\{\}$)/.test(words[n] ?? ''); n++) {
        const option = words[n];
        if (wrapper === 'command' && /^-[vV]$/.test(option)) return null;
        if (wrapper === 'env' && /^(-S|--split-string)/.test(option)) return judge(option.replace(/^(-S|--split-string=?)/, '') || words[n + 1] || '', copy({ ...state, env }));
        const chdir = (wrapper === 'env' && /^(-C|--chdir)/.test(option)) || (wrapper === 'sudo' && /^(-D|--chdir)/.test(option));
        if (chdir) state = { ...state, dir: locate(option.replace(/^(-[CD]|--chdir=?)/, '') || words[n + 1], state.dir, ps) };
        if (WRAPPERS[wrapper]?.test(option)) n++;
      }
      if (wrapper === 'watch') return judge(words.slice(n).join(' '), copy({ ...state, env }));
    } else break;
  }
  const program = name(words[n]);
  const args = words.slice(n + 1);
  const inner = (text, more = {}) => judge(text, copy({ ...state, env, ...more }));

  // The wrapper runs git or gh only, so a commit or a post may name a hook. Only as node's first argument: an option
  // before it can load or run other code, and after another script it is that script's argument.
  const wrapped = program === WRAPPER || (['node', 'nodejs'].includes(program) && name(args[0] ?? '') === WRAPPER);
  if (HOOK_ONLY && !wrapped) {
    const named = (word) => HOOK_ONLY.test(word) || HOOK_ONLY.test(locate(word, state.dir, ps) ?? '');
    if (named(words[n]) || (RUNNERS.includes(program) && [...args, ...cmd.heredocs].some(named))) return `${words[n]} ${HOOK}`;
  }
  const script = program === WRAPPER ? n : ['node', 'nodejs'].includes(program) ? words.findIndex((w, i) => i > n && name(w) === WRAPPER) : -1;
  if (script >= 0) return ['git', 'gh'].includes(words[script + 1]) ? judgeWords(words.slice(script + 1), cmd, { ...state, env }) : null;
  if (program === 'git') return judgeGit(args, state, env);
  if (program === 'gh') return judgeGh(args, state, env);
  if (['cd', 'pushd', 'chdir', 'set-location', 'sl', 'push-location'].includes(program)) {
    const target = args.find((a) => !/^(-[a-z]|--$|\/d$)/i.test(a));
    if (program === 'pushd' || program === 'push-location') state.stack.push(state.dir);
    // `cd -` and `pushd +1` go where the text does not say.
    // A bare `cd` goes home in bash; in PowerShell and cmd it stays or says where it is.
    const home = target === undefined && program === 'cd' && !ps && !state.cmd;
    state.dir = /^[-+]\d*$/.test(target ?? '') ? null : locate(home ? '~' : target, state.dir, ps);
    return null;
  }
  if (program === 'popd' || program === 'pop-location') { state.dir = state.stack.pop() ?? null; return null; }
  // In cmd, the same names take options such as `/q`, as the Unix table reads them.
  const cmdlets = state.cmd ? {} : ps ? { ...CMDLETS, ...PS_ONLY } : {};
  if (Object.hasOwn(cmdlets, program)) return judgeCmdlet(cmdlets[program], args, state);
  if (Object.hasOwn(UNIX, program)) return judgeUnix(program, args, state);
  if (program === 'sed') return judgeSed(args, state);
  if (program === 'dd') return change(args.find((a) => a.startsWith('of='))?.slice(3), state);
  if (program === 'set-item' && /^env:/i.test(args[0] ?? '')) { const [, key] = /^env:(.*)$/i.exec(args[0]); if (REDIRECTED.test(`${key}=`)) state.env[key.toUpperCase()] = args[1]; return null; }
  if (['bash', 'sh', 'zsh', 'dash'].includes(program)) {
    const c = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    return first((c >= 0 ? [args[c + 1] ?? ''] : cmd.heredocs).map((text) => inner(text, { ps: false, cmd: false })));
  }
  if (program === 'powershell' || program === 'pwsh') {
    const c = args.findIndex((a) => /^-c(ommand)?$/i.test(a));
    return c >= 0 ? inner(args.slice(c + 1).join(' '), { ps: true, cmd: false }) : null;
  }
  if (program === 'cmd') {
    const c = args.findIndex((a) => /^\/{1,2}[ck]$/i.test(a));
    if (c < 0) return null;
    const rest = args.slice(c + 1);
    // cmd keeps its backslashes, which this reader would take for escapes: PowerShell's rules keep them too.
    return inner(rest.length === 1 ? rest[0] : rest.map((a) => (a === '' || /[\s&|;()<>]/.test(a) ? `"${a}"` : a)).join(' '), { ps: true, cmd: true });
  }
  if (['eval', 'iex', 'invoke-expression'].includes(program)) return inner(args.join(' '));
  if (program === 'find') return judgeFind(args, cmd, state);
  return null;
}

/** `find -delete` changes its start folders; `-exec` runs a command in which `{}` is something in one of them. */
function judgeFind(args, cmd, state) {
  const paths = args.slice(args.findIndex((a) => !/^-([HLP]|O\d)$/.test(a)) >>> 0);
  const found = paths.slice(0, paths.findIndex((a) => /^[-(!]/.test(a)) >>> 0);
  const start = found.length ? found : ['.'];
  if (args.includes('-delete')) {
    const reason = first(start.map((p) => change(p, state)));
    if (reason) return reason;
  }
  for (let n = 0; n < args.length; n++) {
    if (!/^-(exec|execdir|ok|okdir)$/.test(args[n])) continue;
    let end = n + 1;
    while (end < args.length && args[end] !== ';' && args[end] !== '+') end++;
    const run = args.slice(n + 1, end);
    const moves = /dir$/.test(args[n]); // `-execdir` and `-okdir` run in the found file's folder
    for (const folder of start) {
      const file = moves ? '_' : `${folder.replace(/[\\/]+$/, '')}/_`;
      const at = moves ? { ...copy(state), dir: locate(folder, state.dir, state.ps) } : copy(state);
      const reason = judgeWords(run.map((a) => a.replaceAll('{}', () => file)), cmd, at);
      if (reason) return reason;
    }
    n = end;
  }
  return null;
}

/** Why this command line may not run, or null. */
function judge(text, state) {
  let commands;
  // What would read as commands and is not: a PowerShell block comment, a bash `[[ a > b ]]` test.
  const code = state.ps ? text.replace(/<#[\s\S]*?#>/g, ' ') : text.replace(/\[\[\s[^\n]*?\s\]\]/g, '[[ ]]');
  try {
    commands = parse(code, state.ps);
  } catch {
    return null; // what cannot be read passes
  }
  // A `cd` in a subshell stays there.
  const scopes = new Map([['', state]]);
  const scoped = (scope) => {
    const key = scope.join('.');
    if (!scopes.has(key)) scopes.set(key, copy(scoped(scope.slice(0, -1))));
    return scopes.get(key);
  };
  for (const cmd of commands) {
    const here = state.ps ? state : scoped(cmd.scope);
    // PowerShell's `*>` leaves its `*` as a word.
    const words = state.ps && cmd.redirects.length ? cmd.words.filter((w) => w !== '*') : cmd.words;
    const reason = first(cmd.redirects.map((r) => change(r, here))) ?? judgeWords(words, cmd, here);
    if (reason) return reason;
  }
  return null;
}

// ---- Refusals ----------------------------------------------------------------------------------------------------

const RECORD = "is where the guards record which agent is calling: no agent writes there";
const SHARED = 'is in the main working tree, where an implementer writes nothing: work in the worktree your brief names, by absolute paths, after a cd into it in the same command';
const HOOK = 'would run a hook of the guards, which only the tool itself runs';
const message = (reason) => ([RECORD, SHARED, HOOK].some((end) => reason.endsWith(end)) ? `Blocked: ${reason}.` : `Blocked: ${reason}. Agents change nothing outside their own project: ${PROJECT}, its worktrees and temporary folders. `
  + `Reading elsewhere is fine. The one write in another project is a new issue: ${FILE_ISSUE} <owner>/<repo> --title "<title>" --body-file -. `
  + `If the shell has moved, cd back into the project; any other change there is the user's to make, outside ${TOOL}.`);

/** The text that refuses this command, or null to let it run. */
export function refusal({ command, cwd, ps }) {
  const reason = judge(command, { dir: cwd || null, ps, env: {}, stack: [], added: [] });
  return reason && message(reason);
}

/** The text that refuses writing this file with the tool's own file tools, or null. */
export function fileRefusal({ path, cwd }) {
  const full = resolve(cwd || PROJECT, path.replace(/^~(?=$|[\\/])/, () => homedir()));
  const reason = device(path) ? null : barred(full, true);
  return reason && message(reason);
}
