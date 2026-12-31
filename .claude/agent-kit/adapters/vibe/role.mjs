// Which role a Vibe subagent has, and which agent a main session runs. Vibe 3.2.9 names the agent to a `pre_agent` hook only, not to `pre_tool`: guard-role.mjs
// records each session's agent there, by session, and the guards read it back.
//
// A role is given only when all of this holds, else the subagent is unknown:
// - the session's ID is one Vibe gives a spawned child ("child-..."): a fork or a rewound session has a parent too;
// - its record names a role, and this same parent;
// - the parent has a record naming another agent: a child spawned without an agent type takes its parent's name.
//
// The first record of a child stands: its agent is set when it is spawned, and Vibe records it before its first call, so
// input made up later cannot give it a role. The own-project guard also refuses a shell command that runs the role hook.
//
// The records are outside the project, where the own-project guard lets no agent write by the file tools or by a shell
// command it reads. A script, or any other command it does not read, can still forge one, as it can rewrite the hooks.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The agents that have a role, and which: those of the free set and of the paid one (agents.mjs) have the same limits.
 * `explore` is the kit's read-only exploration role; `explore-paid` and every other name remain unknown. */
export const ROLE_OF = {
  ...Object.fromEntries(['implementer', 'code-reviewer', 'consistency-reviewer'].flatMap((role) => [[role, role], [`${role}-paid`, role]])),
  explore: 'explore',
};
/** The folder the own-project guard seals. */
export const SEALED = join(homedir(), '.agent-kit');
const RECORDS = join(SEALED, 'vibe-sessions');

const at = (session) => join(RECORDS, `${createHash('sha256').update(session).digest('hex')}.json`);
const read = (session) => JSON.parse(readFileSync(at(session), 'utf8'));
const text = (v) => typeof v === 'string' && v !== '';
const textOrNull = (v) => v === null || text(v);

const recorded = (session) => {
  try { return read(session).session_id === session; } catch { return false; }
};

/** Keeps what a `pre_agent` hook's input says of its session. Throws when it cannot, and then leaves no record of a session
 * but a child's first. */
export function record(input) {
  const { hook_event_name: event, session_id: id, parent_session_id: parent, agent_name: agent } = input ?? {};
  if (event !== 'pre_agent' || !text(id)) throw new Error('not the input of a pre_agent hook');
  const path = at(id);
  const stands = id.startsWith('child-') && recorded(id);
  try {
    if (!textOrNull(parent) || !textOrNull(agent)) throw new Error('the input lacks parent_session_id or agent_name');
    if (stands) return;
    const content = JSON.stringify({ session_id: id, parent_session_id: parent, agent_name: agent });
    try { if (readFileSync(path, 'utf8') === content) return; } catch { /* no record yet */ }
    mkdirSync(RECORDS, { recursive: true });
    // Renamed into place: a child may be reading its parent's.
    writeFileSync(`${path}.${process.pid}`, content);
    renameSync(`${path}.${process.pid}`, path);
  } catch (error) {
    if (!stands) rmSync(path, { force: true });
    throw error;
  }
}

/** The agent of the main session that makes this `pre_tool` call ('' when Vibe names none), or null when no record says. */
export function mainAgent({ session_id: id }) {
  try {
    const own = read(id);
    return own.session_id === id && own.parent_session_id === null ? own.agent_name ?? '' : null;
  } catch {
    return null;
  }
}

/** The role of the subagent that makes this `pre_tool` call, or 'unknown'. */
export function roleOf({ session_id: id, parent_session_id: parent }) {
  try {
    const own = read(id);
    if (!id.startsWith('child-') || own.session_id !== id || own.parent_session_id !== parent || !Object.hasOwn(ROLE_OF, own.agent_name)) return 'unknown';
    const above = read(parent);
    return above.session_id === parent && text(above.agent_name) && above.agent_name !== own.agent_name ? ROLE_OF[own.agent_name] : 'unknown';
  } catch {
    return 'unknown';
  }
}
