// Whether the account's Mistral plan is paid, for the Vibe lead to pick the set of agents it spawns. Installed at
// .claude/agent-kit/adapters/vibe/, run at the session's start as `node <this file>`. It prints one line, `paid: <why>`
// or `free: <why>`, and everything it cannot tell is `free`.
//
// Vibe 3.2.9 keeps its last answer of /whoami in whoami_cache.json in its home (`VIBE_HOME`, or ~/.vibe): an internal
// file, one entry for each credential. That folder holds credentials: this reads that one file, and prints only the texts
// below, never anything from the file (the message of a parse error would quote it).
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const FILE = 'whoami_cache.json';
// As Vibe reads it: an entry of another format, or older than six hours, is not one it goes by.
const FORMAT = 4;
const TTL = 6 * 60 * 60;

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const SHAPE = `free: an entry of Vibe's ${FILE} is not of the shape of Vibe 3.2.9`;

function plan() {
  const home = process.env.VIBE_HOME ? resolve(process.env.VIBE_HOME.replace(/^~(?=$|[\\/])/, () => homedir())) : join(homedir(), '.vibe');
  let data;
  try {
    const path = join(home, FILE);
    if (!statSync(path).isFile()) return `free: Vibe's ${FILE} is not a file`;
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    return error.code === 'ENOENT' ? `free: there is no ${FILE} in Vibe's home` : `free: Vibe's ${FILE} cannot be read`;
  }
  if (!isObject(data)) return SHAPE;
  const now = Math.floor(Date.now() / 1000);
  const paid = new Set();
  for (const entry of Object.values(data)) {
    if (!isObject(entry) || !Number.isInteger(entry.stored_at_timestamp)) return SHAPE;
    if (entry.stored_at_timestamp <= now - TTL) continue;
    const flag = entry.payload?.has_paid_vibe_entitlement;
    if (entry.format !== FORMAT || typeof flag !== 'boolean') return SHAPE;
    paid.add(flag);
  }
  if (!paid.size) return `free: Vibe's ${FILE} has no entry of the last six hours`;
  if (paid.size > 1) return `free: the entries of Vibe's ${FILE} disagree`;
  return paid.has(true) ? "paid: Vibe records a paid plan" : "free: Vibe records no paid plan";
}

try { console.log(plan()); } catch { console.log('free: the plan could not be read'); }
