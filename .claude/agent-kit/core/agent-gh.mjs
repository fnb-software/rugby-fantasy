// Runs an agent's git or gh write as the project's GitHub App, so that GitHub tells agents from the user and notifies the
// user. The project runs it through its own copy of the entry file, e.g. `node .claude/agent-gh.mjs`:
//   agent-gh.mjs gh <pr|issue|api|label|...> ...          gh with an installation token of the app
//   agent-gh.mjs git [-C <dir>] <commit|merge|push> ...   commits signed by the app's bot, pushes with its token
//   agent-gh.mjs file-issue <owner>/<repo> --title <t> --body-file <file|->   the one write in another project: a new issue
//   agent-gh.mjs whoami                                   who git and gh above would act as
// The app is `githubApp` in the project config. Its `app-id.txt` and `private-key.pem` are in ~/.config/<app> (or the
// folder in <APP>_DIR, the name in capitals with `_` for `-`), outside the repository, as is the cache of the hour-long
// token. Without them, or when GitHub gives no token, or with no app set, the command runs as the user's own account and
// says so on stderr. A push to an SSH `origin` goes over HTTPS, so that it uses the token. An SSH `origin` may name a host
// alias: it counts as GitHub only when `ssh -G` (the `ssh` on PATH, with its usual config) resolves it to github.com, and
// not when there is no `ssh` or no such alias. The user's `gh` login and git
// config are never changed. No command prints the key or a token. A broken project config stops the command.
// `file-issue` labels the issue `from-another-project` (creating the label there when missing) and writes above the text
// which repository and kit version it comes from. Its token is another one, for that repository, to write issues only.
// The git guard (git-rules.mjs) judges what follows this script as the git or gh command it is.
import { spawnSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';

// Beside the entry file: <project>/.claude/agent-kit.json, this file being <project>/.claude/agent-kit/core/agent-gh.mjs.
const CONFIG = fileURLToPath(new URL('../../agent-kit.json', import.meta.url));
// Only what a lead or a subagent writes with: `gh auth`, an alias or an extension could print the token or hand it on.
const GH_AREAS = ['pr', 'issue', 'api', 'label', 'repo', 'run', 'workflow', 'release', 'search'];
const GIT_WRITES = ['commit', 'merge', 'push'];
// GitHub's own names. Any other host is GitHub only when it is an SSH alias that leads to one of the first two.
const GITHUB_HOSTS = ['github.com', 'ssh.github.com', 'www.github.com'];
const PROJECT = fileURLToPath(new URL('../../../', import.meta.url));
const VERSION = new URL('../version.json', import.meta.url); // written by sync beside this folder
const FOREIGN_LABEL = 'from-another-project';
/** Tells such an issue apart even where the label could not be set. The lead's text holds the same line. */
const FOREIGN_MARK = '<!-- agent-kit: filed from another project -->';

function stop(message) {
  process.stderr.write(`agent-gh: ${message}\n`);
  process.exit(1);
}

async function call(path, auth, method = 'GET', body) {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${auth}`, Accept: 'application/vnd.github+json', 'User-Agent': 'agent-gh', 'X-GitHub-Api-Version': '2022-11-28' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}: ${data.message}`);
  return data;
}

/** Whether SSH to this host reaches GitHub: by its name, or by what the user's SSH config makes of an alias. */
function sshToGithub(user, host, port) {
  if (GITHUB_HOSTS.includes(host.toLowerCase())) return true;
  // Nothing that `ssh` would read as an option, or its config hand to a shell.
  if (![host, user ?? 'git'].every((word) => /^\w[\w.+-]*$/.test(word))) return false;
  const args = ['-G', ...(port ? ['-p', port] : []), '--', user ? `${user}@${host}` : host];
  const { status, stdout } = spawnSync('ssh', args, { encoding: 'utf8', timeout: 10000 });
  return status === 0 && /^hostname (ssh\.)?github\.com\r?$/im.test(stdout);
}

