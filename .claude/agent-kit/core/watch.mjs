// The lead's watch, for a tool that cannot run the shell loop of roles/lead-watch.md: waits for the user's next
// conversation comment or new issue and returns it. Node, so that it runs as a background process in any shell. It only
// reads GitHub, with plain `gh`, and by the same rules as that loop: a comment or issue of the user's account that does
// not start with the marker. A failing `gh` is tried again, so that the watch ends for the user only.

const MARKER = '<!-- agent -->';

/**
 * Returns what to print, once there is something. `repo`: `<owner>/<name>`; `since`: the time of the newest comment read;
 * `seen`: the highest number of the open issues read. `gh(args)` resolves to what `gh` prints, `pause()` waits a turn.
 */
export async function watch({ repo, since, seen, gh, pause }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(since ?? '') || !/^\d+$/.test(seen ?? '')) {
    throw new Error('usage: watch.mjs <owner>/<name> <time of the newest comment read, as 1970-01-01T00:00:00Z> <highest number of the open issues read, or 0>');
  }
  const attempt = async (args) => { try { return (await gh(args)).trimEnd(); } catch { return null; } };
  let me;
  while (!(me = await attempt(['api', 'user', '--jq', '.login']))) await pause();
  const mine = `def mine: .user.login == "${me}" and ((.body // "") | startswith("${MARKER}") | not);`;
  for (;;) {
    const comments = await attempt(['api', '--paginate', `repos/${repo}/issues/comments?since=${since}&per_page=100`,
      '--jq', `${mine} .[] | select(mine and .created_at > "${since}") | "\\(.created_at) \\(.html_url)\\n\\(.body)"`]);
    const issues = comments === null ? null : await attempt(['api', `repos/${repo}/issues?per_page=100`,
      '--jq', `${mine} .[] | select(mine and .pull_request == null and .number > ${seen}) | "new issue #\\(.number): \\(.title)"`]);
    if (issues !== null && (comments || issues)) return [comments, issues].filter(Boolean).join('\n');
    await pause();
  }
}
