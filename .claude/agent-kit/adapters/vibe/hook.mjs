// What the three Vibe guards share: reading a `pre_tool` hook's input, saying which calls the rules judge and refusing
// those no rule can judge. Written from the source of Vibe 3.2.9; every guard applies the same gate, so that one refusal
// does not depend on which hook runs first.
//
// A refusal is `{"decision":"deny"}` on stdout with exit 0, and so is every failure caught here. A crash outside it, a
// timeout or a missing `node` is blocked by `strict = true` in .vibe/hooks.toml: without it Vibe only warns.
//
// Vibe runs these hooks only for a session started in the project's root folder, and only when that folder is trusted.
// Otherwise it runs none, and nothing a project holds can refuse that (the project's agent files are not loaded there
// either, so its lead cannot be started unguarded). Also past them: a hook of the user's or of a plugin that runs after
// these and rewrites the input, and an MCP, connector or client tool in a main session that does not run the lead.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mainAgent, roleOf } from './role.mjs';

const WINDOWS = process.platform === 'win32';
const words = (text) => new Set(text.split(/\s+/).filter(Boolean));

/** The groups of Vibe's own tools. A tool of one of them that is not listed here is refused: a new release may add one. */
const OWN_GROUPS = words('file_system process agents subagent self skill vibe ui');
/** What any caller may call, a subagent included: nothing here writes outside the session or runs a command unjudged. */
const ANY = words(`self.wait self.sleep file_system.read_file skill.read process.output process.list process.stop
  agents.list_configs agents.list agents.spawn agents.send_message agents.interrupt ui.ask_user_question
  vibe.todo vibe.web_fetch vibe.web_search vibe.unified_harness_scratchpad vibe.get_goal`);
/** What only the main session may call. */
const MAIN = words(`ui.ask_enable_connector vibe.cron vibe.list_sessions vibe.read_session vibe.request_answer
  vibe.create_goal vibe.update_goal vibe.compact_context vibe.list_projects vibe.set_pr_archive_on_merge`);
/** What no caller may call, and why. */
const NEVER = {
  'process.write': 'what is typed into a running process is not judged: put it all in one command',
  'vibe.start_session': 'another session may run without these guards',
  'vibe.send_to_session': 'another session may run without these guards',
  // Vibe scopes these to its own "project", which for a session in none is every other session that is in none.
  'vibe.archive_sessions': "it may change another project's sessions",
  'vibe.restore_sessions': "it may change another project's sessions",
  'vibe.rename_session': "it may change another project's sessions",
  'vibe.pin_sessions': "it may change another project's sessions",
  'vibe.mark_sessions_seen': "it may change another project's sessions",
  'vibe.move_to_project': 'the session would leave this project and its guards',
  'vibe.enter_worktree': 'the session would move to a folder that may run without these guards',
  'vibe.set_pr_auto_fix': 'Vibe would push by itself',
  'vibe.set_pr_auto_merge': 'merging goes through the review, and node .claude/agent-gh.mjs',
  'vibe.attach_pull_request': "it changes what Vibe's own pull request automation acts on",
  'vibe.detach_pull_request': "it changes what Vibe's own pull request automation acts on",
};

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v !== '';

// The main session that runs the `lead` agent has what Claude Code's lead has (../claude/roles.mjs): the shell, reading,
// the session's own notes and the kit's agents. No file tool, no web, no tool that is not Vibe's. A hook holds it to
// that, not its agent file: what that file denies, Vibe denies its subagents too.
/** What the lead may call, the shell tools included, which the rules judge as any other call. */
const LEAD = words(`file_system.bash file_system.read_file skill.read process.start process.output process.list process.stop
  agents.list_configs agents.list agents.spawn agents.send_message agents.interrupt self.wait self.sleep
  vibe.todo vibe.unified_harness_scratchpad vibe.get_goal vibe.compact_context`);
/** The agent types it may start: a child without one gets the lead's instructions, and no role. */
const LEAD_STARTS = words('implementer code-reviewer consistency-reviewer explore');

/**
 * Why the lead's limits refuse this call of the main session, or null. A main session that no record names has them too:
 * it may be the lead, and guard-role.mjs records every session before its turn.
 */
function beyondLead(input) {
  const agent = mainAgent(input);
  if (agent !== null && agent !== 'lead') return null;
  const { tool_name: tool, tool_input: args } = input;
  let why = null;
  if (tool === 'agents.spawn') {
    if (!LEAD_STARTS.has(args.config_name)) why = `it starts only the agents ${[...LEAD_STARTS].join(', ')}, by "config_name"`;
  } else if (!LEAD.has(tool)) {
    why = tool === 'file_system.write_file' || tool === 'file_system.edit' ? 'the lead writes no file: the implementer does' : `${tool} is not one of the lead's tools`;
  }
  if (!why) return null;
  return agent === 'lead' ? `Blocked for the lead: ${why}.`
    : `Blocked: no record says which agent this session runs, so it has the lead's limits: ${why}. The agent-kit-guard-role hook records it before each turn: send a new message. If this stays, it is a fault of the agent kit: tell the user.`;
}

