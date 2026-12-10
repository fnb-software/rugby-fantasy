import { put } from '@vercel/blob/client';
import {
  searchPlayersPage,
  fetchPlayerStats,
  fetchJournee,
  fetchTeamSheet,
  fetchLeaders,
  fetchRoundMatches,
  type Journee,
  type Player,
} from '../../shared/api';
import { buildTeamsheetIndex } from '../../shared/teamsheetsIndex';
import type { Teamsheet } from '../../../app/2027/top14/teamsheets';
import { matchesName } from '../../../app/2027/top14/statsUtil';
import { trimSlot } from '../../../app/2027/top14/myTeam';
import { trimMatch } from '../../../app/2027/top14/results';

declare const __APP_URL__: string;
const APP_URL = __APP_URL__;
const LG_MELEE_URL = 'https://lagrandemelee.midi-olympique.fr/';

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const els = {
  authLg: $<HTMLSpanElement>('auth-lg'),
  authApp: $<HTMLSpanElement>('auth-app'),
  signInLg: $<HTMLButtonElement>('sign-in-lg'),
  signInApp: $<HTMLButtonElement>('sign-in-app'),
  round: $<HTMLSpanElement>('round'),
  mode: $<HTMLSelectElement>('mode'),
  run: $<HTMLButtonElement>('run'),
  savePicks: $<HTMLButtonElement>('save-picks'),
  statusText: $<HTMLParagraphElement>('status-text'),
  barRow: $<HTMLDivElement>('bar-row'),
  bar: $<HTMLProgressElement>('bar'),
  barText: $<HTMLSpanElement>('bar-text'),
  lastRefresh: $<HTMLParagraphElement>('last-refresh'),
};

const SNAPSHOT_KEY = 'players_snapshot';
const TOKEN_KEY = 'auth_token';
const LAST_REFRESH_KEY = 'last_refresh_at';

let lgAuthOk = false;
let appAuthOk = false;
// From the game, null until it answers
let journee: Journee | null = null;
// Teamsheets saved in the app admin for the current round.
let currentTeamsheets: Record<string, Teamsheet> = {};

const updateRunGate = () => {
  const ready = lgAuthOk && appAuthOk && journee != null;
  els.run.disabled = !ready;
  els.savePicks.disabled = !ready;
};

const setJournee = (value: Journee | null) => {
  journee = value;
  els.round.textContent = value ? String(value.round) : '—';
  updateRunGate();
};

const setLgAuth = (ok: boolean) => {
  lgAuthOk = ok;
  els.authLg.classList.toggle('dot-green', ok);
  els.authLg.classList.toggle('dot-red', !ok);
  els.authLg.title = ok
    ? 'lagrandemelee: signed in'
    : 'lagrandemelee: open the site and log in';
  els.signInLg.hidden = ok;
  updateRunGate();
};

const setAppAuth = (ok: boolean) => {
  appAuthOk = ok;
  els.authApp.classList.toggle('dot-green', ok);
  els.authApp.classList.toggle('dot-red', !ok);
  els.authApp.title = ok
    ? 'App: signed in'
    : 'App: sign in to upload your snapshot';
  els.signInApp.hidden = ok;
  updateRunGate();
};

const setStatus = (text: string, kind?: 'success' | 'error' | 'muted') => {
  els.statusText.textContent = text;
  els.statusText.classList.remove('success', 'error', 'muted');
  if (kind) els.statusText.classList.add(kind);
};

const setProgress = (value: number, total: number, label: string) => {
  els.barRow.hidden = false;
  els.bar.value = value;
  els.bar.max = Math.max(total, 1);
  els.barText.textContent = `${value}/${total} ${label}`;
};

const hideProgress = () => {
  els.barRow.hidden = true;
};

const formatTime = (ts: number) => new Date(ts).toLocaleString();

const semaphore = (limit: number) => {
  let inFlight = 0;
  const queue: Array<() => void> = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (inFlight >= limit) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    inFlight++;
    try {
      return await fn();
    } finally {
      inFlight--;
      const next = queue.shift();
      if (next) next();
    }
  };
};

