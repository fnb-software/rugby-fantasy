// Claude Code PreToolUse and PreSkillShellCommand hook around core/browser-rules.mjs. Installed at .claude/agent-kit/adapters/claude/ and loaded by
// .claude/hooks/guard-browser.mjs. It reads no project config.
import { readFileSync } from 'node:fs';
import { refusal } from '../../core/browser-rules.mjs';

// Every failure caught here blocks (exit 2), on any Claude Code version. A crash outside it, such as a broken import,
// is caught by the entry file, and by "onFailure": "block" in .claude/settings.json.
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const command = input.tool_input?.command;
  if (typeof command !== 'string') throw new Error('no command in the input');
  const refused = refusal({ command, cwd: input.cwd, ps: input.tool_name === 'PowerShell' });
  if (refused) {
    process.stderr.write(`${refused}\n`);
    process.exitCode = 2;
  }
} catch (error) {
  process.stderr.write(`Blocked: the browser guard failed (${error.message}).\n`);
  process.exitCode = 2;
}
