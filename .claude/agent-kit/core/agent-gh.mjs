// Runs an agent's git or gh write as the project's GitHub App, so that GitHub tells agents from the user and notifies the
// user. The project runs it through its own copy of the entry file, e.g. `node .claude/agent-gh.mjs`:
//   agent-gh.mjs gh <pr|issue|api|label|...> ...          gh with an installation token of the app
//   agent-gh.mjs git [-C <dir>] <commit|merge|push> ...   commits signed by the app's bot, pushes with its token
//   agent-gh.mjs whoami                                   who the two above would act as
// The app is `githubApp` in the project config. Its `app-id.txt` and `private-key.pem` are in ~/.config/<app> (or the
// folder in <APP>_DIR, the name in capitals with `_` for `-`), outside the repository, as is the cache of the hour-long
// token. Without them, or when GitHub gives no token, or with no app set, the command runs as the user's own account and
// says so on stderr. A push to an SSH `origin` goes over HTTPS, so that it uses the token. The user's `gh` login and git
// config are never changed. No command prints the key or a token. A broken project config stops the command.
// The git guard (git-rules.mjs) judges what follows this script as the git or gh command it is.
import { execFileSync, spawnSync } from 'node:child_process';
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

/** The app's `{ token, name, email }`, from the cache while the token has more than five minutes left. */
async function app(dir) {
  if (!APP) throw new Error(`no githubApp is set in ${CONFIG}`);
  const DIR = process.env[`${APP.toUpperCase().replaceAll('-', '_')}_DIR`] || join(homedir(), '.config', APP);
  const CACHE = join(DIR, 'cache.json');
  const missing = ['app-id.txt', 'private-key.pem'].filter((f) => !existsSync(join(DIR, f)));
  if (missing.length) throw new Error(`${missing.join(' and ')} missing from ${DIR}`);
  const appId = readFileSync(join(DIR, 'app-id.txt'), 'utf8').trim();
  const url = execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
  const [, owner, repo] = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url) ?? [];
  if (!repo) throw new Error('origin is not a github.com repository');

  let cached = null;
  try { cached = JSON.parse(readFileSync(CACHE, 'utf8')); } catch { /* none yet */ }
  if (cached?.appId === appId && cached.repo === `${owner}/${repo}` && Date.parse(cached.expires) - Date.now() > 5 * 60_000) return cached;

  const now = Math.floor(Date.now() / 1000);
  const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: now - 60, exp: now + 540, iss: appId })}`;
  const jwt = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(readFileSync(join(DIR, 'private-key.pem'), 'utf8'), 'base64url')}`;

  const installation = await call(`/repos/${owner}/${repo}/installation`, jwt);
  const { token, expires_at: expires } = await call(`/app/installations/${installation.id}/access_tokens`, jwt, 'POST', { repositories: [repo] });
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

const [program, ...args] = process.argv.slice(2);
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
  stop('usage: agent-gh.mjs <git|gh> <arguments> | whoami');
}

let bot = null;
try {
  bot = await app(dir);
} catch (error) {
  process.stderr.write(`agent-gh: the GitHub App is unavailable (${error.message}). Acting as the user's own account: keep the <!-- agent --> marker and say so in your report.\n`);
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
  // An SSH origin would be pushed to with the user's key, so it is rewritten to HTTPS.
  const config = [['credential.helper', ''], ['credential.https://github.com.helper', ''],
    ['credential.https://github.com.helper', '!f() { test "$1" = get && printf \'username=x-access-token\\npassword=%s\\n\' "$AGENT_GH_TOKEN"; }; f'],
    ['url.https://github.com/.insteadOf', 'git@github.com:'], ['url.https://github.com/.insteadOf', 'ssh://git@github.com/']];
  const first = Number(env.GIT_CONFIG_COUNT) || 0;
  config.forEach(([key, value], i) => { env[`GIT_CONFIG_KEY_${first + i}`] = key; env[`GIT_CONFIG_VALUE_${first + i}`] = value; });
  env.GIT_CONFIG_COUNT = String(first + config.length);
  // Another form of SSH address, or the user's own URL rewrites, can still lead elsewhere.
  const to = spawnSync('git', ['-C', dir, 'remote', 'get-url', '--push', 'origin'], { encoding: 'utf8', env }).stdout?.trim() ?? '';
  if (!/^https:\/\/([^/@]*@)?github\.com\//.test(to)) {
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
