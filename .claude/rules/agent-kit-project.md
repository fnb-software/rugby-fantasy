# Project file

This file is the project's: `agent-kit sync` created it and never rewrites it. It holds what the shared workflow (`.claude/rules/agent-kit.md`) and the agent roles leave to the project. `AGENTS.md` is binding too.

## Product

A personal tool for picking a team in La Grande Mêlée, a fantasy Top 14 game: a Next.js app, a browser extension and MiniZinc models. What the app shows, how it projects points and picks a team, and whether an experiment is adopted are the user's to decide. In the shared workflow and roles, the user of the product is whoever uses the app or the extension.

## Commands and checks

In a fresh clone, `npm install` first (it also copies the MiniZinc files into `public/`). In a worktree under the main checkout's `.claude/worktrees`, you may skip `npm install` only when this command passes from the worktree root, with the pull request's base branch or SHA in place of `main`:

```bash
node scripts/checkWorktreeInstall.cjs main
```

The checker compares the worktree's dependency declarations, lifecycle scripts, lockfiles and repository package-manager config (`.npmrc`, Yarn and pnpm files) with that base, including the root and extension files. Unrelated script-only changes are allowed; dependency, lifecycle-script, lockfile and package-manager config changes are not. Global/user package-manager config is not read or changed: a passing check never runs `npm install`, so it cannot alter the validated tree; change that config deliberately and install when needed. The checker also checks the main checkout's root `node_modules` against the root lockfile, detecting missing, stale and extraneous installed packages. Only optional packages whose os/cpu/libc constraints exclude the current host, or which are below such a package, may be absent; workspace links must exist and point to their locked targets. It requires the main root manifest and lockfile to agree with the worktree and rejects any worktree/ancestor `node_modules` for the shared layout. A passing check writes the gitignored `.no-install-main` marker. The copier and Next use the main installation only while that marker and a fresh full validation pass; otherwise they use the worktree's own installation, including after a failed gate followed by `npm install` and for external linked worktrees or CI base checkouts. If the command fails, or the worktree is elsewhere, run `npm install` as before. If it passes, skip the install but explicitly run `npm run copy:mz` in the worktree, because its `postinstall` did not run. After the last edit:

| Command | After changing | Result to expect |
| --- | --- | --- |
| `npx tsc --noEmit` | TypeScript or JavaScript outside `extension/`, or dependencies | Errors already exist on the base: compare with the base, add none. Delete `tsconfig.tsbuildinfo` afterwards. |
| `npx tsx --test "app/**/*.test.ts" "2027/**/*.test.ts" "scripts/*.test.ts"` | `app/`, `2027/`, `scripts/` outside `fullCheck/`, or dependencies | Three tests of `getDzn.test.ts` already fail on the base: no other may. |
| `npx tsx --test "scripts/fullCheck/*.test.ts"` | `scripts/fullCheck/` | All pass. |
| `npm run lint` | TypeScript or JavaScript, `eslint.config.mjs`, or dependencies | Errors and warnings already exist on the base, so it exits non-zero: compare with the base by file and rule, add none. |
| `npm run build` | app code, models, configuration, dependencies | Passes without secrets. It ignores type errors, so it says nothing about types. |
| `cd extension && npm ci && npm run build:chrome && npm run build:firefox` | `extension/`, or `app/` files it imports | Both build. A build does not type-check. |
| `cd extension && npx tsc --noEmit` (after its `npm ci`) | `extension/`, or `app/` files it imports | Errors already exist on the base, in `app/` files: compare with the base, add none. |

`npm test` is a stub. The commands of the past seasons (`2023/`, `2026/`) and the `update:*` data scripts are not checks.

## Full check

A change to anything but Markdown needs the full check. A pull request that only changes Markdown needs none, and no CI pass, though the workflow runs on it too. A reviewer never lists it as not verified.

A CI run stands in for the lead's: workflow `full-check.yml` (`.github/workflows/`), jobs `app` and `extension`, both of which have to pass. It compares lint, types and tests with the pull request's merge base (`scripts/fullCheck/`), so its pass also does not count for a pull request that changes that folder.

Where there is no result to wait for, or a pass does not count, the lead runs it: `npm install`, then `npm run lint`, `npx tsc --noEmit`, the tests and `npm run build` as above, the comparison tests when `scripts/fullCheck/` changed, and both extension builds and the extension's `npx tsc --noEmit` when `extension/` or an `app/` file it imports changed. It passes when nothing fails that does not also fail on the base.

