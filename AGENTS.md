# AGENTS.md

## What this is

A personal tool for playing **La Grande Mêlée** (LGM), the Midi Olympique fantasy Top 14 game. For each round:

1. Player stats are pulled from the LGM API. Each player's **individual** points are computed from raw match stats, separately from the **team** points the game awards for the match result.
2. The user predicts the margin of every fixture.
3. Expected score = average individual points + predicted team points × (average minutes / 80). Starter and substitute appearances are averaged separately.
4. MiniZinc picks the best squad. That squad is the one entered in LGM.

A wrong number here costs real game points and usually looks plausible on screen. Check solver inputs and outputs, not just that the page renders.

## Where things are

| Path | Contents |
| --- | --- |
| `app/2027/top14/` | **Current season (26/27)** UI. Folders are named for the year the season ends. Route docs are in its `CLAUDE.md`. |
| `2027/top14/minizinc/` | Models, DZN builders, result parsing, CLI scripts |
| `2027/top14/data/rounds.js` | Generated fixtures and results (26 rounds). Committed; do not hand-edit. Later results and kick-off times are saved by the extension and added by `getFixtures` (`app/lib/resultsStore.ts`). |
| `app/lib/`, `app/api/`, `auth.ts` | Vercel Blob storage, API routes, Google sign-in (and a local one for development), teamsheet extraction by LLM |
| `extension/` | Browser extension (WXT) that refreshes the user's player snapshot |
| `.github/workflows/full-check.yml`, `scripts/fullCheck/` | The full check of each pull request: lint, types and tests compared with the merge base, and the builds |
| `2023/`, `2026/`, `app/2023/`, `app/2026/` | Past competitions. Leave alone unless asked. The current backtest reads `2026/top14/data/rounds.js` and `lineups.js`. |

The flow for the weekly pick is [TeamBuilder.tsx](app/2027/top14/team-builder/TeamBuilder.tsx) → [getDznFromStats.js](2027/top14/minizinc/getDznFromStats.js) → [fantasy_total.mzn](2027/top14/minizinc/fantasy_total.mzn).

## Commands

```bash
npm install                      # also copies the MiniZinc wasm into public/
npm run dev                      # http://localhost:3000
npm run dev:local                # this computer only, local data, sign-in without Google ("Local data")
npm run build
npm run lint                     # ESLint with Next's rules, the extension included, past seasons not
npx tsx --test "app/**/*.test.ts" "2027/**/*.test.ts"
npx tsx --test "scripts/fullCheck/*.test.ts"   # the CI comparison's own tests
npx tsc --noEmit                 # leaves tsconfig.tsbuildinfo behind; delete it
cd 2027/top14 && npm run update:rounds    # regenerate data/rounds.js; stops on an API error
cd 2027/top14 && npm run update:lineups   # data/lineups.js: only to backfill; saved admin teamsheets with numbers are used too
cd 2027/top14 && npm run update:lineups -- 2026   # last season's, into 2026/top14/data/lineups.js
cd extension && npm run build:firefox     # or build:chrome
```

- `npm run lint` reports findings that already exist, so it exits non-zero; compare before and after your change. `next build` does not lint.
- There is no `npm test`. The root `mz:*` scripts are left over from 2023.
- `next build` ignores type errors (`next.config.js`), so a green build proves nothing about types.
- As of 2026-12-04, three tests in `getDzn.test.ts` fail: they expect `getDzn` to add empty players, but `solver/page.tsx` does that now. `tsc` also reports errors, including in current-season app code, `app/lib`, `auth.ts` and both `getDznFromStats.test.ts` files; compare before and after your change.
- A native `minizinc` with HiGHS can check a model against a generated `.dzn` without the browser.

Ideas to improve scores, with the evidence so far: [docs/next-steps.md](docs/next-steps.md).

## Domain rules

**Projection formula** lives in [projectPlayer.ts](app/2027/top14/team-builder/projectPlayer.ts). `maxRound` limits the history used (`undefined` = all, `0` = none).

