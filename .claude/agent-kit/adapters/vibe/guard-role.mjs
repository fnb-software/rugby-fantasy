// Vibe pre_agent hook: records which agent each session runs, for the pre_tool guards (role.mjs). Installed at
// .claude/agent-kit/adapters/vibe/ and loaded by .vibe/hooks/agent-kit-guard-role.mjs. It adds nothing to the message.
import { readFileSync } from 'node:fs';
import { deny } from './hook.mjs';
import { record } from './role.mjs';

try {
  record(JSON.parse(readFileSync(0, 'utf8')));
} catch (error) {
  deny(`Blocked: the role guard failed (${error.message}). This is a fault of the agent kit: tell the user.`);
}