## Implementing

- What `AGENTS.md` ties to a change: `app/2027/top14/CLAUDE.md` for routes, components and APIs there; the extension version bump ("Code style"); tests next to the source ("Tests"); removing a fixed entry from "Known traps".
- Running the app: a port of your own (`npm run dev -- -p 3107`), stopped afterwards, or after the review when it may need the pages ("Opening the pages").
- A worktree has none of the gitignored files, `.env*`, `.local-data/` and `docs/next-steps.md` (cited by `AGENTS.md`) included. Never copy a `.env*` file into it. Never edit or create `docs/next-steps.md` there, the change would be silently lost: put what should be added to it in your report. Read it in the main tree, never write it there; the implementer stays in its worktree, so the lead puts the relevant part in its brief. Without secrets, `/`, `/signin` and `/2023` load under `npm run dev`, and the `/2027/top14` pages redirect to the sign-in. To open them, copy the main tree's `.local-data/` into the worktree's (read the main tree only), run `npm run dev:local -- -p <port>` and use "Continue as local admin" on `/signin` (`docs/local-dev.md`). The copy is personal data: it stays gitignored, and nothing from it goes into a commit, a pull request or a comment. Never follow the allrugby links on those pages. The server's requests to outside services fail there: a change that needs one, the real Blob store or Google sign-in is reported as not verified, with what the user should look at.
- The files under `.claude/` that the kit writes (`agent-kit/`, `hooks/`, `agents/`, `agent-gh.mjs`, `agent-cleanup.mjs`, `rules/agent-kit.md`) are never edited by hand: they are updated by installing a newer version of the kit and running `npx --no agent-kit sync`.

## Opening the pages

The implementer and the reviewers open the app's pages when a change needs it.

**The server is the implementer's.** It copies `.local-data/` (`cp -rp`) and runs `dev:local` as in "Implementing". When a review may need the pages, it starts the server so that it outlives its run, from PowerShell, leaves it running, and reports the URL, the port, the process id and the path of the script below:

```powershell
if (Get-NetTCPConnection -LocalPort 3107 -State Listen -ErrorAction SilentlyContinue) { throw 'port 3107 is taken' }
$id = (Start-Process cmd.exe -ArgumentList '/c','npm run dev:local -- -p 3107' -WorkingDirectory '<worktree>' -RedirectStandardOutput "$env:TEMP\dev-3107.log" -WindowStyle Hidden -PassThru).Id
Start-Sleep 10; Get-Content "$env:TEMP\dev-3107.log"; $id   # the log has to say "Ready"
```

Once the review is over, the lead asks the implementer to stop it. The id is checked first, as Windows reuses them; `/T` also stops the processes the server started:

```powershell
if ((Get-CimInstance Win32_Process -Filter 'ProcessId=<id>').CommandLine -like '*dev:local -- -p 3107*') { taskkill /PID <id> /T /F } else { 'not my server: nothing stopped' }
```

A reviewer starts no server and copies no data: if it needs the pages and none is running, it says so under "Not verified", and the lead asks the implementer for one.

**The browser** is a headless Chrome with a new, empty profile each time, never Edge ("Browsers" in the workflow). The implementer saves this script as `page.mjs` in a new temporary folder outside the tree; a reviewer runs that file. It needs Node 22 or later and no package:

```bash
node <folder>/page.mjs http://127.0.0.1:3107/2027/top14/team-builder "<JavaScript to run in the page>" <folder>/page.png
```

It signs in as local admin, opens the page, prints the console's errors and warnings and what the JavaScript returns, takes a full-page screenshot and closes Chrome. The last two arguments are optional (`""` to skip the JavaScript). To click, find the element by its text and allow time for the result, up to 45 s after "Solve team":

```js
(async () => {
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Solve team').click();
  await new Promise((r) => setTimeout(r, 45000));
  return document.body.innerText.match(/Total:.*/)?.[0];
})()
```

A console error saying that `dev:local` blocks a request is expected. What saves writes to the local copy, which all share: "Save ...", "Run backtest", "Run experiments", "Solve 2025/26". Only the implementer presses it, when the change is about it; a reviewer never does, and lists what it could not see under "Not verified". Nobody follows the allrugby links, reviewers included (`AGENTS.md`, "allrugby.com"). The screenshots show personal data: they stay in the temporary folder, and neither they nor figures from them go into a commit, a pull request or a comment; give their paths instead.

