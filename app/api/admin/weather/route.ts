import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getAdminData } from '@/app/lib/adminData';
import { getMatchInfo } from '@/app/lib/matchInfoStore';
import { getFixtures } from '@/app/lib/resultsStore';
import { getRoundWeather } from '@/app/lib/weather';
import { getSavedWeather, saveWeather } from '@/app/lib/weatherStore';
import { getMatchesToSave } from '@/app/2027/top14/weather';

// one or two weather requests per round
export const maxDuration = 60;

// Fills in what past rounds lack, and saves the current round anew. `missing`
// lists the past matches still without their weather.
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { currentRound } = await getAdminData();
  const fixtures = await getFixtures();
  let saved = 0;
  const missing: string[] = [];
  for (let round = 1; round <= currentRound; round++) {
    const stored = await getSavedWeather(round);
    const wanted = getMatchesToSave(
      fixtures[round] ?? [],
      stored,
      round === currentRound,
    );
    if (!wanted.length) continue;
    const fetched = await getRoundWeather(wanted, await getMatchInfo(round));
    const count = Object.keys(fetched).length;
    if (count) {
      await saveWeather(round, { ...stored, ...fetched });
      saved += count;
    }
    if (round < currentRound) {
      missing.push(
        ...wanted
          .filter((m) => !fetched[m.clubdom])
          .map((m) => `R${round} ${m.clubdom}`),
      );
    }
  }
  return NextResponse.json({ saved, missing });
}
