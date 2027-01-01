// The git and gh guard, two rules. In every session, a commit, merge, push or gh write that agent-gh.mjs can run must go
// through it, so that it shows as the agents' GitHub App (the script itself falls back to the user's account without the app).
// And subagents may not write with git or gh beyond a short list, the lead-only scripts included (the kit's clean-up and
// screenshot publisher, and the project's), which write to git or GitHub themselves. A tool adapter calls `configure` once, then `refusal` for each command. Tested by `npm test`.
// It reads the command text to catch mistakes. It is not a sandbox: a script, an alias, a variable holding the command,
// `curl` on the GitHub API or an edit of this file all get past it. So does another script named agent-gh.mjs.
// A lead-only script is only seen run by npm, `node --run`, node or its own name: pnpm, yarn, bun, npx and other
// runners or interpreters get past.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { enter, KEYWORDS, name, parse, WRAPPERS } from './shell.mjs';

const MARKER = '<!-- agent -->';
const WRAPPER = 'agent-gh.mjs'; // runs a git or gh command as the agents' GitHub App
const APP_WRITES = ['commit', 'merge', 'push']; // the git writes that carry an author or a login
const COMMENTERS = ['implementer', 'code-reviewer', 'consistency-reviewer'];
// The kit's own lead-only scripts, whatever the project lists: the clean-up, which deletes branches, folders and screenshot
// refs (agent-cleanup.mjs), and the screenshot publisher, which has no dry run (agent-screenshots.mjs).
const KIT_SCRIPTS = [{ file: 'agent-cleanup.mjs', name: "the lead's clean-up" },
  { file: 'agent-screenshots.mjs', name: "the lead's screenshot publisher", noDryRun: true }];
const UNREADABLE = 'the command cannot be read';
const UNREADABLE_HINT = 'Simplify its quoting, or pass the text with --body-file - (git commit: -F -) and a quoted heredoc.';

let AS_APP; // how an agent is told to run the wrapper, e.g. `node .claude/agent-gh.mjs`
let LEAD_ONLY; // the project's scripts that write to GitHub from inside: a subagent may only --dry-run them
let RULES;
let MAIN_RULE;

/** `config`: see config.mjs. `asApp` and `script`: the wrapper's usual command and its full path. `tool`: the agent tool's name. */
export function configure({ config, asApp, script, tool }) {
  AS_APP = asApp;
  LEAD_ONLY = [...KIT_SCRIPTS, ...config.leadOnlyScripts.map((s) => ({ npm: s.npmScript, file: name(s.file), name: s.name ?? s.npmScript }))];
  RULES = {
    implementer: `You may: git switch <branch the lead created>, add, commit, merge origin/<base>, push [-u] origin <that branch>, and gh pr comment (body starting "${MARKER}"). Commit, merge, push and comment as the app: ${AS_APP} <git|gh> ... The lead does the rest: report what is needed.`,
    reviewer: `You may only read, and post your report with ${AS_APP} gh pr comment <number> --body-file - (first line "${MARKER}").`,
    other: 'You may only read: the lead does every git and gh write.',
  };
  // The refusal has to be enough to get unblocked, from any tree: hence the script's full path.
  MAIN_RULE = `In every ${tool} session, a commit, merge, push or gh write runs as the agents' GitHub App: put ${AS_APP} in front (${AS_APP} git push ..., ${AS_APP} gh pr merge ...), or in a tree without the script, node "${script.replaceAll('\\', '/')}". Only -C <dir> may come between git and its subcommand, and gh takes its area first (gh pr close 7 -R owner/repo). If GitHub refuses the app a permission, the user runs the command, outside ${tool}. The script uses the user's account by itself, and says so, when the app is unavailable.`;
}

const leadOnly = (entry) => `${entry.name} is run by the lead ${entry.noDryRun ? 'only' : '(only --dry-run is open to you, after -- with npm)'}`;

// ---- Git state ---------------------------------------------------------------------------------------------------

const real = (p) => { try { return realpathSync.native(p).toLowerCase(); } catch { return resolve(p).toLowerCase(); } };
function git(dir, ...args) {
  try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}