/** `{ owner, repo, ssh }` of the address of a GitHub repository, or null. `ssh`: of an SSH one, what precedes the owner. */
function github(url) {
  const web = /^(?:https?|git):\/\/(?:[^/?#]*@)?([^/?#@:]+)(?::\d+)?\//i.exec(url);
  // `ssh://[user@]host[:port]/path`, or `[user@]host:path` (a single letter is a Windows drive).
  const ssh = /^(?:ssh|git\+ssh|ssh\+git):\/\/(?:([^/@]*)@)?([^/@:]+)(?::(\d+))?\//i.exec(url)
    ?? (url.includes('://') ? null : /^(?:([^/@:]+)@)?([^/@:]{2,}):\/?/.exec(url));
  const found = web ?? ssh;
  const [, owner, repo] = (found && /^([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.slice(found[0].length))) ?? [];
  if (!repo) return null;
  if (web) return GITHUB_HOSTS.includes(web[1].toLowerCase()) ? { owner, repo } : null;
  return sshToGithub(ssh[1], ssh[2], ssh[3]) ? { owner, repo, ssh: ssh[0] } : null;
}

/** What `git remote get-url <flags> origin` says in a folder, a line each. */
function originUrls(dir, flags = [], env = process.env) {
  const { stdout } = spawnSync('git', ['-C', dir, 'remote', 'get-url', ...flags, 'origin'], { encoding: 'utf8', env });
  return stdout?.split(/\r?\n/).filter(Boolean) ?? [];
}

/** `[owner, repo]` of the `origin` of a folder, or an empty list. */
function origin(dir) {
  const found = github(originUrls(dir)[0] ?? '');
  return found ? [found.owner, found.repo] : [];
}

/** The app's `{ token, name, email }` for the repository of `dir`, from the cache while the token has more than five
 * minutes left. With `other` (`[owner, repo]`), only a `{ token }` to write issues there, not cached. */
async function app(dir, other) {
  if (!APP) throw new Error(`no githubApp is set in ${CONFIG}`);
  const DIR = process.env[`${APP.toUpperCase().replaceAll('-', '_')}_DIR`] || join(homedir(), '.config', APP);
  const CACHE = join(DIR, 'cache.json');
  const missing = ['app-id.txt', 'private-key.pem'].filter((f) => !existsSync(join(DIR, f)));
  if (missing.length) throw new Error(`${missing.join(' and ')} missing from ${DIR}`);
  const appId = readFileSync(join(DIR, 'app-id.txt'), 'utf8').trim();
  const [owner, repo] = other ?? origin(dir);
  if (!repo) throw new Error('origin is not a github.com repository, nor an SSH host alias that `ssh -G` resolves to github.com');

  let cached = null;
  try { cached = JSON.parse(readFileSync(CACHE, 'utf8')); } catch { /* none yet */ }
  if (!other && cached?.appId === appId && cached.repo === `${owner}/${repo}` && Date.parse(cached.expires) - Date.now() > 5 * 60_000) return cached;

  const now = Math.floor(Date.now() / 1000);
  const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: now - 60, exp: now + 540, iss: appId })}`;
  const jwt = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(readFileSync(join(DIR, 'private-key.pem'), 'utf8'), 'base64url')}`;

  const installation = await call(`/repos/${owner}/${repo}/installation`, jwt);
  const grant = { repositories: [repo], ...(other && { permissions: { issues: 'write' } }) };
  const { token, expires_at: expires } = await call(`/app/installations/${installation.id}/access_tokens`, jwt, 'POST', grant);
  if (other) return { token };
  const name = `${installation.app_slug}[bot]`;
  const { id } = await call(`/users/${encodeURIComponent(name)}`, token);
  const found = { appId, repo: `${owner}/${repo}`, token, expires, name, email: `${id}+${name}@users.noreply.github.com` };
  try {
    writeFileSync(`${CACHE}.${process.pid}`, JSON.stringify(found), { mode: 0o600 });
    renameSync(`${CACHE}.${process.pid}`, CACHE);
  } catch { /* the next command mints another */ }
  return found;
}

let APP;
try {
  APP = loadConfig(CONFIG).githubApp;
} catch (error) {
  stop(`${error.message} (${CONFIG})`);
}

const unavailable = (error) => process.stderr.write(`agent-gh: the GitHub App is unavailable (${error.message}). Acting as the user's own account: keep the <!-- agent --> marker and say so in your report.\n`);

/** Files a new issue in another project's repository, labelled and saying where it comes from. */
async function fileIssue(words) {
  const usage = 'usage: agent-gh.mjs file-issue <owner>/<repo> --title <title> --body-file <file|-> (or --body <text>)';
  const [target = '', ...options] = words;
  if (!/^[\w.-]+\/[\w.-]+$/.test(target)) stop(usage);
  let title;
  let body;
  for (let n = 0; n < options.length; n += 2) {
    const [flag, value] = [options[n], options[n + 1]];
    if (value === undefined) stop(usage);
    if (flag === '--title') title = value;
    else if (flag === '--body') body = value;
    else if (flag === '--body-file') body = readFileSync(value === '-' ? 0 : value, 'utf8');
    else stop(usage);
  }
  if (!title?.trim() || body === undefined) stop(usage);
  const from = origin(PROJECT).join('/');
  if (from.toLowerCase() === target.toLowerCase()) stop(`${target} is this project's own repository: use gh issue create`);
  const { version } = JSON.parse(readFileSync(VERSION, 'utf8'));
  const text = ['<!-- agent -->', FOREIGN_MARK, "Filed by an agent of another project. It is not this repository's own task.", '',
    `- From: ${from || 'a repository with no GitHub origin'}`, `- agent-kit: ${version}`, `- Platform: ${process.platform}, Node ${process.version}`, '',
    body.replace(/^\uFEFF?(<!-- agent -->\r?\n)?/, '')].join('\n');

  const env = { ...process.env };
  try {
    env.GH_TOKEN = (await app(PROJECT, target.split('/'))).token;
    delete env.GITHUB_TOKEN;
  } catch (error) {
    unavailable(error);
  }
  const post = (path, data) => spawnSync('gh', ['api', '--method', 'POST', `repos/${target}/${path}`, '--input', '-'], { encoding: 'utf8', env, input: JSON.stringify(data) });
  const label = post('labels', { name: FOREIGN_LABEL, color: 'BFDADC', description: "Filed by another project's agent: not read until you ask" });
  if (label.error) stop(`gh could not run: ${label.error.message}`);
  // It is usually there already.
  if (label.status !== 0 && !/already_exists|HTTP 422/.test(`${label.stdout}${label.stderr}`)) process.stderr.write(`agent-gh: the label ${FOREIGN_LABEL} could not be created: ${label.stderr.trim()}\n`);
  const issue = post('issues', { title, body: text, labels: [FOREIGN_LABEL] });
  if (issue.status !== 0) stop(`the issue was not filed in ${target}: ${issue.stderr?.trim() || issue.stdout?.trim()}`);
  let created = {};
  try { created = JSON.parse(issue.stdout); } catch { /* reported below */ }
  console.log(created.html_url ?? issue.stdout.trim());
  if (!created.labels?.some((l) => l.name === FOREIGN_LABEL)) process.stderr.write(`agent-gh: the issue was filed, but GitHub did not give it the label ${FOREIGN_LABEL}: say so in your report.\n`);
}

