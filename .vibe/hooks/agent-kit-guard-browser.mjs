// Written by `npx --no agent-kit sync`, which overwrites it: change the kit, not this file.
// A guard that cannot load blocks (exit 2: the hook is `strict`).
await import('../../.claude/agent-kit/adapters/vibe/guard-browser.mjs').catch((error) => {
  process.stderr.write(`Blocked: guard-browser could not load (${error.message}). Run \`npm install\`, then \`npx --no agent-kit sync\`, in your own terminal.\n`);
  process.exit(2);
});
