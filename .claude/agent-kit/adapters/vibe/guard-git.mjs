// Vibe pre_tool hook around core/git-rules.mjs. Installed at .claude/agent-kit/adapters/vibe/ and loaded by
// .vibe/hooks/agent-kit-guard-git.mjs.
// A subagent is judged by the role recorded for its session (role.mjs), and as an unknown one, which only reads, without
// a sound record. A forked session has a parent too, and no record gives it a role.
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../core/config.mjs';
import { configure, refusal } from '../../core/git-rules.mjs';
import { byShell, guard } from './hook.mjs';

const project = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url)); // a file of <project>/.claude/

guard('git guard', ({ shell, type }) => {
  if (!shell) return null;
  configure({ config: loadConfig(project('agent-kit.json')), asApp: 'node .claude/agent-gh.mjs', script: project('agent-gh.mjs'), tool: 'Vibe' });
  return byShell(shell, (call) => refusal({ ...call, type }));
}, 'If .claude/agent-kit.json is missing or wrong, fix it with the file tools, or, to create a missing one, run `npm install` then `npx --no agent-kit sync` in your own terminal.');
