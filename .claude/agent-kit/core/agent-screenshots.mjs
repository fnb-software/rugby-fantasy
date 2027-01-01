// The lead's screenshot publisher (screenshots.mjs), run through the project's own copy of the entry file:
//   node .claude/agent-screenshots.mjs <pull request number> <image>...
// It acts on the repository this kit is installed in and its origin only, and only when run from one of its folders. It
// commits and pushes through agent-gh.mjs, so that both show as the agents' GitHub App, and prints the Markdown to paste.
// Any refusal exits 1, having published nothing; so does a push whose result is unknown, which says so. The git guard refuses it to subagents.
import { asApp, onlyFromProject, origin, PROJECT, run } from './lead-script.mjs';
import { publish } from './screenshots.mjs';

// Kept off stdout, which holds the Markdown alone.
const note = (line) => console.error(line);
try {
  onlyFromProject();
  const lines = publish({
    root: PROJECT,
    cwd: process.cwd(),
    args: process.argv.slice(2),
    ...origin(),
    gh: (words) => run('gh', words).stdout,
    commit: (words) => asApp(['commit-tree', ...words], note),
    push: (words) => asApp(['push', ...words], note),
  });
  console.log(lines.join('\n'));
} catch (error) {
  console.error(`agent-screenshots: ${error.message}${error.unknown ? '' : '. Nothing was published.'}`);
  process.exitCode = 1;
}