/** The tree a command runs in, and the branches no subagent may write to: the main tree's one (the base), master, main and the remote's default. */
function repository(dir) {
  const top = git(dir, 'rev-parse', '--show-toplevel');
  if (!top) return null;
  const [main] = (git(dir, 'worktree', 'list', '--porcelain') ?? '').split(/\r?\n\r?\n/);
  const protectedBranches = new Set(['master', 'main']);
  const base = /^branch refs\/heads\/(.+)$/m.exec(main)?.[1];
  if (base) protectedBranches.add(base.trim());
  const remote = git(dir, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  if (remote) protectedBranches.add(remote.replace(/^origin\//, ''));
  return {
    mainTree: real(top) === real(/^worktree (.+)$/m.exec(main)?.[1].trim() ?? top),
    branch: git(dir, 'branch', '--show-current') || null,
    protected: protectedBranches,
  };
}

// ---- git ---------------------------------------------------------------------------------------------------------

const READS = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'rev-list', 'merge-base', 'merge-tree', 'ls-files', 'ls-tree', 'ls-remote',
  'cat-file', 'blame', 'grep', 'describe', 'shortlog', 'for-each-ref', 'show-ref', 'name-rev', 'check-ignore', 'check-attr', 'diff-tree',
  'diff-index', 'diff-files', 'range-diff', 'cherry', 'show-branch', 'var', 'version', 'help', 'whatchanged', 'count-objects']);
export const positionals = (args, valued = []) => args.filter((a, n) => !a.startsWith('-') && !valued.includes(args[n - 1]));

/** Whether a git command only reads. */
export function reads(sub, args) {
  const words = positionals(args);
  const listing = (values, input = args) => input.some((a) => a === '-l' || a === '--list') || positionals(input, values).length === 0;
  const onlyFlags = (allowed, input = args) => input.every((a) => !a.startsWith('-') || allowed.test(a));
  if (READS.has(sub)) return true;
  if (sub === 'fetch') return words.every((w) => !w.includes(':'));
  if (sub === 'branch') {
    // These options consume a separate value, even when it starts with '-'. Filters also force list mode;
    // `--color` only takes an attached value.
    const filters = new Set(['--contains', '--no-contains', '--merged', '--no-merged', '--points-at']);
    const valued = new Set([...filters, '--sort', '--format']);
    const options = [];
    const branchPositionals = [];
    for (let n = 0; n < args.length; n++) {
      const arg = args[n];
      if (valued.has(arg)) {
        options.push(arg);
        if (n + 1 < args.length) n++; // The value is neither an option nor a positional.
      } else if (arg.startsWith('-')) {
        const combined = /^-([arvl]{2,})$/.exec(arg);
        if (combined) options.push(...[...combined[1]].map((flag) => `-${flag}`));
        else options.push(arg);
      } else branchPositionals.push(arg);
    }
    return onlyFlags(/^(-a|-r|-v|-vv|-l|--all|--remotes|--list|--verbose|--show-current|--no-color|--color(=.*)?|--(no-)?contains|--(no-)?merged|--points-at|--sort(=.*)?|--format(=.*)?)$/, options)
      && (options.includes('-l') || options.includes('--list') || options.some((option) => filters.has(option)) || branchPositionals.length === 0);
  }
  if (sub === 'tag') return onlyFlags(/^(-l|-n\d*|--list|--contains|--merged|--points-at|--sort(=.*)?|--format(=.*)?)$/)
    && listing(['--contains', '--merged', '--points-at', '--sort', '--format']);
  if (sub === 'remote') return words.length === 0 || words[0] === 'show' || words[0] === 'get-url';
  if (sub === 'config') {
    if (args.some((a) => /^(--add|--unset.*|--replace-all|--rename-section|--remove-section|--edit|-e)$/.test(a))) return false;
    if (args.some((a) => /^(--get.*|--list|-l)$/.test(a)) || words[0] === 'get' || words[0] === 'list') return true;
    return words.length === 1;
  }
  if (sub === 'worktree') return words[0] === 'list';
  if (sub === 'notes') return [undefined, 'list', 'show'].includes(positionals(args, ['--ref'])[0]);
  if (sub === 'stash') return words[0] === 'list' || words[0] === 'show';
  if (sub === 'reflog') return words[0] !== 'expire' && words[0] !== 'delete';
  if (sub === 'symbolic-ref') return words.length <= 1 && !args.includes('-d') && !args.includes('--delete');
  if (sub === 'submodule') return words[0] === 'status';
  return false;
}

// The subagent archive exception is deliberately narrower than the shell reader. The reader does not retain whether
// a metacharacter was quoted, so this accepts only plain literal words; anything else follows the existing refusal path.
// This is an argument check, not a general shell parser.
const ARCHIVE_SHELL = new Set(['$', '`', '*', '?', '[', ']', '{', '}', '<', '>', '&', '|', '(', ')', ';', '!']);
// A tilde is dynamic only at the start of a word; elsewhere it is literal, as in HEAD~1.
const literalArchiveWord = (word) => !!word && !word.startsWith('~');
const literalArchivePath = (word) => literalArchiveWord(word) && !word.startsWith('-');

/** Whether one parsed command is the sole direct, literal Git Bash archive read allowed to a subagent. */
function literalArchive(cmd, text) {
  // parse() treats CR as whitespace, while Git Bash removes it before argv; never trust words after a raw CR.
  if (text.includes('\r') || cmd.scope.length || cmd.heredocs.length || cmd.redirects.length || [...text].some((c) => ARCHIVE_SHELL.has(c))) return false;
  const words = cmd.words;
  let n = 0;
  if (words[n++] !== 'git') return false;
  if (words[n] === '-C') {
    if (!literalArchiveWord(words[n + 1]) || words[n + 1].startsWith('-')) return false;
    n += 2;
  }
  if (words[n++] !== 'archive') return false;
  const args = words.slice(n);
  if (args.length === 1 && (args[0] === '-l' || args[0] === '--list')) return true;

  let revision = false;
  let format = false;
  let paths = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (paths) {
      // Option-like pathspecs stay refused rather than being reinterpreted by this narrow exception.
      if (!literalArchivePath(arg)) return false;
    } else if (arg === '--') {
      if (!revision) return false;
      paths = true;
    } else if (arg === '--format') {
      if (format || args[i + 1] !== 'tar') return false;
      format = true;
      i++;
    } else if (arg === '--format=tar') {
      if (format) return false;
      format = true;
    } else {
      if (arg.startsWith('-') || !literalArchiveWord(arg) || revision || /\s/.test(arg)) return false;
      revision = true;
    }
  }
  return revision;
}