**Backtest** at `/2027/top14/admin/backtest` is how to judge a change to the projection. The "blended" formula applies in the team builder only to players with 0 or 1 appearance (`team-builder/thinRecord.ts`), starters and bench (each can be switched off); blending everyone was tested and rejected. A starter's score is one formula, `STARTER_FORMULA` (`team-builder/builderSettings.ts`): price pull, home and margin (`team-builder/venueModifier.ts`), slump, thin records, wet and referee, adopted together and reviewed from round 12; the starters' slump, thin-record, wet and referee settings leave bench scores unchanged. Starters are by default pulled toward what their price implies (`team-builder/priceShrink.ts`), which replaces the thin-record mix where there is a price. The shirt-number modifier (`team-builder/shirtModifier.ts`) is used by nothing: it did not pick better teams, its team builder setting is gone and no backtest table compares it. The backtest needs an up-to-date player snapshot, and actual results (saved by the extension, or in `rounds.js`). Its solved scores are saved and reused: a change to the projection, an experiment, the solver model or its inputs must bump `RESULTS_VERSION` (`app/2027/top14/admin/backtest/savedResults.ts`), `STARTER_FORMULA.revision` for the starters' formula, or one experiment's `version`, else the backtest keeps showing the old scores.

**Squad indices** (everywhere): 0–14 starters, 15 supersub, 16–17 subs, 18–20 reserves (UI only, never sent to the solver).

**Weights** in `fantasy_total.mzn`: starter 1×, captain 2× (never the supersub or a sub), supersub `max(3 × sub score, 0.5 × starter score)`, subs 0.5×.

**Limits:** 4 players per club, per-position caps over the 18 picked, optional budget.

**Position ids:** 5 fullback, 6 wing, 7 centre, 8 fly-half, 9 scrum-half, 10 back row, 11 lock, 12 prop, 13 hooker. Stats code uses the string keys (`lib_arriere`, …) in `position`; the solver uses the numeric `id_position`.

**Two models, two slot orders.** `fantasy_total.mzn` (team builder, tournament) starts at fullback. `fantasy.mzn` (round solver) starts at the props. `parseResult.js` assumes the `fantasy.mzn` order.

**Solver pool** ([getSolverPool.ts](app/2027/top14/team-builder/getSolverPool.ts)): club and position filters are chart-only. The owner filter, teamsheet filter, reserves and exclusions limit the solver. Locked players are always included. With the teamsheet filter on, clubs without a teamsheet are left out and the UI warns.

**Budget** in `fantasy_total.mzn`: `-1` means no limit, `0` is a real limit. `fantasy.mzn` applies it only when above 0.

**Extension "Teamsheets only"** refreshes the players on the admin teamsheets of the game's open round, served by `/api/me?round=N`. The extension reads the round and the user's team id from the game's `journee` endpoint, not from the app's admin setting.

**Rounds** are 1-based in storage, UI and API, and 0-based inside `getDzn`, `parseResult` and `params.ts`.

**Score scale:** `params.ts` multiplies API points by 20. Divide by 20 for totals, 40 for weighted per-slot lines.

**The same constants are repeated** in the `.mzn` files, `getDzn*.js` and `slots.ts` (formation, position caps, club limit). Change them together.

## Data

- Everything lives in one **public** Vercel Blob store: per-user player snapshot, per-user expected results, per-user solved backtest scores (per season), one global admin file (current round, teamsheets, best teams).
- The backtest page also reads last season's snapshot, `players/2026/{BLOB_PREFIX}<userId>.json` (nothing in the app writes it), and saves its scores apart, under `backtest/2026/`.
- A user's real fantasy teams are saved there too (`app/lib/myTeams.ts`), by the extension's "Save my picks". Personal data never goes in the repository.
- Bookmaker margins come from OddsPapi (`ODDSPAPI_KEY`) through the admin page and live in the same store, one blob per round. The key is sent in the URL: never log request URLs. Do not commit downloaded odds.
- Local development must set `BLOB_PREFIX=dev/`. The admin file key ignores the prefix, so **local admin saves overwrite production**.
- `setAdminData` and expected-results saves are read-modify-write over a CDN-cached blob. `getAdminData` falls back to seed data when the read returns nothing, and a save would then persist that seed. Be careful touching this.
- `teamsheets.ts` only seeds round 1. Later teamsheets are in the admin blob.
- Never print or commit `.env*` contents or LGM tokens.
- The GitHub repository is public.

## Known traps (unfixed as of 2026-12-04)

Remove an entry when you fix it.

