import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getRoundOdds, saveRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { fetchRoundOdds, getDeadline } from '@/app/lib/oddsPapi';
import { getFixtures } from '@/app/lib/resultsStore';

// a past round takes one slow request per match
export const maxDuration = 60;

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const matches = (await getFixtures())[body?.round];
  if (!matches) {
    return NextResponse.json({ error: 'invalid_round' }, { status: 400 });
  }

  try {
    const saved = await getRoundOdds(body.round);
    // filling in earlier rounds: one not started yet has nothing to fill
    if (body.backfill && new Date().toISOString() < getDeadline(matches)) {
      return NextResponse.json({ odds: saved, missing: [] });
    }
    const { odds, missing } = await fetchRoundOdds(
      matches,
      saved,
    );
    if (Object.keys(odds).length) await saveRoundOdds(body.round, odds);
    return NextResponse.json({ odds, missing });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'fetch_failed';
    console.error('/api/admin/odds failed:', message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