/** Whether this session runs on Vibe's experimental ("target") runtime, as far as the hook can tell. */
function experimental(input) {
  if (/^(1|true|t|yes|y|on)$/i.test((process.env.VIBE_EXPERIMENTAL_TARGET_RUNTIME ?? '').trim())) return true;
  const session = input.transcript_path;
  if (!text(session)) return false;
  // As Vibe tells a stored session's runtime: meta.json's, or else whether the target runtime's journal is there.
  let meta = null;
  try { meta = JSON.parse(readFileSync(join(session, 'meta.json'), 'utf8')); } catch { /* not there, or not readable */ }
  if (isObject(meta)) return meta.runtime != null && meta.runtime !== 'local';
  return existsSync(join(session, 'target', 'session.json'));
}

// Vibe trims a path before it uses it (Python's strip, which also takes \x1c to \x1f and \x85).
const SPACE = '[\\s\\x1c-\\x1f\\x85]+';
const strip = (value) => value.replace(new RegExp(`^${SPACE}|${SPACE}$`, 'g'), '');

/** A path as Vibe's own tools read it: `~` is the home folder, and on Windows `/c/x` is `C:/x`. */
function path(given) {
  if (/^~[^\\/]/.test(given)) throw new Error(`the path ${given} names another user's home folder`);
  const expanded = given.replace(/^~/, () => homedir());
  return WINDOWS ? expanded.replace(/^\/([a-z])(?=[\\/]|$)/i, '$1:/') : expanded;
}

/**
 * The shells whose rules a command is judged by (`ps`: PowerShell's). The input does not name the shell. The hook runs in
 * the same one as the command, so its command line passes "$BASH_VERSION": a version under Git Bash, nothing under
 * PowerShell. Anything else on Windows is judged both ways.
 */
function shells() {
  const version = process.argv[2] ?? '';
  if (!WINDOWS || /^\d/.test(version)) return [false];
  return version === '' ? [true] : [false, true];
}

/**
 * `{ refused }`, or the call for the rules: `{ type, shell }`, `{ type, file }`, or neither to let it pass. `type`: null
 * for the main session, else the subagent's role or 'unknown' (role.mjs).
 */
function classify(input) {
  const call = sort(input);
  // Only an explicit null is the main session.
  const beyond = !call.refused && input.parent_session_id === null ? beyondLead(input) : null;
  return beyond ? { refused: beyond } : call;
}

/** classify, but for the lead's limits. */
function sort(input) {
  if (!isObject(input) || input.hook_event_name !== 'pre_tool') throw new Error('not the input of a pre_tool hook');
  const { tool_name: tool, tool_input: args, cwd } = input;
  if (!text(tool) || !isObject(args) || !text(cwd)) throw new Error('the input lacks tool_name, tool_input or cwd');
  if (experimental(input)) {
    return { refused: 'Blocked: this session runs on Vibe\'s experimental runtime, which these guards are not made for. The user sets experimental_target_runtime = false in ~/.vibe/config.toml, or VIBE_EXPERIMENTAL_TARGET_RUNTIME=false, and starts a new session.' };
  }
  // Only an explicit null is the main session: a missing field says nothing about the caller.
  const subagent = input.parent_session_id !== null;
  const type = () => (subagent ? roleOf(input) : null);
  if (Object.hasOwn(NEVER, tool)) return { refused: `Blocked: ${tool} is not allowed here: ${NEVER[tool]}.` };

  if (tool === 'file_system.bash' || tool === 'process.start') {
    if (typeof args.command !== 'string') throw new Error(`no command in the input of ${tool}`);
    let dir = cwd;
    if (tool === 'process.start') {
      if (args.env !== undefined && args.env !== null && !(isObject(args.env) && !Object.keys(args.env).length)) {
        return { refused: 'Blocked: process.start with "env" is not judged: set the variables in the command.' };
      }
      if (args.cwd !== undefined && args.cwd !== null && typeof args.cwd !== 'string') throw new Error('the cwd of process.start is not text');
      if (args.cwd && strip(args.cwd)) dir = resolve(cwd, path(strip(args.cwd)));
    }
    return { type: type(), shell: { command: args.command, cwd: dir, shells: shells() } };
  }
  if (tool === 'file_system.write_file' || tool === 'file_system.edit') {
    const file = args.file_path ?? args.path;
    if (!text(file) || !strip(file) || (args.path !== undefined && args.path !== file)) throw new Error(`no single file path in the input of ${tool}`);
    return { type: type(), file: { path: path(strip(file)), cwd } };
  }
  if (ANY.has(tool)) return {};
  const [group, ...rest] = tool.split('.');
  const own = !rest.length || OWN_GROUPS.has(group);
  if (!subagent && (MAIN.has(tool) || !own)) return {};
  return { refused: subagent ? `Blocked: ${tool} is not open to a subagent.` : `Blocked: ${tool} is a tool these guards do not know.` };
}

/** Writes a hook's refusal. Escaped to ASCII: a shell between node and Vibe may re-encode anything else. */
export function deny(reason) {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason }).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));
}

/** Runs one guard: `judge(call)` returns the text that refuses the call, or null. `failed` says what to do about a fault. */
export function guard(name, judge, failed = '') {
  let reason;
  try {
    const call = classify(JSON.parse(readFileSync(0, 'utf8')));
    reason = call.refused ?? judge(call);
  } catch (error) {
    reason = `Blocked: the ${name} failed (${error.message}).${failed && ` ${failed}`}`;
  }
  if (reason) deny(reason);
}

/** The first refusal of a shell command among the shells it is judged by. */
export const byShell = (shell, refusal) => shell.shells.reduce((found, ps) => found ?? refusal({ command: shell.command, cwd: shell.cwd, ps }), null);
