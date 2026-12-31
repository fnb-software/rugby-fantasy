// How many tokens are in the context of the Vibe lead that runs this, for it to apply its limits. Installed at
// .claude/agent-kit/adapters/vibe/, run as `node <this file>`. It prints one line, `context: <n> tokens` or
// `context: unknown (<why>)`, always exits 0 and writes nothing.
//
// Vibe shows the model no such number, and gives its shell commands no session ID. This reads internal files of Vibe 3.2.9,
// which another version may change, in logs/session/unified/<id>/ of Vibe's home (`VIBE_HOME`, or ~/.vibe). The session
// is the one `lead` session (the role records, role.mjs) of this project whose files were written in the last minute, as
// those of the session that runs this command are; with several, the answer is unknown. To tell them apart it takes the
// time of those files and opens the meta.json of the recent ones, for their folder. Of its own session it then reads
// CURRENT and the session journal (journal/<n>.jsonl). **The journal holds the conversation**: only the context's size is
// kept from it, and only the texts below are printed, never anything from a file. Nothing else in that home is opened,
// which holds credentials. The other files of the session are not used for the number: Vibe saves it there seldom.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEALED } from './role.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const LIVE_MS = 60_000;

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const written = (path) => { try { return statSync(path).mtimeMs; } catch { return 0; } };
const entries = (path) => { try { return readdirSync(path); } catch { return []; } };
const folderOf = (path) => {
  let found = resolve(path);
  try { found = realpathSync.native(found); } catch { /* not there: compared as written */ }
  return process.platform === 'win32' ? found.toLowerCase() : found;
};

/** The `lead` sessions of this project at work now, as `{ id, folder }`. */
function leads(sessions) {
  const records = join(SEALED, 'vibe-sessions');
  const root = folderOf(ROOT);
  return entries(records).flatMap((name) => {
    try {
      const { session_id: id, parent_session_id: parent, agent_name: agent } = json(join(records, name));
      if (agent !== 'lead' || parent !== null || !/^[\w-]+$/.test(id)) return [];
      const folder = join(sessions, id);
      const last = Math.max(...['meta.json', 'CURRENT'].map((file) => written(join(folder, file))),
        ...entries(join(folder, 'journal')).map((file) => written(join(folder, 'journal', file))));
      if (Date.now() - last > LIVE_MS) return [];
      const meta = json(join(folder, 'meta.json'));
      return folderOf(meta.environment?.working_directory ?? meta.origin_directory) === root ? [{ id, folder }] : [];
    } catch {
      return [];
    }
  });
}

/**
 * The context's size by the journal of the current generation: its records give the session's `contextUsage` as it goes.
 * A completed compaction leaves an all-zero reading there, in the change that records it, so no size from before it is
 * the last; one marked `contextUnmeasured` no longer measures the context.
 */
function measured({ id, folder }) {
  const { generation } = json(join(folder, 'CURRENT'));
  if (typeof generation !== 'string' || !/^\d+$/.test(generation)) return 'unknown (CURRENT is not of the shape of Vibe 3.2.9)';
  const journals = entries(join(folder, 'journal'))
    .filter((name) => /^\d+\.jsonl$/.test(name) && parseInt(name, 10) > Number(generation)).sort();
  let tokens = null;
  let why = 'no reading in the journal yet';
  for (const name of journals) {
    for (const line of readFileSync(join(folder, 'journal', name), 'utf8').split('\n')) {
      let record;
      // The last line may be half written while the session runs.
      try { record = JSON.parse(line); } catch { continue; }
      if (record?.type !== 'projection_delta' || !Array.isArray(record.payload?.delta)) continue;
      for (const change of record.payload.delta) {
        const session = change?.state?.session;
        if (session?.id !== id) continue;
        const size = session.contextUsage?.totalTokens;
        if (!session.contextUnmeasured && Number.isSafeInteger(size) && size > 0) tokens = size;
        else {
          tokens = null;
          why = 'the journal gives no size now';
        }
      }
    }
  }
  return tokens === null ? `unknown (${why})` : `${tokens} tokens`;
}

function context() {
  const home = process.env.VIBE_HOME ? resolve(process.env.VIBE_HOME.replace(/^~(?=$|[\\/])/, () => homedir())) : join(homedir(), '.vibe');
  const found = leads(join(home, 'logs', 'session', 'unified'));
  if (found.length !== 1) return found.length ? 'unknown (several lead sessions of this project are at work)' : 'unknown (no lead session of this project is at work)';
  return measured(found[0]);
}

let answer;
try { answer = context(); } catch { answer = "unknown (the session's files cannot be read)"; }
console.log(`context: ${answer}`);
