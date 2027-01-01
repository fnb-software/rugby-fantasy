// Polls GitHub into the watch outbox (watch-state.mjs): the comments and open issues of the user's account that do not
// start with the marker, comments at exactly the cursor's time included. It only reads GitHub, with plain `gh`, and holds
// the state lock only while it reads or writes state.
import { execFile } from 'node:child_process';
import { openWatchState, WATCH_BUSY } from './watch-state.mjs';

const MARKER = '<!-- agent -->';
// A lock is held for milliseconds, so a busy one is retried soon, and one still busy after these turns is likely stale.
const BUSY_TURNS = 3;
const BUSY_PAUSE = 500;

/** openWatchState, trying a busy lock again a bounded number of times. */
export async function openWhenFree(root, options, pause) {
  for (let turn = 1; ; turn++) {
    try { return openWatchState(root, options); }
    catch (error) {
      if (error.code !== WATCH_BUSY || turn >= BUSY_TURNS) throw error;
      await pause(BUSY_PAUSE);
    }
  }
}

/** The `gh` of waitForItems: resolves to what it prints, and says why it failed unless it was stopped by `signal`. */
export const ghRunner = (run = execFile, report = (text) => process.stderr.write(text)) => (args, signal) => new Promise((done, failed) => {
  // The timeout makes a `gh` that hangs a failure, which is tried again.
  run('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000, signal }, (error, stdout, stderr) => {
    if (!signal?.aborted) report(stderr || (error ? `watch-state: gh failed: ${error.killed ? 'timed out' : error.message}\n` : ''));
    if (error) failed(error);
    else done(stdout);
  });
});

/**
 * Waits until the outbox has something to deliver and returns its open session, which the caller closes. What is pending
 * already is returned without calling `gh`. `gh(args, signal)` resolves to what `gh` prints, `pause(ms)` waits a turn
 * between polls (without `ms`) or for a busy lock; the other options are openWatchState's.
 */
export async function waitForItems({ root = process.cwd(), gh, pause, initialize = null, ...options }) {
  // Initialize once: a state that disappears while we wait is an error, not a reason to restart from old cursors.
  let initial = initialize;
  const open = async () => {
    const session = await openWhenFree(root, { ...options, initialize: initial }, pause);
    initial = null;
    return session;
  };
  let me = '';
  let found = [];
  for (let turn = 0; ; turn++) {
    const session = await open();
    try {
      for (const item of found) session.enqueue(...item);
      if (session.replay().length) return session;
    } catch (error) {
      session.close();
      throw error;
    }
    const { repository, cursors } = session.state;
    const known = new Set(session.state.acknowledged.map((entry) => entry.url));
    session.close();
    if (turn) await pause();
    found = [];
    if (!me) {
      try { me = (await gh(['api', 'user', '--jq', '.login'])).trim(); } catch { /* tried again next turn */ }
      if (!me) continue;
    }
    const mine = (item) => item.user?.login === me && !(item.body ?? '').startsWith(MARKER) && !known.has(item.html_url);
    const stop = new AbortController();
    // Every page or nothing: `gh` fails as a whole when one page does, and the category is then tried again.
    const search = async (path, pick) => {
      const output = await gh(['api', '--paginate', path, '--jq', '.[] | @json'], stop.signal);
      const items = pick(output.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter(mine));
      if (!items.length) throw new Error('nothing new');
      return items;
    };
    // The first category with something new is delivered without waiting for the other, whose `gh` is then stopped.
    // Oldest first, so that a batch cut short never leaves a gap behind what was stored. Comments at the cursor's own
    // time are read again.
    found = await Promise.any([
      search(`repos/${repository}/issues/comments?since=${cursors.comment}&per_page=100`, (items) => items
        .filter((item) => Date.parse(item.created_at) >= Date.parse(cursors.comment))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
        .map((item) => ['comment', item.html_url, item.created_at, `${item.created_at} ${item.html_url}\n${item.body ?? ''}`])),
      search(`repos/${repository}/issues?per_page=100`, (items) => items
        .filter((item) => !item.pull_request && BigInt(item.number) > BigInt(cursors.issue))
        .sort((a, b) => a.number - b.number)
        .map((item) => ['issue', item.html_url, String(item.number), `new issue #${item.number}: ${item.title}`])),
    ]).catch(() => []);
    stop.abort();
  }
}