const fetchAllPlayers = async (
  token: string,
  round: string,
  estimatedTotal: number,
): Promise<Player[]> => {
  let pageIndex = 0;
  let batch: Player[] = [];
  const players: Player[] = [];
  do {
    batch = await searchPlayersPage(token, round, pageIndex);
    players.push(...batch);
    setProgress(
      players.length,
      Math.max(estimatedTotal, players.length + 50),
      'players loaded',
    );
    pageIndex++;
  } while (batch.length === 10);
  setProgress(players.length, players.length, 'players loaded');
  return players;
};

const checkAppAuth = async (
  round: number | undefined,
): Promise<{
  ok: boolean;
  teamsheets?: Record<string, Teamsheet>;
}> => {
  try {
    const query = round ? `?round=${round}` : '';
    const res = await fetch(`${APP_URL}/api/me${query}`, {
      credentials: 'include',
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as {
      teamsheets?: Record<string, Teamsheet>;
    };
    return { ok: true, teamsheets: body.teamsheets };
  } catch {
    return { ok: false };
  }
};

const uploadPlayersToApp = async (players: Player[]) => {
  const tokenRes = await fetch(`${APP_URL}/api/players/upload-token`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!tokenRes.ok) {
    const body = await tokenRes.text().catch(() => '');
    throw new Error(`Token request failed (HTTP ${tokenRes.status}): ${body}`);
  }
  const { clientToken, pathname, local } = (await tokenRes.json()) as {
    clientToken: string;
    pathname: string;
    // an app keeping its data in local files takes the players itself
    local?: boolean;
  };
  if (local) {
    const res = await fetch(`${APP_URL}/api/players`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(players),
    });
    if (!res.ok) throw new Error(`Upload failed (HTTP ${res.status})`);
    return { ok: true, count: players.length };
  }

  await put(pathname, JSON.stringify(players), {
    access: 'public',
    contentType: 'application/json',
    token: clientToken,
    // not multipart: each part would count as one more Advanced Operation
  });

  return { ok: true, count: players.length };
};

// Sends the app the kick-off times and match results it lacks, for an admin. Returns what to add to
// the status; a failure is returned, not thrown, so the players stay uploaded.
const saveResults = async (token: string): Promise<string> => {
  try {
    const url = `${APP_URL}/api/results`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { missing } = (await res.json()) as { missing: number[] };
    if (!missing.length) return '';

    setStatus(`Fetching fixtures of rounds ${missing.join(', ')}…`);
    const rounds: Record<string, unknown[]> = {};
    for (const round of missing) {
      rounds[round] = (await fetchRoundMatches(token, round)).map(trimMatch);
    }
    const saved = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rounds }),
    });
    if (!saved.ok) throw new Error(`save: HTTP ${saved.status}`);
    const body = (await saved.json()) as { saved: number; unknown: number };
    if (body.unknown) {
      throw new Error(`${body.unknown} matches are not in the app's fixtures`);
    }
    return `, fixtures updated, ${body.saved} match results`;
  } catch (err) {
    return `. Fixtures not saved: ${(err as Error).message}`;
  }
};

