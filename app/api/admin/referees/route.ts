import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getAdminData } from '@/app/lib/adminData';
import { fetchRoundReferees } from '@/app/lib/lnrReferees';
import { getSavedReferees, saveReferees } from '@/app/lib/refereeStore';
import { getFixtures } from '@/app/lib/resultsStore';
import { getMatchesToRead } from '@/app/2027/top14/referees';

const SEASON = '2026-2027'; // TODO dynamic year
// between two requests to the league's site
const PAUSE_MS = 700;

// a round takes eight requests
export const maxDuration = 60;

// `{ round }`: reads what that round lacks, or the whole of the last two rounds,
// and saves it. One round a call, so that no call runs long.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { round } = await request.json().catch(() => ({}));
  const { currentRound } = await getAdminData();
  if (!Number.isInteger(round) || round < 1 || round > currentRound) {
    return NextResponse.json({ error: 'invalid_round' }, { status: 400 });
  }
  const matches = (await getFixtures())[round] ?? [];
  const saved = await getSavedReferees(round);
  const wanted = getMatchesToRead(matches, saved, round, currentRound);
  let referees = saved;
  let read = 0;
  if (wanted.length) {
    try {
      const found = await fetchRoundReferees({
        season: SEASON,
        round,
        matches: wanted,
        getPage,
      });
      read = Object.keys(found).length;
      if (read) {
        referees = { ...saved, ...found };
        await saveReferees(round, referees);
      }
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : 'fetch_failed' },
        { status: 502 },
      );
    }
  }
  const missing = matches
    .filter((m) => !referees[m.clubdom])
    .map((m) => m.clubdom);
  return NextResponse.json({ read, referees, missing });
}

const getPage = async (url: string): Promise<string> => {
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  const response = await fetch(url, {
    headers: { 'User-Agent': 'personal-rugby-app' },
    cache: 'no-store',
  });
  // stop rather than keep asking a site that says no
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.text();
};