```js
// node page.mjs <url> [JavaScript to run in the page] [screenshot.png]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, code, shot] = process.argv.slice(2);
const profile = mkdtempSync(join(tmpdir(), 'chrome-'));
const chrome = spawn('C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--disable-sync', '--no-first-run', '--window-size=1400,1000', 'about:blank',
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exited = new Promise((r) => chrome.once('exit', r));
let ws;
let id = 0;
const pending = new Map();
// a command Chrome never answers fails the run, so that it still cleans up
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const limit = method === 'Runtime.evaluate' ? 600000 : 120000;
    const timer = setTimeout(() => reject(new Error(`${method}: no answer`)), limit);
    pending.set(++id, (result) => resolve(result, clearTimeout(timer)));
    ws.send(JSON.stringify({ id, method, params }));
  });
try {
  const portFile = join(profile, 'DevToolsActivePort');
  while (!existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n')) await sleep(200);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = ({ data }) => {
    const { id, method, params, result } = JSON.parse(data);
    if (id) pending.get(id)?.(result);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type))
      console.log(params.type, params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    if (method === 'Runtime.exceptionThrown')
      console.log('exception', params.exceptionDetails.exception?.description?.slice(0, 300));
  };
  const open = async (to) => {
    const { errorText } = await send('Page.navigate', { url: to });
    if (errorText) throw new Error(`${to}: ${errorText}`);
    await sleep(8000);
  };
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    return exceptionDetails?.exception?.description ?? result.value;
  };
  await send('Page.enable');
  await open(new URL('/signin', url).href);
  await run(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Continue as local admin'))?.click()`);
  await sleep(5000);
  await send('Runtime.enable');
  await open(url);
  if (code) {
    console.log(await run(code));
    await sleep(3000);
  }
  if (shot) {
    const { data } = await send('Page.captureScreenshot', { captureBeyondViewport: true });
    writeFileSync(shot, Buffer.from(data, 'base64'));
  }
} finally {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
  await Promise.race([exited, sleep(5000)]);
  chrome.kill();
  await exited;
  ws?.close();
  await sleep(2000); // Chrome's other processes let go of the profile
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
```

## Correctness review

- A wrong number that looks plausible on screen: scoring, projection, solver inputs and outputs, the items of "Domain rules" in `AGENTS.md` (slot orders, 1-based and 0-based rounds, the score scale, constants repeated in the `.mzn` files, `getDzn*.js` and `slots.ts`).
- Type errors the change adds: the build hides them.
- Blob operations: no `list()`, no `put` in a loop, render or schedule ("Blob quota"); a save that could persist seed or stale data over saved data.
- An API route that writes, or returns a user's data, without checking the session or the admin role; a secret or token that can reach a log, the client or the repository.

## Project rules review

- `app/2027/top14/CLAUDE.md` matches the routes, components and APIs, and the in-app explanations of the backtest tables stay true.
- `AGENTS.md` and `docs/` match the change (commands, known traps, data, local setup).
- "Code style", "Tests", "Blob quota" and "allrugby.com" in `AGENTS.md`; the extension version bump.
- The repository is public: no personal data, player snapshot, team, odds, article text or token in it.
- Past competitions (`2023/`, `2026/`, `app/2023/`, `app/2026/`) are untouched unless the brief asks.

## Human review and documentation

A human must also look at a change that changes, or may change:

- what the app or extension shows, scores, projects or picks, the models and generated data included;
- stored data: blob keys and formats, what is read or written and how often, what the extension uploads;
- sign-in and authorisation (`auth.ts`, allowlists, the admin guard, the extension's permissions);
- requests to outside services (the game, allrugby, the league, OddsPapi, weather, the LLM providers);
- hosting and deployment (Vercel, `next.config.js`).

No documentation besides Markdown.

## Lead

- No pull request reports.
- Merging to `main` deploys to Vercel production: a merged change is live at once.
- Queue changes that both bump the extension version, or both regenerate a data file (`data/rounds.js`, `data/lineups.js`).
- The GitHub App is `fnb-gh-agents`. It lacks the `workflows` permission: a branch that changes `.github/workflows/` is pushed by the user.