const run = async () => {
  els.run.disabled = true;
  setStatus('Starting…', 'muted');
  hideProgress();

  try {
    if (!journee) throw new Error('Current round not loaded.');
    const round = String(journee.round);
    const mode = els.mode.value as 'teamsheets' | 'all';
    const stored = await browser.storage.local.get([TOKEN_KEY, SNAPSHOT_KEY]);
    const token = stored[TOKEN_KEY] as string | undefined;
    if (!token)
      throw new Error('No auth token. Open lagrandemelee and log in.');
    const existing = (stored[SNAPSHOT_KEY] as Player[] | undefined) ?? [];

    const teamsheetIndex =
      mode === 'all' ? null : buildTeamsheetIndex(currentTeamsheets);
    let players: Player[];
    let toUpdate: Player[];

    if (teamsheetIndex && existing.length > 0) {
      players = existing;
      toUpdate = existing.filter((p) => {
        const entries = teamsheetIndex.get(p.club);
        return entries?.some((name) => matchesName(p, name)) ?? false;
      });
      setStatus(
        `Reusing ${existing.length} cached, refreshing ${toUpdate.length} from teamsheets…`,
      );
    } else {
      const reason =
        mode === 'all'
          ? 'All-players mode'
          : !teamsheetIndex
          ? `No teamsheets saved for round ${round}`
          : 'No cached snapshot';
      setStatus(`${reason} — fetching full roster…`);
      players = await fetchAllPlayers(token, round, existing.length || 700);
      toUpdate = players;
    }

    setStatus(`Fetching stats for ${toUpdate.length} players…`);
    setProgress(0, toUpdate.length, 'stats');

    const limit = semaphore(10);
    let done = 0;
    const updated = await Promise.all(
      toUpdate.map((p) =>
        limit(async () => {
          const stats = await fetchPlayerStats(token, round, p.id);
          done++;
          setProgress(done, toUpdate.length, 'stats');
          return { ...p, stats } as Player;
        }),
      ),
    );

    const updatedById = new Map(updated.map((p) => [p.id, p]));
    const merged = players.map((p) => updatedById.get(p.id) ?? p);

    setStatus('Uploading to app…');
    const result = await uploadPlayersToApp(merged);

    const now = Date.now();
    await browser.storage.local.set({
      [SNAPSHOT_KEY]: merged,
      [LAST_REFRESH_KEY]: now,
    });

    const results = await saveResults(token);
    const failed = results.includes('not saved:');
    setStatus(
      `${failed ? '✗' : '✓'} Uploaded ${result.count} players (${
        updated.length
      } refreshed)${results}`,
      failed ? 'error' : 'success',
    );
    els.lastRefresh.textContent = `Last refresh: ${formatTime(now)}`;
  } catch (err) {
    setStatus(`✗ ${(err as Error).message}`, 'error');
    hideProgress();
  } finally {
    updateRunGate();
  }
};

// A fantasy team of every round so far. The app does the reading.
// Only the rounds that are over: the current one can still change. The ones the
// app holds already are not asked for again.
const fetchSheets = async (
  token: string,
  idjg: number,
  currentRound: number,
  label: string,
  have: number[] = [],
) => {
  const sheets: Record<string, unknown[]> = {};
  const skipped: number[] = [];
  for (let round = 1; round < currentRound; round++) {
    if (have.includes(round)) continue;
    setProgress(round, currentRound - 1, label);
    const { status, body } = await fetchTeamSheet(token, round, idjg);
    if (status === 401 || status === 403)
      throw new Error('lagrandemelee refused the token. Log in again.');
    const slots = (body as any)?.feuille?.postes;
    if (Array.isArray(slots) && slots.length)
      sheets[round] = slots.map(trimSlot);
    else skipped.push(round);
  }
  return { sheets, skipped };
};

// The teams of the group leaders. A failure is returned, not thrown, so that
// your own picks are still saved.
const fetchTopPicks = async (
  token: string,
  currentRound: number,
  stored: StoredRounds,
  ownIdjg: number,
) => {
  try {
    const top = [];
    for (const leader of await fetchLeaders(token, ownIdjg)) {
      const have = stored.top[leader.idjg] ?? [];
      const { sheets } = await fetchSheets(
        token,
        leader.idjg,
        currentRound,
        `rounds, group ${leader.groupId} #${leader.rank}`,
        have,
      );
      if (!Object.keys(sheets).length && !have.length)
        throw new Error(
          `no team for group ${leader.groupId} #${leader.rank}`,
        );
      top.push({ ...leader, sheets });
    }
    return { top };
  } catch (err) {
    // sent without top, the app keeps the ones it has
    return { top: null, error: (err as Error).message };
  }
};

