// The watch the Vibe lead runs as a background process (core/watch.mjs): installed at .claude/agent-kit/adapters/vibe/,
// run as `node <this file> <owner>/<name> <since> <seen>`. It ends, having printed, when the user writes.
import { execFile } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { watch } from '../../core/watch.mjs';

const gh = (args) => new Promise((done, failed) => {
  execFile('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    process.stderr.write(stderr);
    if (error) failed(error);
    else done(stdout);
  });
});
const [repo, since, seen] = process.argv.slice(2);

try {
  console.log(await watch({ repo, since, seen, gh, pause: () => setTimeout(60_000) }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