- The solver does not apply the min/max teamsheet counts shown on the chart, so it can pick players with very few appearances.
- The captain lock is not sent to the solver and is overwritten by its choice.
- A fixture with no predicted margin counts as a draw (the team builder warns).
- The tournament solver page shows a scrambled order and round-1 points instead of season totals.
- "Count stats until" has no options because `bestTeams.ts` is empty.
- Rounds above 26 have no fixture data and the team builder throws.
- `updatePlayers.ts` (CLI) has drifted: round-1 teamsheets only, `ROUND = '0'`, private-access read of a public store, no `allowOverwrite`.
- `readme.md` and `2027/top14/minizinc/readme.md` describe the 2023 World Cup tool. `docs/local-dev.md` is partly stale.

## Local data

**Look in `.local-data/` before reading the blob store.** Player snapshots:

- This season (26/27): `.local-data/players/2027/dev/<userId>.json`.
- Last season (25/26): `.local-data/players/2026/dev/<userId>.json`, rounds 1–21, stat labels already translated to the `lib_` keys. Fixtures are in `2026/top14/data/rounds.js`, lineups with shirt numbers in `2026/top14/data/lineups.js`. The backtest page replays it from this file under `npm run dev:local`. Test ideas on both seasons; see "Using last season's data" in [docs/next-steps.md](docs/next-steps.md).

With `LOCAL_DATA_DIR=.local-data` in `.env.development.local`, `npm run dev` keeps all data in that gitignored folder instead of the store (`app/lib/blob.ts`; import `get` and `put` from there, never from `@vercel/blob`). To refresh players into it, load the extension built by `cd extension && npm run build:firefox:local` (or `build:chrome:local`), in `extension/.output/*-localapp`. Remove the line, and use the usual build, to go back.

**Opening the pages without Google** (the opted-in local-admin sign-in for agents under "Local test sign-ins" and "Opening the pages" in `.claude/rules/agent-kit-project.md`): `npm run dev:local -- -p <port>` starts the app on `127.0.0.1` with `.local-data/` and offers "Continue as local admin" on `/signin`. It needs no `.env*` file and uses no real account or password. A worktree has no `.local-data/`: copy the main folder's `.local-data/` into the worktree's gitignored `.local-data/` first (the main source is only read and never written); saves stay in the copy. Nothing from the copy, including screenshots, figures, logs, paths and aggregates, leaves this computer or goes into a commit, pull request or comment. How it works and what it blocks: [docs/local-dev.md](docs/local-dev.md).

## Blob quota

The store is on Vercel's Hobby plan: **2,000 Advanced Operations a month** (`list`, `put`, `copy`; browsing the store in the Vercel dashboard counts too). Going over blocks the whole store for 30 days, and the live app with it. This happened on 2026-12-10: one-off analysis scripts called `list()` for every file they read.

- Never call `list()`. Keys are predictable: read with `get(key, { access: 'public' })`, as `app/lib` does.
- Analysis and backtest scripts: download each blob once into a gitignored or temporary local copy, and read that copy in every later run. No cache-busting (`?t=`).
- Never write to the store (`put`, `copy`) from a script without asking the user.
- In the app, save shared data through `putIfChanged` (`app/lib/putIfChanged.ts`), and upload without `multipart`.
- Before adding a `put` or `list` to the app or extension, count how often it will run. Never in a loop, a page render or a schedule without the user's agreement.
- If the store answers "Your store is blocked", stop retrying and tell the user.

## allrugby.com

Its `robots.txt` blocks AI crawlers. Agents must not fetch the site. The importer and `update:lineups` are for the user to run, with their own user agent and one request at a time.

## Code style

- Top-down layout: entry point at the top, helpers at the bottom. Move helpers to a sibling `*Util.ts` / `utils.ts` once they grow or are reused.
- Search for an existing helper before writing one. Player-name matching goes through `matchesName` in [statsUtil.ts](app/2027/top14/statsUtil.ts).
- Keep `app/2027/top14/CLAUDE.md` up to date when you change routes, components or APIs there.
- Bump the extension version with any change that alters its build, including changes to `app/` files it imports: `cd extension && npm version patch --no-git-tag-version`. Once per unreleased change is enough.

## Tests

- `node:test` + `node:assert/strict`, next to the source as `*.test.ts`.
- Test invariants a later edit could silently break: solver pool shape, scoring and branching tables, name matching. Skip trivial getters, React rendering and wrappers.
- Prefer extracting a pure function from a component over mocking the component (see `getSolverPlayer.ts`).
- `describe` / `it`, one assertion focus per `it`, a `makeX(overrides)` factory instead of repeated fixtures, test names that describe behaviour.
- Import `.js` modules with the `.js` extension in the specifier.