/** The few writes of the implementer: on its branch, in its worktree. Returns why not, or null. */
function implementerWrite(sub, args, state, elsewhere) {
  if (!['add', 'rm', 'mv', 'restore', 'commit', 'push', 'merge', 'switch', 'checkout'].includes(sub)) return `git ${sub} is not allowed`;
  const repo = state.dir && !elsewhere ? repository(state.dir) : null;
  if (!repo) return `cannot tell which tree git ${sub} would write to: run it plainly in your worktree`;
  if (repo.mainTree) return `git ${sub} would write to the main checkout: stay in your worktree`;
  const branch = state.branch ?? repo.branch;

  if (sub === 'switch' || sub === 'checkout') {
    if (sub === 'checkout' && (args.includes('--') || args.includes('--ours') || args.includes('--theirs'))) {
      return args.some((a) => /^-[bBf]|^--(force|orphan|detach)/.test(a)) ? 'git checkout may only restore files here' : null;
    }
    const [target, ...more] = positionals(args);
    if (!target || more.length || args.some((a) => a.startsWith('-') && !/^(-q|--quiet|--no-guess|--progress)$/.test(a))) {
      return `git ${sub} may only move to the branch the lead created (git switch <branch>); for files, git restore`;
    }
    if (repo.protected.has(target)) return `${target} is a base branch`;
    if (git(state.dir, 'rev-parse', '--verify', '--quiet', `refs/heads/${target}`) === null) return `${target} is not a local branch: the lead creates it; for files, git restore`;
    state.branch = target;
    return null;
  }
  if (!['commit', 'push', 'merge'].includes(sub)) return null;

  if (!branch) return `git ${sub} on a detached HEAD: git switch to the branch the lead created`;
  if (repo.protected.has(branch)) return `git ${sub} on the base branch ${branch}`;
  if (branch.startsWith('worktree-agent-')) return `git ${sub} on ${branch}: first git switch to the branch the lead created`;

  if (sub === 'commit') return args.some((a) => a.startsWith('--am')) ? 'git commit --amend rewrites history: add a new commit' : null;
  if (sub === 'merge') {
    if (args.some((a) => /^--(abort|continue|quit)$/.test(a))) return null;
    const refs = positionals(args, ['-m', '--message', '-F', '--file', '-X', '-s', '--strategy']);
    const base = (r) => repo.protected.has(r.replace(/^origin\//, ''));
    return refs.length && refs.every(base) ? null : 'git merge may only bring the base branch in (git merge origin/<base>)';
  }
  const flag = args.find((a) => a.startsWith('-') && !/^(-u|--set-upstream|-n|--dry-run|-q|--quiet|-v|--verbose|--progress|--porcelain)$/.test(a));
  if (flag) return `git push ${flag} is not allowed`;
  const [remote, refspec, ...more] = positionals(args);
  const own = [branch, `refs/heads/${branch}`];
  const [from, to = from === 'HEAD' ? branch : from] = (refspec ?? '').split(':');
  return remote === 'origin' && !more.length && [...own, 'HEAD'].includes(from) && own.includes(to)
    ? null : `only git push [-u] origin ${branch} is allowed`;
}

function judgeGit(args, type, state, asApp) {
  let dir = state.dir;
  let elsewhere = false;
  let n = 0;
  for (; args[n]?.startsWith('-'); n++) {
    if (args[n] === '-C') { dir = enter(dir, args[++n]); elsewhere ||= !dir; }
    else if (args[n] === '-c') { if (/^alias\./i.test(args[++n] ?? '') && type) return 'git -c alias.* is not allowed'; }
    else if (/^--(git-dir|work-tree|namespace)/.test(args[n])) { elsewhere = true; if (!args[n].includes('=')) n++; }
  }
  const sub = args[n];
  const rest = args.slice(n + 1);
  // The generic help exception must not bypass the subagent archive whitelist.
  const help = rest.includes('--help') && !(type && sub === 'archive');
  if (!sub || help || reads(sub, rest)) return null;
  const unwrapped = `git ${sub} must go through the agents' GitHub App: ${AS_APP} git ${sub} ...`;
  if (!type) return asApp || !APP_WRITES.includes(sub) ? null : unwrapped;
  if (type !== 'implementer') return `git ${sub} is a write`;
  const local = { dir, branch: state.branch };
  const reason = implementerWrite(sub, rest, local, elsewhere || state.elsewhere);
  state.branch = local.branch;
  if (reason || asApp || !APP_WRITES.includes(sub)) return reason;
  return unwrapped;
}

// ---- gh ----------------------------------------------------------------------------------------------------------

export const GH_READS = {
  pr: ['view', 'list', 'diff', 'checks', 'status'], issue: ['view', 'list', 'status'], repo: ['view', 'list'], run: ['view', 'list', 'watch'],
  workflow: ['view', 'list'], release: ['view', 'list'], label: ['list'], auth: ['status'],
};
/** Actions that change nothing on GitHub but are not in the reads above: left to the main session, without the script. */
export const GH_LOCAL = { pr: ['checkout'], repo: ['clone', 'set-default'], run: ['download'], release: ['download'] };

/** Whether `gh api` with these words writes: a method that is not GET, or fields without one. */
export function apiWrites(args) {
  let method = null;
  let fields = false;
  args.forEach((a, i) => {
    const m = /^(?:-X|--method)(?:=)?(.*)$/.exec(a);
    if (m) method = (m[1] || args[i + 1] || '').toUpperCase();
    if (/^(-f|-F|--field|--raw-field|--input)/.test(a)) fields = true;
  });
  return method ? method !== 'GET' : fields;
}

/** Why a subagent's `gh pr comment` is refused: it must carry the marker, or it would read as the user's own word. */
function judgeComment(args, cmd, state) {
  if (args.some((a) => /^(--edit-last|--delete-last|--create-if-none|--web|-w|--editor|-e|-R|--repo(=.*)?)$/.test(a))) return 'only a new comment on this repository is allowed';
  let body = null;
  for (let n = 0; n < args.length; n++) {
    const [, flag, attached] = /^(--body-file|--body|-F|-b)(?:=(.*))?$/s.exec(args[n]) ?? [];
    if (!flag) continue;
    const value = attached ?? args[++n] ?? '';
    if (flag === '--body' || flag === '-b') body = value;
    else if (value === '-') body = cmd.heredocs.at(-1) ?? null;
    else { try { body = readFileSync(enter(state.dir, value), 'utf8'); } catch { body = null; } }
  }
  return body?.replace(/^\uFEFF/, '').startsWith(MARKER) ? null
    : `the comment must start with the line ${MARKER}; pass it as ${AS_APP} gh pr comment <number> --body-file - <<'REPORT'`;
}

function judgeGh(args, type, cmd, state, asApp) {
  let n = 0;
  while (args[n]?.startsWith('-')) n += args[n] === '-R' || args[n] === '--repo' ? 2 : 1;
  const [area, ...rest] = args.slice(n);
  if (!area || args.includes('--help') || ['help', 'version', 'status', 'search'].includes(area) || (!type && asApp)) return null;
  if (area === 'api') {
    if (!apiWrites(rest)) return null;
    return type ? 'gh api may only read (GET)' : 'gh api with this method or these fields is a write';
  }
  const action = positionals(rest, ['-R', '--repo'])[0];
  if (GH_READS[area]?.includes(action)) return null;
  if (!type) {
    // Only the areas the script runs: elsewhere (gh auth, config, gist, secret...) there is no way through it to point to.
    const runs = area !== 'auth' && Object.hasOwn(GH_READS, area);
    return runs && action && !GH_LOCAL[area]?.includes(action) ? `gh ${area} ${action} is a write` : null;
  }
  if (area === 'pr' && action === 'comment' && COMMENTERS.includes(type)) {
    const reason = judgeComment(args.slice(args.indexOf('comment') + 1), cmd, state);
    if (reason || asApp) return reason;
    return `gh pr comment must go through the agents' GitHub App: ${AS_APP} gh pr comment <number> --body-file - <<'REPORT'`;
  }
  return `gh ${area}${action ? ` ${action}` : ''} is a write`;
}

// ---- Commands ----------------------------------------------------------------------------------------------------

/** Variables that point git at another tree than the one the command runs in. */
const GIT_REDIRECT = /^(GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)\+?=|\$?env:GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)\b)/i;
/** `asApp`: these words follow the wrapper, so git and gh run as the agents' GitHub App. */
function judgeWords(words, cmd, type, state, ps, asApp = false) {
  let n = 0;
  if (words.some((w) => GIT_REDIRECT.test(w))) state.elsewhere = true;
  for (;;) {
    const w = words[n];
    if (w === undefined) return null;
    if (/^[A-Za-z_]\w*\+?=/.test(w) || KEYWORDS.has(w)) n++;
    else if (ps && w.startsWith('$') && words[n + 1] === '=') n += 2;
    else if (Object.hasOwn(WRAPPERS, name(w))) {
      const wrapper = name(w);
      for (n++; /^(-|\d+(\.\d+)?[smhd]?$|\{\}$)/.test(words[n] ?? ''); n++) {
        const option = words[n];
        if (/^(-C|-D|--chdir)/.test(option) && (wrapper === 'env' || wrapper === 'sudo')) state.elsewhere = true;
        if (wrapper === 'env' && /^(-S|--split-string)/.test(option)) return judge(option.replace(/^(-S|--split-string=?)/, '') || words[n + 1] || '', type, state, ps);
        if (WRAPPERS[wrapper]?.test(option)) n++;
      }
      // watch hands its words to a shell.
      if (wrapper === 'watch') return judge(words.slice(n).join(' '), type, state, ps);
    }
    else break;
  }
  const program = name(words[n]);
  const args = words.slice(n + 1);
  const inner = (text, inPs = ps) => judge(text, type, state, inPs);

  // The wrapper is only a prefix: what follows it is judged as the git or gh command it runs.
  const script = program === WRAPPER ? n : ['node', 'nodejs'].includes(program) ? words.findIndex((w, i) => i > n && name(w) === WRAPPER) : -1;
  if (script >= 0) {
    const [ran] = words.slice(script + 1);
    if (ran === undefined || ran === 'whoami') return null;
    if (ran === 'git' || ran === 'gh') return judgeWords(words.slice(script + 1), cmd, type, state, ps, true);
    return type ? `a subagent runs only git, gh or whoami through ${WRAPPER}: filing an issue in another project (file-issue) is the lead's` : null;
  }
  if (program === 'git') return judgeGit(args, type, state, asApp);
  // A lead-only script writes to GitHub from inside, so it is refused by name. npm hands a script only what follows `--`.
  // A --run after the name of a script without a dry run is that script's, not node's.
  const own = args.findIndex((a) => LEAD_ONLY.some((e) => e.noDryRun && name(a) === e.file));
  if (type && (program === 'npm' || (['node', 'nodejs'].includes(program) && args.slice(0, own < 0 ? args.length : own).includes('--run')))) {
    const entry = LEAD_ONLY.find((e) => args.includes(e.npm));
    if (!entry) return null;
    const passed = args.includes('--') ? args.slice(args.indexOf('--') + 1) : [];
    return passed.includes('--dry-run') ? null : leadOnly(entry);
  }
  for (const entry of type ? LEAD_ONLY : []) {
    let at = program === entry.file ? n : ['node', 'nodejs'].includes(program) ? words.findIndex((w, i) => i > n && name(w) === entry.file) : -1;
    // `node --check` runs nothing. For a script without a dry run, only a --check before its name is node's own.
    if (at > n && words.slice(n + 1, entry.noDryRun ? at : undefined).some((a) => a === '--check' || a === '-c')) at = -1;
    if (at >= 0) return !entry.noDryRun && words.slice(at + 1).includes('--dry-run') ? null : leadOnly(entry);
  }
  if (program === 'gh') return judgeGh(args, type, cmd, state, asApp);
  if (['cd', 'pushd', 'chdir', 'set-location', 'sl', 'push-location'].includes(program)) {
    state.dir = enter(state.dir, positionals(args)[0]);
    return null;
  }
  if (['bash', 'sh', 'zsh', 'dash'].includes(program)) {
    const c = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    for (const text of c >= 0 ? [args[c + 1] ?? ''] : cmd.heredocs) { const reason = inner(text, false); if (reason) return reason; }
    return null;
  }
  if (program === 'powershell' || program === 'pwsh') {
    if (args.some((a) => /^-e(nc|ncodedcommand)?$/i.test(a))) return 'an encoded command cannot be read';
    const c = args.findIndex((a) => /^-c(ommand)?$/i.test(a));
    return c >= 0 ? inner(args.slice(c + 1).join(' '), true) : null;
  }
  if (program === 'cmd') {
    const c = args.findIndex((a) => /^\/{1,2}[ck]$/i.test(a));
    return c >= 0 ? inner(args.slice(c + 1).join(' ')) : null;
  }
  if (['eval', 'iex', 'invoke-expression'].includes(program)) return inner(args.join(' '));
  if (program === 'start-process') return args.some((a) => /\b(git|gh)\b/i.test(a)) ? 'run git and gh directly, not through Start-Process' : null;
  if (program === 'find') {
    const e = args.findIndex((a) => a === '-exec' || a === '-execdir');
    return e >= 0 ? judgeWords(args.slice(e + 1), cmd, type, state, ps) : null;
  }
  return null;
}