const [program, ...args] = process.argv.slice(2);
if (program === 'file-issue') {
  await fileIssue(args);
  process.exit(0);
}
let dir = '.';
let sub = null;
if (program === 'git') {
  let n = 0;
  for (; args[n] === '-C' && args[n + 1]; n += 2) dir = join(dir === '.' ? '' : dir, args[n + 1]);
  sub = args[n];
  if (!GIT_WRITES.includes(sub)) stop(`only git ${GIT_WRITES.join(', ')} go through this script: run the rest with plain git`);
} else if (program === 'gh') {
  if (!GH_AREAS.includes(args[0])) stop(`only gh ${GH_AREAS.join(', ')} go through this script: run the rest with plain gh`);
} else if (program !== 'whoami') {
  stop('usage: agent-gh.mjs <git|gh> <arguments> | file-issue <owner>/<repo> ... | whoami');
}

let bot = null;
try {
  bot = await app(dir);
} catch (error) {
  unavailable(error);
}
if (program === 'whoami') {
  console.log(bot ? bot.name : "the user's own account");
  process.exit(0);
}

const env = { ...process.env };
if (bot && program === 'gh') {
  env.GH_TOKEN = bot.token;
  delete env.GITHUB_TOKEN;
} else if (bot && sub === 'push') {
  // The token reaches git through the environment: an empty helper drops the user's, then one for github.com only.
  env.AGENT_GH_TOKEN = bot.token;
  env.GIT_TERMINAL_PROMPT = '0';
  // An SSH origin would be pushed to with the user's key, so it is rewritten to HTTPS, an alias of github.com included.
  const written = originUrls(dir, ['--push', '--all']).map((url) => github(url)?.ssh).filter(Boolean);
  const rewritten = new Set(['git@github.com:', 'ssh://git@github.com/', ...written]);
  const config = [['credential.helper', ''], ['credential.https://github.com.helper', ''],
    ['credential.https://github.com.helper', '!f() { test "$1" = get && printf \'username=x-access-token\\npassword=%s\\n\' "$AGENT_GH_TOKEN"; }; f'],
    ...[...rewritten].map((from) => ['url.https://github.com/.insteadOf', from])];
  const first = Number(env.GIT_CONFIG_COUNT) || 0;
  config.forEach(([key, value], i) => { env[`GIT_CONFIG_KEY_${first + i}`] = key; env[`GIT_CONFIG_VALUE_${first + i}`] = value; });
  env.GIT_CONFIG_COUNT = String(first + config.length);
  // Another form of SSH address, or the user's own URL rewrites, can still lead elsewhere.
  const to = originUrls(dir, ['--push', '--all'], env);
  if (!to.length || !to.every((url) => /^https:\/\/([^/@]*@)?github\.com\//.test(url))) {
    process.stderr.write("agent-gh: the GitHub App is unavailable for this push (origin is not reached over HTTPS), so git may use the user's own credentials: say so in your report.\n");
  }
} else if (bot) {
  // commit and merge run the repository's hooks, so they get the bot's name and no token.
  env.GIT_AUTHOR_NAME = env.GIT_COMMITTER_NAME = bot.name;
  env.GIT_AUTHOR_EMAIL = env.GIT_COMMITTER_EMAIL = bot.email;
}

const done = spawnSync(program, args, { stdio: 'inherit', env });
if (done.error) stop(`${program} could not run: ${done.error.message}`);
process.exitCode = done.status ?? 1;
