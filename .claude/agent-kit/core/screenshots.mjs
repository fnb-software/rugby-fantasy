// Publishes images for a pull request's comments (agent-screenshots.mjs), without putting them in any clone: one hidden
// ref per open pull request, `refs/screenshots/pr-<number>`, each publication a commit on the one before, so that the
// links given earlier keep working. The clean-up (cleanup.mjs) deletes the ref later. The whole batch is validated before
// anything is written or pushed, and the bytes pushed are the ones validated. It touches no working tree, index, branch or
// local ref. It cannot tell whether an image shows an account, a secret or private data. Tested by `npm test`.
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { canonical, reason, worktrees } from './cleanup.mjs';

const MAX_BYTES = 5 * 1024 * 1024;
/** A destination name, which goes into a URL and Markdown as it is. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const TYPES = [
  { extensions: ['png'], is: (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  { extensions: ['jpg', 'jpeg'], is: (b) => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) },
  { extensions: ['gif'], is: (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) },
  { extensions: ['webp'], is: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
];

/** What git prints, as bytes, or a throw. */
function git(dir, args, input) {
  const done = spawnSync('git', ['-C', dir, ...args], { input, timeout: 120_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (done.status !== 0) throw new Error(`git ${args[0]}: ${done.stderr?.toString().trim() || done.error?.message || `exit ${done.status}`}`);
  return done.stdout;
}
const text = (dir, args, input) => git(dir, args, input).toString().trim();

/** The bytes of the image at `path`, if it is a plain file of a worktree reached through no link; else a throw. */
function read(path, trees) {
  // From the file up to the worktree that holds it, no step may be a link: what is read is then inside that worktree.
  for (let at = path; ; at = dirname(at)) {
    const found = lstatSync(at);
    if (found.isSymbolicLink()) throw new Error(`${at} is a link`);
    if (at === path && !found.isFile()) throw new Error(`${path} is not a regular file`);
    if (at === path && found.size > MAX_BYTES) throw new Error(`${path} is over 5 MiB`);
    if (at !== path && trees.has(canonical(at))) break;
    if (dirname(at) === at) throw new Error(`${path} is not inside a worktree of this project`);
  }
  const bytes = readFileSync(path);
  if (bytes.length > MAX_BYTES) throw new Error(`${path} is over 5 MiB`);
  return bytes;
}

/** `{ name, bytes }` of each image, or a throw for the first that may not be published. */
function images(root, cwd, files) {
  const trees = new Set(worktrees(root).map((w) => canonical(w.path)));
  const names = new Set();
  return files.map((file) => {
    const path = resolve(cwd, file);
    const name = basename(path);
    if (!NAME.test(name)) throw new Error(`${name}: a name may hold only letters, digits, ".", "_" and "-", start with a letter or digit, and be at most 100 long`);
    if (names.has(name.toLowerCase())) throw new Error(`two images are named ${name}`);
    names.add(name.toLowerCase());
    const bytes = read(path, trees);
    const type = TYPES.find((t) => t.is(bytes));
    if (!type) throw new Error(`${file} is not a PNG, JPEG, GIF or WebP image`);
    if (!type.extensions.includes(name.slice(name.lastIndexOf('.') + 1).toLowerCase())) throw new Error(`${file} should have the extension .${type.extensions[0]}, after its content`);
    return { name, bytes };
  });
}

/** Throws unless `number` is an open pull request of `repo`, which is not a fork. */
function openPullRequest(repo, gh, number) {
  const ask = (args) => JSON.parse(gh(args));
  if (ask(['repo', 'view', repo, '--json', 'isFork'])?.isFork !== false) throw new Error('origin is a fork, or it cannot be told');
  const pr = ask(['pr', 'view', String(number), '-R', repo, '--json', 'number,state']);
  if (pr?.number !== number || pr.state !== 'OPEN') throw new Error(`#${number} is not an open pull request of ${repo}`);
}

/**
 * `root`: the project's folder. `cwd`: what relative paths are read from. `args`: the pull request's number, then the
 * images. `repo`, `noRepo`, `noPush`, `gh`: as for `cleanup`. `commit(words)` runs `git commit-tree` with them and
 * `push(words)` runs `git push`, both as the app, and return `{ status, stdout, stderr }`. Returns the Markdown of each
 * image, or throws having published nothing, unless the error says `unknown`: the push may then have gone through.
 */
export function publish({ root, cwd, args, repo, noRepo = '', noPush = null, gh, commit, push }) {
  const [given = '', ...files] = args;
  const number = Number(given);
  if (!/^[1-9]\d*$/.test(given) || !Number.isSafeInteger(number) || !files.length) {
    throw new Error('usage: agent-screenshots.mjs <pull request number> <image>...');
  }
  if (!repo) throw new Error(noRepo);
  if (noPush) throw new Error(noPush);
  openPullRequest(repo, gh, number);
  const batch = images(root, cwd, files);

  const ref = `refs/screenshots/pr-${number}`;
  // The pattern matches the end of a name too.
  const old = text(root, ['ls-remote', '--refs', 'origin', ref]).split(/\r?\n/).map((line) => line.split('\t')).find((f) => f[1] === ref)?.[0] ?? null;
  let entries = Buffer.alloc(0);
  if (old) {
    // The commit's objects, to build on it. The empty --refmap keeps any configured refspec from making a local ref.
    git(root, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--refmap=', 'origin', ref]);
    entries = git(root, ['ls-tree', '--full-tree', '-z', old]); // all of it, wherever in the repository the project is
    const there = new Set(entries.toString().split('\0').filter(Boolean).map((e) => e.slice(e.indexOf('\t') + 1).toLowerCase()));
    const taken = batch.find((image) => there.has(image.name.toLowerCase()));
    if (taken) throw new Error(`${ref} already has an image named ${taken.name}`);
  }
  const added = batch.map(({ name, bytes }) => Buffer.from(`100644 blob ${text(root, ['hash-object', '-w', '--no-filters', '--stdin'], bytes)}\t${name}\0`));
  const tree = text(root, ['mktree', '-z'], Buffer.concat([entries, ...added]));
  const made = commit([tree, ...(old ? ['-p', old] : []), '-m', `Screenshots for pull request #${number}`]);
  const sha = made.stdout.trim();
  if (made.status !== 0 || !/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`the commit could not be made: ${reason(made.stderr)}`);
  // The lease: only if origin still has what was read, or still nothing. The commit being its child, it is a fast-forward.
  const sent = push(['--porcelain', '--no-follow-tags', `--force-with-lease=${ref}:${old ?? ''}`, 'origin', `${sha}:${ref}`]);
  const markdown = batch.map(({ name }) => `![${name}](https://github.com/${repo}/blob/${sha}/${name}?raw=true)`);
  if (sent.status === 0) return markdown;
  // Only a `!` line says origin did not take it, and not that of a report that never came.
  const refused = sent.stdout.split(/\r?\n/).find((line) => line.startsWith('!') && !line.includes('[remote failure]'))?.split('\t')[2];
  if (refused) throw new Error(`origin refused the push: ${refused}. If ${ref} moved meanwhile, run it again`);
  throw Object.assign(new Error([`whether the images were published is unknown (${reason(sent.stderr)}). They were if \`git ls-remote origin ${ref}\` shows ${sha}, and their Markdown is then:`,
    ...markdown].join('\n')), { unknown: true });
}
