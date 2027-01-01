# Project file

This file is the project's: `agent-kit sync` created it and never rewrites it. It holds what the shared workflow (`.claude/rules/agent-kit.md`) and the agent roles leave to the project. `AGENTS.md` is binding too.

## Product

A personal tool for picking a team in La Grande Mêlée, a fantasy Top 14 game: a Next.js app, a browser extension and MiniZinc models. What the app shows, how it projects points and picks a team, and whether an experiment is adopted are the user's to decide. In the shared workflow and roles, the user of the product is whoever uses the app or the extension.

## Commands and checks

In a fresh clone or worktree, `npm install` first (it also copies the MiniZinc wasm into `public/`). After the last edit:

| Command | After changing | Result to expect |
| --- | --- | --- |
| `npx tsc --noEmit` | TypeScript or JavaScript outside `extension/`, or dependencies | Errors already exist on the base: compare with the base, add none. Delete `tsconfig.tsbuildinfo` afterwards. |
| `npx tsx --test "app/**/*.test.ts" "2027/**/*.test.ts"` | `app/`, `2027/`, or dependencies | Three tests of `getDzn.test.ts` already fail on the base: no other may. |
| `npx tsx --test "scripts/fullCheck/*.test.ts"` | `scripts/fullCheck/` | All pass. |
| `npm run lint` | TypeScript or JavaScript, `eslint.config.mjs`, or dependencies | Errors and warnings already exist on the base, so it exits non-zero: compare with the base by file and rule, add none. |
| `npm run build` | app code, models, configuration, dependencies | Passes without secrets. It ignores type errors, so it says nothing about types. |
| `cd extension && npm ci && npm run build:chrome && npm run build:firefox` | `extension/`, or `app/` files it imports | Both build. A build does not type-check. |
| `cd extension && npx tsc --noEmit` (after its `npm ci`) | `extension/`, or `app/` files it imports | Errors already exist on the base, in `app/` files: compare with the base, add none. |

`npm test` is a stub. The commands of the past seasons (`2023/`, `2026/`) and the `update:*` data scripts are not checks.

## Full check

A change to anything but Markdown needs the full check. A pull request that only changes Markdown needs none, and no CI pass, though the workflow runs on it too. A reviewer never lists it as not verified.

The check is CI's: workflow `full-check.yml` (`.github/workflows/`), jobs `app` and `extension`. Both have to succeed on the exact final head, again after every head or base update ("Merging" in the workflow). Pending jobs are awaited. A failed, timed-out, cancelled or dependency-skipped job goes back to the implementer, and no local run overrides it.

