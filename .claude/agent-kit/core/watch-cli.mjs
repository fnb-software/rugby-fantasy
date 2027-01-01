#!/usr/bin/env node
// The watch the lead runs in the background (#130): the start arguments (which only initialize an absent state)
// and --resume wait until there is something to deliver; --ack acknowledges one item and does not call GitHub.
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ghRunner, openWhenFree, waitForItems } from './watch-poll.mjs';
import { validateLegacy } from './watch-state.mjs';
const args = process.argv.slice(2);
const cliPath = fileURLToPath(import.meta.url);
let shell = process.platform === 'win32' ? 'cmd' : 'posix';
let session;
const pause = (ms = 60_000) => setTimeout(ms);
try {
  if (args[0] === '--shell') {
    if (args.length < 2 || !['cmd', 'powershell', 'posix'].includes(args[1])) throw new Error('usage: --shell <cmd|powershell|posix>');
    shell = args[1];
    args.splice(0, 2);
  }
  let initialize = null;
  let acknowledgement = null;
  if (args.length === 2 && args[0] === '--ack' && args[1]) acknowledgement = args[1];
  else if (args.length === 3 && !args[0].startsWith('--')) {
    const valid = validateLegacy(args[0], args[1], args[2]);
    initialize = { repository: valid.repository, since: valid.since, seen: valid.seen };
  } else if (args.length !== 1 || args[0] !== '--resume') throw new Error('usage: watch-cli.mjs [--shell <cmd|powershell|posix>] <owner>/<name> <since> <seen> | --resume | --ack <exact-html_url>');
  if (acknowledgement !== null) {
    session = await openWhenFree(process.cwd(), { cliPath, shell }, pause);
    session.acknowledge(acknowledgement);
  } else session = await waitForItems({ initialize, cliPath, shell, gh: ghRunner(), pause });
  const pending = session.replay();
  const lines = acknowledgement !== null ? []
    : pending.map((entry) => typeof entry.payload === 'string' ? entry.payload : JSON.stringify(entry.payload));
  lines.push(`Resume: ${session.resumeCommand()}`);
  for (const entry of pending) lines.push(`Acknowledge ${entry.url}: ${session.ackCommand(entry.url)}`);
  // Released before printing, which waits for whoever reads it.
  session.close();
  for (const line of lines) console.log(line);
} catch (error) {
  console.error(`watch-state: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (session) {
    try { session.close(); }
    catch (error) {
      console.error(`watch-state: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