/** Why a subagent of this type, or the main session (type null), may not run this command, or null. */
function judge(text, type, state, ps, outermost = false) {
  let commands;
  try {
    commands = parse(text, ps);
  } catch (error) {
    const scripts = LEAD_ONLY.flatMap((e) => [e.npm, e.file.replace(/\.[cm]?js$/, '')]).filter(Boolean).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const writes = type ? new RegExp(['\\b(git|gh)\\b', ...scripts].join('|'), 'i') : /\bgh\b|\bgit\b[\s\S]*\b(commit|merge|push)\b/i;
    return writes.test(text) ? `${UNREADABLE} (${error.message})` : null;
  }
  // Nested shells and wrappers re-enter the judge without this flag, so they cannot inherit the archive exception.
  if (outermost && type && !ps && commands.length === 1 && literalArchive(commands[0], text)) return null;
  for (const cmd of commands) {
    const reason = judgeWords(cmd.words, cmd, type, state, ps);
    if (reason) return reason;
  }
  return null;
}

/** The text that refuses this command (`type`: the subagent's, null for the main session), or null to let it run. */
export function refusal({ command, type, cwd, ps }) {
  const reason = judge(command, type, { dir: cwd, branch: null }, ps, true);
  if (!reason) return null;
  const rules = type === 'implementer' ? RULES.implementer : COMMENTERS.includes(type) ? RULES.reviewer : RULES.other;
  const advice = reason.startsWith(UNREADABLE) ? `${UNREADABLE_HINT} ${MAIN_RULE}` : MAIN_RULE;
  return type ? `Blocked for subagent ${type}: ${reason}. ${rules}` : `Blocked: ${reason}. ${advice}`;
}
