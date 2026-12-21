import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import {
  CALENDAR_URL,
  fetchCalendar,
  fetchLineups,
  matchesLineupName,
} from '@/app/lib/allrugby';
import { getAdminData, setAdminData } from '@/app/lib/adminData';
import { getPlayers } from '@/app/lib/players';
import { getMatchInfo, saveMatchInfo } from '@/app/lib/matchInfoStore';
import { getFileFixtures } from '@/app/lib/resultsStore';
import {
  getMissingLineups,
  keepNumberedSheets,
} from '@/app/2027/top14/admin/backfillLineups';
import {
  entryName,
  entryNumber,
  type Teamsheet,
} from '@/app/2027/top14/teamsheets';
import lineups from '@/2027/top14/data/lineups';

const SEASON = '2026-2027'; // TODO dynamic year
// on Vercel, rounds left after this long wait for the next press
const BACKFILL_MS = 35_000;

export const maxDuration = 60;

// Returns the asked round's lineups for review, and saves those missing for the
// rounds before it
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const started = Date.now();
  const body = await req.json().catch(() => null);
  const matches = getFileFixtures()[body?.round];
  if (!matches) {
    return NextResponse.json({ error: 'invalid_round' }, { status: 400 });
  }

  const session = await auth();
  const players = (await getPlayers(session!.user!.id)) as any[];

  try {
    const calendar = await fetchCalendar(CALENDAR_URL);
    const { teamsheets, missing, info } = await fetchLineups(
      SEASON,
      matches,
      CALENDAR_URL,
      calendar,
    );
    // saved at once: nothing to review. The lineups do not depend on it
    await saveMatchInfo(body.round, info).catch((e) =>
      console.error('Match info not saved', e),
    );
    const earlier = await backfill(body.round, calendar, players, started);
    return NextResponse.json({
      teamsheets: toRosterNames(teamsheets, players),
      missing,
      earlier,
    });
  } catch (e) {
    console.error('/api/admin/teamsheets/allrugby failed', e);
    const message = e instanceof Error ? e.message : 'import_failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

// --- helpers ---

const backfill = async (
  round: number,
  calendar: string,
  players: any[],
  started: number,
): Promise<{ saved: number[]; incomplete: number[] }> => {
  const wanted = getMissingLineups(
    getFileFixtures(),
    (await getAdminData()).teamsheets,
    lineups as unknown as Record<string, Record<string, Teamsheet>>,
    round,
    new Date(),
  );
  const found: Record<number, Record<string, Teamsheet>> = {};
  const incomplete: number[] = [];
  for (const { round: past, known, fixtures } of wanted) {
    const late = process.env.VERCEL && Date.now() - started > BACKFILL_MS;
    let read: Record<string, Teamsheet> = {};
    let complete = !fixtures.length;
    if (fixtures.length && !late) {
      // one round failing keeps what the others gave
      try {
        const result = await fetchLineups(
          SEASON,
          fixtures,
          CALENDAR_URL,
          calendar,
        );
        await saveMatchInfo(past, result.info);
        read = result.teamsheets;
        complete = !result.missing.length;
      } catch (e) {
        console.error(`Round ${past} not imported`, e);
      }
    }
    if (!complete) incomplete.push(past);
    const sheets = toRosterNames({ ...read, ...known }, players);
    if (Object.keys(sheets).length) found[past] = sheets;
  }
  await backfillMatchInfo(round, calendar, started, wanted.map((w) => w.round));
  const saved = Object.keys(found).map(Number);
  // one write for all the rounds
  if (saved.length) {
    await setAdminData((prev) => ({
      ...prev,
      teamsheets: {
        ...prev.teamsheets,
        ...Object.fromEntries(
          // a match read for one club also holds the other's sheet: the saved
          // one with numbers is kept, whatever was saved meanwhile
          saved.map((r) => [
            r,
            {
              ...prev.teamsheets[r],
              ...keepNumberedSheets(found[r]!, prev.teamsheets[r]),
            },
          ]),
        ),
      },
    }));
  }
  return { saved, incomplete };
};

// Played rounds whose lineups came from data/lineups.js have no stadium or
// kick-off saved: read them from the site, the lineups left as they are. One
// round a call at most on Vercel's clock, the rest at the next press.
const backfillMatchInfo = async (
  round: number,
  calendar: string,
  started: number,
  // rounds the lineup backfill has just read from the site
  done: number[],
) => {
  const now = new Date();
  for (const [key, fixtures] of Object.entries(getFileFixtures())) {
    const past = Number(key);
    if (past >= round || done.includes(past)) continue;
    if (!fixtures.every((m) => new Date(m.date_match) < now)) continue;
    if (process.env.VERCEL && Date.now() - started > BACKFILL_MS) return;
    if (Object.keys(await getMatchInfo(past).catch(() => ({}))).length) continue;
    try {
      const result = await fetchLineups(SEASON, fixtures, CALENDAR_URL, calendar);
      await saveMatchInfo(past, result.info);
    } catch (e) {
      console.error(`Round ${past} match info not read`, e);
    }
  }
};

// use the roster's spelling where a player is found, so matching works
const toRosterNames = (
  teamsheets: Record<string, Teamsheet>,
  players: any[],
) =>
  Object.fromEntries(
    Object.entries(teamsheets).map(([club, ts]) => {
      const roster = players.filter((p) => p.club === club);
      const resolve = (entries: Teamsheet['starters']) =>
        entries.map((e) => {
          const found = roster.filter((p) =>
            matchesLineupName(p, entryName(e)),
          );
          return {
            name: found.length === 1 ? found[0].nom : entryName(e),
            number: entryNumber(e),
            uncertain: false,
          };
        });
      return [club, { starters: resolve(ts.starters), subs: resolve(ts.subs) }];
    }),
  );
