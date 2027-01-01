// The lead's clean-up (cleanup.mjs), run through the project's own copy of the entry file:
//   node .claude/agent-cleanup.mjs [--dry-run]
// It acts on the repository this kit is installed in and its origin only, and only when run from one of its folders. It
// reads GitHub with plain `gh` and deletes on origin through agent-gh.mjs, so that it shows as the agents' GitHub App. A
// failure says so and exits 0: it never holds up a session. The git guard refuses it to subagents, but with --dry-run.
import { cleanup } from './cleanup.mjs';
import { asApp, onlyFromProject, origin, PROJECT, run } from './lead-script.mjs';

const args = process.argv.slice(2);
if (args.some((a) => a !== '--dry-run')) {
  console.error('usage: agent-cleanup.mjs [--dry-run]. Nothing was removed.');
  process.exit(1);
}
try {
  onlyFromProject();
  cleanup({
    root: PROJECT,
    cwd: process.cwd(),
    dryRun: args.length > 0,
    ...origin(),
    gh: (words) => run('gh', words).stdout,
    // A project's pre-push hook runs here, once for all the refs of a push. A refused ref is told apart by the output.
    push: (words) => asApp(['push', ...words], (line) => console.log(line)),
    say: (line) => console.log(line),
  });
} catch (error) {
  console.log(`agent-cleanup: stopped (${error.message.split(/\r?\n/)[0]}): nothing more is removed.`);
}
