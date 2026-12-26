// Written by `npx --no agent-kit sync`, which overwrites it: change the kit, not this file.
// A guard that cannot load blocks (exit 2).
await import('../agent-kit/adapters/claude/guard-browser.mjs').catch((error) => {
  process.stderr.write(`Blocked: guard-browser.mjs could not load (${error.message}). Run \`npm install\`, then \`npx --no agent-kit sync\`, in your own terminal.\n`);
  process.exit(2);
});
