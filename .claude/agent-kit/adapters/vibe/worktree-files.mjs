// Gives a new worktree the local files the project lists in `.worktreeinclude`, as Claude Code does by itself for the
// worktrees it makes. Vibe makes none, so its lead runs this after `git worktree add`:
//   node .claude/agent-kit/adapters/vibe/worktree-files.mjs <worktree>
// Installed at .claude/agent-kit/adapters/vibe/. It copies from the repository's working tree that this kit is installed
// in, into a linked worktree of that repository, and never over a file that is there.
//
// Which files: Claude Code's documentation says .gitignore syntax, only files that are also gitignored, and when a
// pattern starting with `**/` reaches into a directory that is ignored as a whole. The rest was seen in Claude Code
// 2.1.358, and is done here too:
// - such a directory is looked into for another pattern only when it matches it or the path it starts with leads there
//   (`reaches`), so that `.env` does not dig through node_modules/;
// - the patterns, and the name after `**/`, are matched without regard to case; the path a pattern starts with is not.
// Stricter than Claude Code: nothing under .claude/worktrees/ or another worktree is copied, nothing that a link or a
// junction takes outside the repository, and nothing the worktree's own branch does not ignore.
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIST = '.worktreeinclude';
const SHOWN = 40; // files named in the output, of each kind
const IGNORED = ['ls-files', '-z', '--others', '--ignored', '--exclude-standard'];

// Project rules keep secrets and main-tree-only notes out of worktrees; local data is copied only by the explicit setup step.
const projectExcluded = (file) => {
  const parts = file.split('/');
  return parts.some((part) => part.toLowerCase().startsWith('.env'))
    || parts[0].toLowerCase() === '.local-data'
    || file.toLowerCase() === 'docs/next-steps.md';
};

function git(dir, args, input) {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (error) {
    if (args.includes('check-ignore') && error.status === 1) return ''; // nothing matched
    throw new Error(error.stderr?.trim() || error.message);
  }
}
const fields = (out) => out.split('\0').filter(Boolean);

const real = (path) => {
  const found = realpathSync.native(path);
  return process.platform === 'win32' ? found.toLowerCase() : found;
};
const within = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** A pattern of one name, `*`, `?` and `[...]` included, as a regular expression. */
function glob(name) {
  const source = name.replace(/\[[^\]]*\]|[*?]|[.+^${}()|\\[\]]/g, (c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]'
    : c.length > 1 ? c.replace(/^\[!/, '[^') : `\\${c}`));
  try { return new RegExp(`^${source}$`, 'i'); } catch { return null; }
}

