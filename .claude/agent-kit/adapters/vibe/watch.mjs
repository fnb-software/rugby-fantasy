// The watch command of a Vibe lead's instructions before 0.31.0, installed at .claude/agent-kit/adapters/vibe/ and kept
// for a lead that was running when its project updated: its `<owner>/<name> <since> <seen>` go to the persistent watch.
console.log('This starts the persistent watch: run each Acknowledge command it prints once its item is handled, then start it again. Until then it returns what is pending.');
process.argv.splice(2, 0, '--shell', 'posix');
await import('../../core/watch-cli.mjs');
