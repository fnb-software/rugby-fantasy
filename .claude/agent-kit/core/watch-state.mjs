// The local watch outbox (#130) of the lead's watch command (watch-cli.mjs); watch-poll.mjs fills it.
// State and its lock live below the checkout's own Git directory; a linked worktree therefore has its own state.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const WATCH_BUSY = 'WATCH_BUSY';
const VERSION = 1;
const KINDS = new Set(['comment', 'issue']);
const SHELLS = new Set(['cmd', 'powershell', 'posix']);
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const USAGE = 'usage: watch-cli.mjs [--shell <cmd|powershell|posix>] <owner>/<name> <time of the newest comment read, as 1970-01-01T00:00:00Z> <highest number of the open issues read, or 0> | --resume | --ack <exact-html_url>';
const object = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
export function validateLegacy(repo, since, seen) {
  const comment = String(since ?? '');
  const issue = String(seen ?? '');
  if (!REPOSITORY.test(repo ?? '') || !validPosition('comment', comment) || !validPosition('issue', issue)) throw new Error(USAGE);
  return { repository: repo, since: comment, seen: issue };
}
/** Resolve only with `git rev-parse --git-dir`; never substitute another state location. */
export function resolveGitDir(root, run = execFileSync) {
  const cwd = resolve(root);
  let output;
  try {
    const result = run('git', ['rev-parse', '--git-dir'], { cwd, encoding: 'utf8' });
    output = typeof result === 'string' ? result : result?.stdout;
  } catch (error) {
    throw new Error(`Cannot resolve Git metadata from ${cwd}: ${error.message}`);
  }
  const value = String(output ?? '').trim();
  if (!value) throw new Error(`Cannot resolve Git metadata from ${cwd}: git returned no git directory`);
  return isAbsolute(value) ? resolve(value) : resolve(cwd, value);
}
export function statePaths(gitDir) {
  const directory = join(resolve(gitDir), 'agent-kit', 'watch');
  const statePath = join(directory, 'state.json');
  return { directory, statePath, lockPath: `${statePath}.lock` };
}
/** Quote a literal argument, or the fixed cmd launcher script after argv encoding. */
export function shellQuote(value, shell = process.platform === 'win32' ? 'cmd' : 'posix') {
  const text = String(value);
  if (!SHELLS.has(shell)) throw new Error('shell must be cmd, powershell or posix');
  if (shell === 'cmd') {
    if (/[%!]/.test(text)) throw new Error('cmd argv must be encoded before quoting');
    return `"${text.replaceAll('"', '""')}"`;
  }
  // PowerShell 5.1 needs three double quotes to preserve one in native argv.
  const escaped = shell === 'powershell' ? text.replaceAll("'", "''").replaceAll('"', '"""') : text.replaceAll("'", "'\"'\"'");
  return `'${escaped}'`;
}
function validPosition(wanted, value) {
  if (typeof value !== 'string' || !value) return false;
  if (wanted !== 'comment') return /^\d+$/.test(value);
  if (!ISO.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
}
function position(wanted, value) {
  const text = String(value ?? '');
  if (!validPosition(wanted, text)) throw new Error(`invalid ${wanted} position/cursor`);
  return text;
}
function kind(value) {
  const normalized = value === 'comments' ? 'comment' : value === 'issues' ? 'issue' : value;
  if (!KINDS.has(normalized)) throw new Error('kind must be comment or issue');
  return normalized;
}
/** A total order within one kind; equal timestamps/numbers stay in one safety group. */
function compare(a, b) {
  if (a === b) return 0;
  if (ISO.test(a) && ISO.test(b)) return Date.parse(a) - Date.parse(b);
  const left = BigInt(a);
  const right = BigInt(b);
  return left === right ? 0 : left < right ? -1 : 1;
}
function validateState(state, path = 'watch state') {
  const fail = (why) => { throw new Error(`Invalid watch state ${path}: ${why}`); };
  if (!object(state) || state.version !== VERSION) fail('unsupported version or shape');
  if (typeof state.repository !== 'string' || !REPOSITORY.test(state.repository)) fail('repository');
  if (!object(state.cursors) || !validPosition('comment', state.cursors.comment)
    || !validPosition('issue', state.cursors.issue)) fail('cursors');
  if (!Array.isArray(state.pending) || !Array.isArray(state.acknowledged)) fail('pending/acknowledged must be lists');
  const urls = new Set();
  const orders = new Set();
  for (const [name, list] of [['pending', state.pending], ['acknowledged', state.acknowledged]]) {
    let previous = -1;
    for (const entry of list) {
      if (!object(entry) || !KINDS.has(entry.kind) || typeof entry.url !== 'string' || !entry.url
        || !validPosition(entry.kind, entry.orderedPosition) || !Number.isSafeInteger(entry.order) || entry.order < 0) fail(`invalid ${name} entry`);
      if (urls.has(entry.url) || orders.has(entry.order)) fail('duplicate URL or discovery order');
      if (name === 'pending' && (!Object.hasOwn(entry, 'payload') || entry.payload === undefined)) fail('pending entry has no replay payload');
      if (entry.order <= previous) fail(`${name} is not in stable discovery order`);
      previous = entry.order;
      urls.add(entry.url);
      orders.add(entry.order);
    }
  }
}
function readState(path) {
  let text;
  try { text = readFileSync(path, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') {
      try { lstatSync(path); }
      catch (statError) { if (statError.code === 'ENOENT') return null; }
    }
    throw new Error(`Cannot read watch state ${path}: ${error.message}`);
  }
  let state;
  try { state = JSON.parse(text); }
  catch (error) { throw new Error(`Malformed watch state ${path}: ${error.message}`); }
  validateState(state, path);
  return state;
}
let temporary = 0;
function writeState(path, state, rename) {
  const temp = `${path}.${process.pid}.${++temporary}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, { flag: 'wx' });
    rename(temp, path);
  } catch (error) {
    try { unlinkSync(temp); } catch { /* the temporary file may not have been created */ }
    throw new Error(`Cannot write watch state ${path}: ${error.message}`);
  }
}
function lockOwner(path) {
  try {
    const owner = JSON.parse(readFileSync(path, 'utf8'));
    return owner.pid === undefined ? 'unknown' : `pid ${owner.pid}`;
  } catch { return 'unknown (unreadable lock)'; }
}
function acquireLock(path) {
  mkdirSync(dirname(path), { recursive: true });
  let fd;
  try { fd = openSync(path, 'wx'); }
  catch (error) {
    // Windows answers EPERM for a lock that another process is just removing.
    if (error.code === 'EEXIST' || (error.code === 'EPERM' && process.platform === 'win32')) {
      const busy = new Error(error.code === 'EEXIST'
        ? `Watch state lock ${path} is already held by ${lockOwner(path)}; refusing a second writer (stale locks are not stolen)`
        : `Cannot lock watch state ${path}: ${error.message} (the lock is being removed, or permission is missing)`);
      throw Object.assign(busy, { code: WATCH_BUSY });
    }
    throw new Error(`Cannot lock watch state ${path}: ${error.message}`);
  }
  const owner = { pid: process.pid, token: randomUUID() };
  try {
    writeFileSync(fd, JSON.stringify(owner));
    closeSync(fd);
  } catch (error) {
    try { closeSync(fd); } catch { /* already closed */ }
    try { unlinkSync(path); } catch { /* preserve the original error */ }
    throw new Error(`Cannot write watch state lock ${path}: ${error.message}`);
  }
  return { path, owner };
}
function releaseLock(lock) {
  let owner;
  try { owner = JSON.parse(readFileSync(lock.path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return;
    throw new Error(`Cannot release watch state lock ${lock.path}: ${error.message}`);
  }
  if (owner?.token !== lock.owner.token) return;
  try { unlinkSync(lock.path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Cannot release watch state lock ${lock.path}: ${error.message}`);
  }
}
function initialState(init) {
  const valid = validateLegacy(init.repository ?? init.repo, init.since, init.seen);
  return { version: VERSION, repository: valid.repository, cursors: { comment: valid.since, issue: valid.seen }, pending: [], acknowledged: [] };
}
/** Advance one cursor through complete acknowledged position groups, stopping at every pending group. */
function advanceCursor(state, wanted) {
  const pending = new Set(state.pending.filter((entry) => entry.kind === wanted).map((entry) => entry.url));
  const entries = [...state.pending, ...state.acknowledged].filter((entry) => entry.kind === wanted)
    .sort((a, b) => compare(a.orderedPosition, b.orderedPosition) || a.order - b.order);
  const current = state.cursors[wanted];
  let next = current;
  for (let i = 0; i < entries.length;) {
    const at = entries[i].orderedPosition;
    let end = i + 1;
    while (end < entries.length && compare(entries[end].orderedPosition, at) === 0) end++;
    const group = entries.slice(i, end);
    i = end;
    if (group.some((entry) => pending.has(entry.url))) break;
    if (compare(at, current) > 0) next = at;
  }
  if (next !== current) state.cursors = { ...state.cursors, [wanted]: next };
}
function command(session, args) {
  const quote = (value) => shellQuote(value, session.shell);
  if (session.shell === 'cmd') {
    // Encode argv so cmd /v:on cannot expand literal % or !; the child cmd also disables delayed expansion.
    const payload = Buffer.from(JSON.stringify({ cwd: session.root, args: [session.cliPath, '--shell', 'cmd', ...args] })).toString('base64');
    const script = `const{spawnSync}=require("child_process");const p=JSON.parse(Buffer.from("${payload}","base64").toString());const r=spawnSync(process.execPath,p.args,{cwd:p.cwd,stdio:"inherit"});process.exitCode=r.status??1`;
    return `cmd /v:off /d /s /c node -e ${quote(script)}`;
  }
  const node = `node ${quote(session.cliPath)} ${['--shell', session.shell, ...args].map(quote).join(' ')}`;
  if (session.shell === 'powershell') return `cd ${quote(session.root)}; if ($?) { & ${node}; if ($LASTEXITCODE -ne 0) { throw 'watch-state command failed' } } else { throw 'watch-state cd failed' }`;
  return `cd ${quote(session.root)} && ${node}`;
}
class WatchState {
  constructor({ root, cliPath, state, lock, paths, rename, shell }) {
    this.root = root;
    this.cliPath = resolve(cliPath);
    this.state = state;
    this.lock = lock;
    this.paths = paths;
    this.rename = rename;
    this.shell = shell;
    this.closed = false;
    this.onExit = () => { try { this.close(); } catch { /* a stale lock still fails closed next time */ } };
    process.once('exit', this.onExit);
  }
  get statePath() { return this.paths.statePath; }
  get lockPath() { return this.paths.lockPath; }
  assertOpen() {
    if (this.closed) throw new Error('Watch state session is closed');
    let owner;
    try { owner = JSON.parse(readFileSync(this.lock.path, 'utf8')); }
    catch { throw new Error('Watch state lock is missing or unreadable'); }
    if (owner?.token !== this.lock.owner.token) throw new Error('Watch state session no longer owns its lock');
  }
  enqueue(wanted, url, orderedPosition, payload) {
    this.assertOpen();
    const normalized = kind(wanted);
    if (typeof url !== 'string' || !url) throw new Error('url must be a non-empty exact html_url');
    const at = position(normalized, orderedPosition);
    let replay;
    try { replay = JSON.parse(JSON.stringify(payload)); }
    catch (error) { throw new Error(`Replay payload must be JSON: ${error.message}`); }
    if (replay === undefined) throw new Error('Replay payload must be JSON');
    if ([...this.state.pending, ...this.state.acknowledged].some((entry) => entry.url === url)) return false;
    const order = [...this.state.pending, ...this.state.acknowledged].reduce((next, entry) => Math.max(next, entry.order + 1), 0);
    const next = { ...this.state, pending: [...this.state.pending, { kind: normalized, url, orderedPosition: at, order, payload: replay }] };
    validateState(next, this.statePath);
    writeState(this.statePath, next, this.rename);
    this.state = next;
    return true;
  }
  acknowledge(url) {
    this.assertOpen();
    const pending = this.state.pending.findIndex((entry) => entry.url === url);
    if (pending < 0) {
      if (this.state.acknowledged.some((entry) => entry.url === url)) return false;
      throw new Error(`Unknown watch URL: ${url}`);
    }
    const entry = this.state.pending[pending];
    const acknowledged = { kind: entry.kind, url: entry.url, orderedPosition: entry.orderedPosition, order: entry.order };
    const next = { ...this.state, pending: this.state.pending.filter((_, index) => index !== pending),
      acknowledged: [...this.state.acknowledged, acknowledged].sort((a, b) => a.order - b.order) };
    advanceCursor(next, entry.kind);
    validateState(next, this.statePath);
    writeState(this.statePath, next, this.rename);
    this.state = next;
    return true;
  }
  replay() { this.assertOpen(); return structuredClone(this.state.pending); }
  resumeCommand() { this.assertOpen(); return command(this, ['--resume']); }
  ackCommand(url) { this.assertOpen(); return command(this, ['--ack', url]); }
  close() {
    if (this.closed) return;
    this.closed = true;
    process.removeListener('exit', this.onExit);
    releaseLock(this.lock);
  }
}
/** Open and lock a state for the lifetime of the returned session. `initialize` is legacy `{repository,since,seen}`. */
export function openWatchState(root = process.cwd(), options = {}) {
  const rootPath = resolve(root);
  const init = options.initialize ?? null;
  const shell = options.shell ?? (process.platform === 'win32' ? 'cmd' : 'posix');
  if (!SHELLS.has(shell)) throw new Error('shell must be cmd, powershell or posix');
  if (init) validateLegacy(init.repository ?? init.repo, init.since, init.seen);
  if (options.gitDir !== undefined && !String(options.gitDir).trim()) throw new Error('gitDir must not be empty');
  const gitDir = options.gitDir === undefined ? resolveGitDir(rootPath, options.git) : resolve(rootPath, String(options.gitDir));
  const paths = statePaths(gitDir);
  const lock = acquireLock(paths.lockPath);
  try {
    let state = readState(paths.statePath);
    if (state && init && state.repository !== (init.repository ?? init.repo)) {
      throw new Error(`Watch state repository mismatch: ${paths.statePath} belongs to ${state.repository}, not ${init.repository ?? init.repo}`);
    }
    if (!state) {
      if (!init) throw new Error(`Watch state is absent at ${paths.statePath}; initialize it with the repository, since and seen arguments`);
      state = initialState(init);
      writeState(paths.statePath, state, options.rename ?? renameSync);
    }
    return new WatchState({ root: rootPath, cliPath: options.cliPath ?? fileURLToPath(new URL('./watch-cli.mjs', import.meta.url)),
      state, lock, paths, rename: options.rename ?? renameSync, shell });
  } catch (error) {
    try { releaseLock(lock); } catch { /* keep the original failure */ }
    throw error;
  }
}
/** Convenience for injected discoveries; the four discovery arguments are the public internal API. */
export function enqueue(wanted, url, orderedPosition, payload, options = {}) {
  const session = openWatchState(options.root ?? process.cwd(), options);
  try { return session.enqueue(wanted, url, orderedPosition, payload); }
  finally { session.close(); }
}
