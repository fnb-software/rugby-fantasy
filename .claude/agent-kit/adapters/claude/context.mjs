// How many tokens are in the context of the Claude Code session that runs this, for the lead to apply its limits. Installed
// at .claude/agent-kit/adapters/claude/, run as `node <this file>`. It prints one line, `context: <n> tokens` or
// `context: unknown (<why>)`, always exits 0 and writes nothing.
//
// Claude Code shows the model no such number. This reads it from the session's transcript,
// <CLAUDE_CONFIG_DIR or ~/.claude>/projects/*/<CLAUDE_CODE_SESSION_ID>.jsonl: an internal file, which another version may
// change. The number is the usage of the last answer of the main conversation (what was sent, cached or not, plus the
// answer), so what was added since is not in it. Claude Code records no maximum. **The transcript holds the
// conversation**: only the context's size is kept from it, and only the texts below are printed, never anything from it.
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CHUNK = 1 << 20;
const COUNTS = ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens'];

/** The lines of a file, last first, read from its end. */
function* linesFromEnd(path) {
  const file = openSync(path, 'r');
  try {
    let end = fstatSync(file).size;
    // The start of the line that the next chunk ends, as bytes: a chunk may cut a character.
    let rest = [];
    while (end > 0) {
      const chunk = Buffer.alloc(Math.min(CHUNK, end));
      end -= chunk.length;
      for (let got = 0; got < chunk.length;) {
        const read = readSync(file, chunk, got, chunk.length - got, end + got);
        if (!read) throw new Error('the file got shorter');
        got += read;
      }
      let cut = chunk.length;
      for (let at; cut > 0 && (at = chunk.lastIndexOf(10, cut - 1)) >= 0; cut = at) {
        yield Buffer.concat([chunk.subarray(at + 1, cut), ...rest]).toString('utf8');
        rest = [];
      }
      rest.unshift(chunk.subarray(0, cut));
    }
    yield Buffer.concat(rest).toString('utf8');
  } finally {
    closeSync(file);
  }
}

function context() {
  const id = process.env.CLAUDE_CODE_SESSION_ID;
  if (!id || !/^[\w-]+$/.test(id)) return 'unknown (no session id)';
  const projects = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  const found = readdirSync(projects).map((folder) => join(projects, folder, `${id}.jsonl`)).filter((path) => existsSync(path));
  if (found.length !== 1) return found.length ? 'unknown (several transcripts of this session)' : 'unknown (no transcript of this session)';
  for (const line of linesFromEnd(found[0])) {
    let entry;
    // The last line may be half written while the session runs.
    try { entry = JSON.parse(line); } catch { continue; }
    if (!entry || entry.isSidechain) continue;
    if (entry.subtype === 'compact_boundary' || entry.isCompactSummary) return 'unknown (compacted, with no answer since)';
    const usage = entry.type === 'assistant' ? entry.message?.usage : null;
    // A synthetic answer is one Claude Code made up, with no usage of its own.
    if (!usage || entry.message.model === '<synthetic>') continue;
    if (!COUNTS.every((key) => Number.isSafeInteger(usage[key]) && usage[key] >= 0)) return 'unknown (a usage of another shape)';
    const tokens = COUNTS.reduce((sum, key) => sum + usage[key], 0);
    if (tokens) return `${tokens} tokens`;
  }
  return 'unknown (no usage in the transcript)';
}

let answer;
try { answer = context(); } catch { answer = 'unknown (the transcript cannot be read)'; }
console.log(`context: ${answer}`);