type StoredRounds = { own: number[]; top: Record<string, number[]> };

// An app that cannot say what it holds gets everything
const fetchStoredRounds = async (): Promise<StoredRounds> => {
  try {
    const res = await fetch(`${APP_URL}/api/my-teams`, {
      credentials: 'include',
    });
    if (res.ok) return (await res.json()) as StoredRounds;
  } catch {
    // ask for everything
  }
  return { own: [], top: {} };
};

// Saves your teams and the group leaders' in the app under your account.
const savePicks = async () => {
  els.savePicks.disabled = true;
  hideProgress();

  try {
    if (!journee) throw new Error('Current round not loaded.');
    const { round: currentRound, idjg } = journee;
    if (!idjg) throw new Error('No fantasy team on this account.');
    const stored = await browser.storage.local.get(TOKEN_KEY);
    const token = stored[TOKEN_KEY] as string | undefined;
    if (!token)
      throw new Error('No auth token. Open lagrandemelee and log in.');

    const inApp = await fetchStoredRounds();
    const { sheets, skipped } = await fetchSheets(
      token,
      idjg,
      currentRound,
      'rounds',
      inApp.own,
    );
    if (!Object.keys(sheets).length && !inApp.own.length)
      throw new Error('No team found for any round.');
    const { top, error } = await fetchTopPicks(token, currentRound, inApp, idjg);

    const res = await fetch(`${APP_URL}/api/my-teams`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      // `before`: the app drops the current round and later, even if stored
      body: JSON.stringify({
        ...sheets,
        before: currentRound,
        ...(top ? { top } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Save failed (HTTP ${res.status})`);

    const { count, unreadable, topCount } = (await res.json()) as {
      count: number;
      unreadable: number[];
      topCount: number;
    };
    skipped.push(...unreadable);
    const saved =
      `Saved ${count} rounds` +
      (skipped.length ? `, no team for ${skipped.join(', ')}` : '');
    if (error) setStatus(`✗ ${saved}. Top players not saved: ${error}`, 'error');
    else setStatus(`✓ ${saved}, ${topCount} top players`, 'success');
  } catch (err) {
    setStatus(`✗ ${(err as Error).message}`, 'error');
  } finally {
    hideProgress();
    updateRunGate();
  }
};

// Checks both sign-ins and asks the game which round it is
const connect = async () => {
  const stored = await browser.storage.local.get(TOKEN_KEY);
  const token = stored[TOKEN_KEY] as string | undefined;
  // a token the game refuses counts as signed out
  const value = token ? await fetchJournee(token).catch(() => null) : null;
  setLgAuth(!!value);
  setJournee(value);
  const appAuth = await checkAppAuth(value?.round);
  setAppAuth(appAuth.ok);
  currentTeamsheets = appAuth.teamsheets ?? {};

  if (lgAuthOk && appAuthOk) {
    setStatus('Ready. Click Refresh players.', 'muted');
  } else if (!lgAuthOk && !appAuthOk) {
    setStatus('Sign in to lagrandemelee and the app, then come back.', 'muted');
  } else if (!lgAuthOk) {
    setStatus('Sign in to lagrandemelee, then come back.', 'muted');
  } else {
    setStatus('Sign in to the app, then come back.', 'muted');
  }
};

const init = async () => {
  const stored = await browser.storage.local.get(LAST_REFRESH_KEY);
  if (stored[LAST_REFRESH_KEY]) {
    els.lastRefresh.textContent = `Last refresh: ${formatTime(
      stored[LAST_REFRESH_KEY] as number,
    )}`;
  }
  await connect();

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (TOKEN_KEY in changes) connect();
  });

  els.signInLg.addEventListener('click', () => {
    browser.tabs.create({ url: LG_MELEE_URL });
  });

  els.signInApp.addEventListener('click', () => {
    browser.tabs.create({ url: `${APP_URL}/signin` });
  });

  els.run.addEventListener('click', run);
  els.savePicks.addEventListener('click', savePicks);
};

init();
