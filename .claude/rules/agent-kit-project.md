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
| `npm run build` | app code, models, configuration, dependencies | Passes without secrets. It ignores type errors, so it says nothing about types. It can rewrite `next-env.d.ts`: `git restore next-env.d.ts`. |
| `cd extension && npm ci && npm run build:chrome && npm run build:firefox` | `extension/`, or `app/` files it imports | Both build. A build does not type-check. |
| `cd extension && npx tsc --noEmit` (after its `npm ci`) | `extension/`, or `app/` files it imports | Errors already exist on the base, in `app/` files: compare with the base, add none. |

`npm test` is a stub. The commands of the past seasons (`2023/`, `2026/`) and the `update:*` data scripts are not checks.

## Full check

A change to anything but Markdown needs the full check. A pull request that only changes Markdown needs none, and no CI pass, though the workflow runs on it too. A reviewer never lists it as not verified.

A CI run stands in for the lead's: workflow `full-check.yml` (`.github/workflows/`), jobs `app` and `extension`, both of which have to pass. It compares lint, types and tests with the pull request's merge base (`scripts/fullCheck/`), so its pass also does not count for a pull request that changes that folder.

Where there is no result to wait for, or a pass does not count, the lead runs it: `npm install`, then `npm run lint`, `npx tsc --noEmit`, the tests and `npm run build` as above, the comparison tests when `scripts/fullCheck/` changed, and both extension builds and the extension's `npx tsc --noEmit` when `extension/` or an `app/` file it imports changed. It passes when nothing fails that does not also fail on the base.

## Implementing

- What `AGENTS.md` ties to a change: `app/2027/top14/CLAUDE.md` for routes, components and APIs there; the extension version bump ("Code style"); tests next to the source ("Tests"); removing a fixed entry from "Known traps".
- Running the app: a port of your own (`npm run dev -- -p 3107`), stopped afterwards.
- A worktree has none of the gitignored files, `.env*`, `.local-data/` and `docs/next-steps.md` (cited by `AGENTS.md`) included. Never copy a `.env*` file into it. Never edit or create `docs/next-steps.md` there, the change would be silently lost: put what should be added to it in your report. Read it in the main tree, never write it there; the implementer stays in its worktree, so the lead puts the relevant part in its brief. Without secrets, `/`, `/signin` and `/2023` load under `npm run dev`, and the `/2027/top14` pages redirect to the sign-in. To open them, copy the main tree's `.local-data/` into the worktree's (read the main tree only), run `npm run dev:local -- -p <port>` and use "Continue as local admin" on `/signin` (`docs/local-dev.md`). The copy is personal data: it stays gitignored, and nothing from it goes into a commit, a pull request or a comment. Never follow the allrugby links on those pages. The server's requests to outside services fail there: a change that needs one, the real Blob store or Google sign-in is reported as not verified, with what the user should look at.
- The files under `.claude/` that the kit writes (`agent-kit/`, `hooks/`, `agents/`, `agent-gh.mjs`, `agent-cleanup.mjs`, `rules/agent-kit.md`) are never edited by hand: they are updated by installing a newer version of the kit and running `npx --no agent-kit sync`.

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
