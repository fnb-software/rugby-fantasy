// Claude Code PreToolUse and PreSkillShellCommand hook around core/git-rules.mjs. Installed at .claude/agent-kit/adapters/claude/ and loaded by
// .claude/hooks/guard-git.mjs.
// The hook input carries `agent_id` only inside a subagent: without it, the main session (the lead) is judged on the first
// rule alone (`type` is null), whatever it writes through the script.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../core/config.mjs';
import { configure, refusal } from '../../core/git-rules.mjs';

const project = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url)); // a file of <project>/.claude/

// Every failure caught here blocks (exit 2), on any Claude Code version. A crash outside it, such as a broken import,
// is caught by the entry file, and by "onFailure": "block" in .claude/settings.json.
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  configure({ config: loadConfig(project('agent-kit.json')), asApp: 'node .claude/agent-gh.mjs', script: project('agent-gh.mjs'), tool: 'Claude Code' });
  // `claude --agent lead` also gives the main session an agent_type, so only agent_id tells a subagent.
  const type = input.agent_id ? input.agent_type || 'unknown' : null;
  const command = input.tool_input?.command;
  if (typeof command !== 'string') throw new Error('no command in the input');
  const refused = refusal({ command, type, cwd: input.cwd, ps: input.tool_name === 'PowerShell' });
  if (refused) {
    process.stderr.write(`${refused}\n`);
    process.exitCode = 2;
  }
} catch (error) {
  process.stderr.write(`Blocked: the git guard failed (${error.message}). If .claude/agent-kit.json is missing or wrong, fix it with the file tools, or, to create a missing one, run \`npm install\` then \`npx --no agent-kit sync\` in your own terminal.\n`);
  process.exitCode = 2;
}