/** Whether a pattern reaches into an ignored directory (`dir`, ending in `/`), apart from matching it. */
function reaches(pattern, dir) {
  if (pattern.startsWith('!')) return false;
  const path = pattern.replace(/^\//, '');
  if (path.startsWith('**/')) {
    const name = glob(path.slice(3).split('/')[0]);
    return name !== null && dir.split('/').some((part) => part && name.test(part));
  }
  const wild = path.search(/[*?[]/);
  return path.startsWith(dir) || (wild > 0 && dir.startsWith(path.slice(0, wild)));
}

/** `matching(paths)`: those the list matches, by git's own reading of .gitignore syntax, asked in a repository of its own so
 * that no other ignore rule takes part. A directory is given as `matching(paths, true)`, without its `/`: it is made there,
 * for git to know it is one (asked as `name/`, a line of spaces would match it). */
function matcher(list) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-kit-include-'));
  git(dir, ['init', '-q']);
  mkdirSync(join(dir, '.git', 'info'), { recursive: true });
  writeFileSync(join(dir, '.git', 'info', 'exclude'), list);
  const args = ['-c', `core.excludesFile=${join(dir, 'none')}`, '-c', 'core.ignorecase=true', 'check-ignore', '--no-index', '-z', '--stdin'];
  return {
    matching: (paths, folders = false) => {
      if (folders) for (const path of paths) mkdirSync(join(dir, path), { recursive: true });
      return paths.length ? fields(git(dir, args, paths.map((p) => `${p}\0`).join(''))) : [];
    },
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** The files of the tree at `source` that `list` asks for, relative to it. */
function wanted(source, list) {
  const patterns = list.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const entries = fields(git(source, [...IGNORED, '--directory']));
  const match = matcher(list);
  try {
    const dirs = entries.filter((e) => e.endsWith('/')).map((e) => e.slice(0, -1));
    const matched = new Set(match.matching(dirs, true));
    const reached = dirs.filter((d) => matched.has(d) || patterns.some((p) => reaches(p, `${d}/`))).map((d) => `${d}/`);
    // An untracked folder that holds ignored files only is listed, and each of its files too.
    const files = new Set(entries.filter((e) => !e.endsWith('/')));
    // In groups: Windows limits the length of a command line.
    for (let n = 0; n < reached.length; n += 50) {
      for (const file of fields(git(source, ['--literal-pathspecs', ...IGNORED, '--', ...reached.slice(n, n + 50)]))) files.add(file);
    }
    // An entry that still ends in `/` is a repository of its own.
    return match.matching([...files].filter((f) => !f.endsWith('/')));
  } finally {
    match.close();
  }
}

/** Whether every folder on the way to `path`, under `root`, is a real folder or not there: no write goes through a link. */
function direct(root, path) {
  let at = root;
  for (const part of path.split('/').slice(0, -1)) {
    at = join(at, part);
    let found;
    try { found = lstatSync(at); } catch { return true; }
    if (!found.isDirectory()) return false;
  }
  return true;
}

/** Those of these paths that the worktree's own ignore rules cover: its branch may have others than the main tree, and a
 * copy it does not ignore could be committed there. */
const ignoredIn = (tree, paths) => new Set(paths.length ? fields(git(tree, ['check-ignore', '--no-index', '-z', '--stdin'], paths.map((p) => `${p}\0`).join(''))) : []);

/** `{ copied, left, failed }`: the files copied from the tree of `from` into the worktree `to`, why any other was left, and
 * those that an error kept from being copied. */
function copyLocal(from, to) {
  const source = git(from, ['rev-parse', '--show-toplevel']).trim();
  const trees = git(source, ['worktree', 'list', '--porcelain']).split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
  const registered = trees.flatMap((tree) => { try { return [{ tree, at: real(tree) }]; } catch { return []; } });
  let target;
  try { target = real(to); } catch { throw new Error(`${to} is not there`); }
  const found = registered.slice(1).find((t) => t.at === target);
  if (!found || target === real(source)) throw new Error(`${to} is not a linked worktree of ${source}: give the folder \`git worktree add\` made`);
  const list = join(source, LIST);
  try {
    if (!lstatSync(list).isFile()) throw new Error(`${list} is not a regular file`);
  } catch (error) {
    if (error.code === 'ENOENT') return { copied: [], left: [], failed: [], none: true };
    throw error;
  }
  const root = real(source);
  // The other trees, those inside this one only: it may itself lie inside a tree that holds it.
  const others = [join(root, '.claude', 'worktrees'), ...registered.map((t) => t.at).filter((at) => at !== root && within(at, root))];
  const copied = [];
  const left = [];
  const failed = [];
  const attempt = (file, work) => {
    try { work(); } catch (error) {
      if (error.code === 'EEXIST') left.push({ file, why: 'it is there already' });
      else failed.push({ file, why: error.message });
    }
  };
  const copy = (file) => {
    const at = join(found.tree, file);
    mkdirSync(dirname(at), { recursive: true });
    copyFileSync(join(source, file), at, constants.COPYFILE_EXCL);
  };
  const allowed = [];
  for (const file of wanted(source, readFileSync(list, 'utf8'))) {
    if (projectExcluded(file)) {
      left.push({ file, why: 'excluded by project rules' });
      continue;
    }
    attempt(file, () => {
      const path = join(source, file);
      if (!lstatSync(path).isFile()) return void left.push({ file, why: 'it is a link or not a regular file' });
      const whole = real(path);
      if (!within(whole, root)) return void left.push({ file, why: 'a link takes it outside the repository' });
      if (others.some((o) => within(whole, o))) return;
      if (!direct(found.tree, file)) return void left.push({ file, why: 'its folder in the worktree is a link or a file' });
      allowed.push(file);
    });
  }
  const unignored = (file) => left.push({ file, why: "the worktree's branch does not ignore it" });
  // A folder may ignore itself by a .gitignore of its own, which only counts once it is there: those go first, the outer
  // ones before the inner, and one that is then not ignored is taken back.
  const rules = (file) => file.split('/').at(-1) === '.gitignore';
  for (const file of allowed.filter(rules).sort((a, b) => a.split('/').length - b.split('/').length)) {
    attempt(file, () => {
      copy(file);
      if (ignoredIn(found.tree, [file]).has(file)) return void copied.push(file);
      unlinkSync(join(found.tree, file));
      unignored(file);
    });
  }
  const rest = allowed.filter((f) => !rules(f));
  const ignored = ignoredIn(found.tree, rest);
  for (const file of rest) {
    if (ignored.has(file)) attempt(file, () => { copy(file); copied.push(file); });
    else unignored(file);
  }
  return { copied, left, failed, none: false };
}

function main(args) {
  if (args.length !== 1) throw new Error('usage: worktree-files.mjs <worktree>');
  // <project>/, this file being <project>/.claude/agent-kit/adapters/vibe/worktree-files.mjs.
  const project = fileURLToPath(new URL('../../../../', import.meta.url));
  const { copied, left, failed, none } = copyLocal(project, resolve(args[0]));
  if (none) return console.log(`No ${LIST}: nothing to copy.`);
  const show = (list, line) => {
    for (const item of list.slice(0, SHOWN)) console.log(line(item));
    if (list.length > SHOWN) console.log(`  and ${list.length - SHOWN} more`);
  };
  // What went wrong comes first, and fails the command.
  show(failed, ({ file, why }) => `failed ${file}: ${why}`);
  if (failed.length) process.exitCode = 1;
  console.log(`${copied.length} local file(s) copied from ${LIST}.`);
  show(copied, (file) => `  ${file}`);
  show(left, ({ file, why }) => `left ${file}: ${why}`);
}

try { main(process.argv.slice(2)); } catch (error) {
  console.error(`worktree-files: ${error.message}`);
  process.exitCode = 1;
}
