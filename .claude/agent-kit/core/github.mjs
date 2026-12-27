// Which GitHub repository an address names, for the two scripts that write there: the GitHub App wrapper (agent-gh.mjs)
// and the lead's clean-up (cleanup.mjs).
import { spawnSync } from 'node:child_process';

// GitHub's own names. Any other host is GitHub only when it is an SSH alias that leads to one of the first two.
const GITHUB_HOSTS = ['github.com', 'ssh.github.com', 'www.github.com'];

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
export function github(url) {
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
export function originUrls(dir, flags = [], env = process.env) {
  const { stdout } = spawnSync('git', ['-C', dir, 'remote', 'get-url', ...flags, 'origin'], { encoding: 'utf8', env });
  return stdout?.split(/\r?\n/).filter(Boolean) ?? [];
}
