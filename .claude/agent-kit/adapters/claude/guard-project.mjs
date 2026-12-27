// Claude Code hook around core/project-rules.mjs: PreToolUse on the shell tools and the file tools, PreSkillShellCommand. Installed at
// .claude/agent-kit/adapters/claude/ and loaded by .claude/hooks/guard-project.mjs. It reads no project config.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configure, fileRefusal, refusal } from '../../core/project-rules.mjs';

const project = (path) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url)); // a file of <project>/

// Every failure caught here blocks (exit 2), on any Claude Code version. A crash outside it, such as a broken import,
// is caught by the entry file, and by "onFailure": "block" in .claude/settings.json.
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  // Claude Code's own data: this project's folder under projects/ (memory, tool results), and the plan mode's plans.
  const data = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  const transcripts = input.transcript_path ? dirname(resolve(input.transcript_path)) : null;
  configure({
    project: resolve(project('.')),
    extra: (trees) => [
      join(data, 'plans'),
      ...trees.map((tree) => join(data, 'projects', resolve(tree).replace(/[^A-Za-z0-9]/g, '-'))),
      ...(transcripts && dirname(transcripts) === join(data, 'projects') ? [transcripts] : []),
    ],
    fileIssue: `node "${project('.claude/agent-gh.mjs').replaceAll('\\', '/')}" file-issue`,
    tool: 'Claude Code',
  });
  const { command, file_path: file, notebook_path: notebook } = input.tool_input ?? {};
  let refused;
  if (input.tool_name === 'Bash' || input.tool_name === 'PowerShell') {
    if (typeof command !== 'string') throw new Error(`no command in the input of ${input.tool_name}`);
    refused = refusal({ command, cwd: input.cwd, ps: input.tool_name === 'PowerShell' });
  } else {
    const path = file ?? notebook;
    if (typeof path !== 'string') throw new Error(`no file path in the input of ${input.tool_name}`);
    refused = fileRefusal({ path, cwd: input.cwd });
  }
  if (refused) {
    process.stderr.write(`${refused}\n`);
    process.exitCode = 2;
  }
} catch (error) {
  process.stderr.write(`Blocked: the own-project guard failed (${error.stack ?? error.message}). This is a fault of the agent kit: tell the user. To get on, the user removes both guard-project.mjs entries, under PreToolUse and PreSkillShellCommand, from .claude/settings.json in their own editor, or installs the previous version of the kit.\n`);
  process.exitCode = 2;
}
