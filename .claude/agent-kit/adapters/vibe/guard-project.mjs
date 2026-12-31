// Vibe pre_tool hook around core/project-rules.mjs: the shell tools and the file tools. Installed at
// .claude/agent-kit/adapters/vibe/ and loaded by .vibe/hooks/agent-kit-guard-project.mjs. It reads no project config.
// It also holds each role to what its agent file gives it: the reviewers, explore and an unknown subagent write no file
// with the file tools, and an implementer writes nothing in the main working tree (role.mjs, and ../claude for the parity: there
// each implementer has its own worktree).
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configure, fileRefusal, refusal } from '../../core/project-rules.mjs';
import { byShell, guard } from './hook.mjs';
import { SEALED } from './role.mjs';

const project = (path) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url)); // a file of <project>/

guard('own-project guard', ({ shell, file, type }) => {
  if (!shell && !file) return null;
  if (file && type !== null && type !== 'implementer') {
    return `Blocked for subagent ${type}: it writes no file.${type === 'unknown' ? ' No record gives it a role, so it only reads: report what you needed.' : ''}`;
  }
  configure({
    project: resolve(project('.')),
    fileIssue: `node "${project('.claude/agent-gh.mjs').replaceAll('\\', '/')}" file-issue`,
    tool: 'Vibe',
    sealed: [SEALED],
    worktreeOnly: type === 'implementer',
    // Fed made-up input, it would record a role (role.mjs).
    hookOnly: /(guard-role|adapters[\\/]+vibe[\\/]+role)\.mjs/i,
  });
  return shell ? byShell(shell, refusal) : fileRefusal(file);
}, 'This is a fault of the agent kit: tell the user. To get on, the user removes the agent-kit-guard-project hook from .vibe/hooks.toml in their own editor, or installs the previous version of the kit.');