These are not a pass: CI that is missing, absent or unavailable; a job skipped for another reason than a dependency; a change to the CI workflow or a repository-local reusable workflow or action; and a direct runner change, which here is any change under `scripts/fullCheck/` (it compares lint, types and tests with the pull request's merge base). Such a pull request gets a warning on it and in the review record, a graded "Not verified" item and the label `needs-human-review`, and waits for the user.

A local run is optional, reported separately and never a pass: `npm install`, then the commands of "Commands and checks".

## Implementing

- What `AGENTS.md` ties to a change: `app/2027/top14/CLAUDE.md` for routes, components and APIs there; the extension version bump ("Code style"); tests next to the source ("Tests"); removing a fixed entry from "Known traps".
- Running the app: a port of your own (`npm run dev -- -p 3107`), stopped afterwards, or after the review when it may need the pages ("Opening the pages").
- A worktree has none of the gitignored files, `.env*`, `.local-data/` and `docs/next-steps.md` (cited by `AGENTS.md`) included. Never copy a `.env*` file into it. Never edit or create `docs/next-steps.md` there, the change would be silently lost: put what should be added to it in your report. Read it in the main tree, never write it there; the implementer stays in its worktree, so the lead puts the relevant part in its brief. Without secrets, `/`, `/signin` and `/2023` load under `npm run dev`, and the `/2027/top14` pages redirect to the sign-in. For the opted-in local-admin procedure in "Local test sign-ins" and "Opening the pages", copy the main tree's `.local-data/` into the worktree's gitignored `.local-data/` (the main source is only read and never written), run `npm run dev:local -- -p <port>` and use "Continue as local admin" on `/signin` (`docs/local-dev.md`). Any copy of `.local-data/` is personal data: it stays gitignored, and nothing from the copy or its derived content—including screenshots, figures, logs, paths and aggregates—leaves this computer or goes into a commit, a pull request or a comment. Never follow the allrugby links on those pages. The server's requests to outside services fail there: a change that needs one, the real Blob store or Google sign-in is reported as not verified, with what the user should look at.
- Never edit by hand what the agent kit writes: everything in `.claude/agent-kit/`, and any file or block whose first lines say that `npx --no agent-kit sync` writes it. To change it, install a newer version of the kit and run that command.

### Local test sign-ins

**Continue as local admin** is opted in for agents under `npm run dev:local -- -p <port>`. Its server runs on this computer at `127.0.0.1`; there is no real account and no real password. The source is `.local-data/` in the main folder: it is only read and never written. The copy is the worktree's gitignored `.local-data/`; saves stay in that copy. This narrow opt-in is for a local, gitignored copy of the user's own real data, not a general project-file power to loosen the shared rules.

Nothing from the copy leaves this computer, including derived screenshots, figures, logs, paths and aggregates. Existing commit, pull-request, comment, screenshot and private-data restrictions still apply; in particular, no local screenshot path or other derived personal-data content goes into a commit, pull request or comment. The existing project-named local test sign-in with no real password and no real data remains allowed. No automatic deletion of the copy is required.

No browser-profile, sync or online-service sign-in is allowed; an online service is a service outside this computer. The project-named local test sign-ins are permitted because each server is on this computer, not because of an exception to the online-service ban, and browser-profile and sync sign-in remain forbidden even for those local exceptions. Never launch Microsoft Edge. Any other Chromium launch requires a new, empty, throwaway `--user-data-dir` and `--disable-sync`.

Binding project instructions and prohibitions override `.worktreeinclude`: protected files must not be listed, and listing a file does not authorize copying it. The copy command does not check those instructions or prohibitions; review the list before copying. The runtime hook does not read this project file and does not enforce data locality, read-only sources or project configuration; it is not a sandbox.

## Opening the pages

**The local-admin sign-in is active under "Local test sign-ins".** Agents may use "Continue as local admin", open signed-in pages and copy `.local-data/` only by the procedure below and with every limit in that subsection. The server is on this computer at `127.0.0.1`; there is no real account or password, the main folder's `.local-data/` is read-only, and the worktree's copy is gitignored.

The implementer and the reviewers open the pages that need no sign-in (`/`, `/signin`, `/2023`) when a change needs it: as below, but with `npm run dev` in place of `npm run dev:local` (in the stop command too) and no copy of the data. The script then finds no local admin button and signs in nothing.

**The server is the implementer's.** It copies the main folder's `.local-data/` (`cp -rp`) into the worktree's gitignored `.local-data/`, only reads the source and never writes it, and runs `dev:local` as in "Implementing". When a review may need the pages, it starts the server so that it outlives its run, from PowerShell, leaves it running, and reports the URL, the port, the process id and the path of the script below:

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

**The browser** is a headless Chrome with a new, empty, throwaway profile each time, passed with `--user-data-dir` and `--disable-sync`, never Edge ("Browsers" in the workflow and "Local test sign-ins"). The implementer saves this script as `page.mjs` in a new temporary folder outside the tree; a reviewer runs that file. It needs Node 22 or later and no package:

```bash
node <folder>/page.mjs http://127.0.0.1:3107/2027/top14/team-builder "<JavaScript to run in the page>" <folder>/page.png
```

It signs in as local admin, opens the page, prints the console's errors and warnings and what the JavaScript returns locally, takes a full-page screenshot and closes Chrome. The last two arguments are optional (`""` to skip the JavaScript). To click, find the element by its text and allow time for the result, up to 45 s after "Solve team":

```js
(async () => {
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Solve team').click();
  await new Promise((r) => setTimeout(r, 45000));
  return document.body.innerText.match(/Total:.*/)?.[0];
})()
```

A console error saying that `dev:local` blocks a request is expected. What saves writes to the local copy, which all share: "Save ...", "Run backtest", "Run experiments", "Solve 2025/26". Only the implementer presses it, when the change is about it; a reviewer never does, and lists what it could not see under "Not verified". Nobody follows the allrugby links, reviewers included (`AGENTS.md`, "allrugby.com"). The screenshots show personal data: they stay in the temporary folder. No screenshot path, figure, log or other derived personal-data content from them or the local-data copy goes into a commit, a pull request or a comment; nothing from the copy, including paths and aggregates, leaves this computer.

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
