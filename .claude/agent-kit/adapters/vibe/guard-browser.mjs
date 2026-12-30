// Vibe pre_tool hook around core/browser-rules.mjs. Installed at .claude/agent-kit/adapters/vibe/ and loaded by
// .vibe/hooks/agent-kit-guard-browser.mjs. It reads no project config.
import { refusal } from '../../core/browser-rules.mjs';
import { byShell, guard } from './hook.mjs';

guard('browser guard', ({ shell }) => (shell ? byShell(shell, refusal) : null));
