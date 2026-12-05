import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getRoundOdds, saveRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { fetchRoundOdds } from '@/app/lib/oddsPapi';
import rounds from '@/2027/top14/data/rounds';

// a past round takes one slow request per match
export const maxDuration = 60;

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const roundInfo = rounds.find(
    (r) => parseInt(String(r.journee.numero)) === body?.round,
  );
  if (!roundInfo) {
    return NextResponse.json({ error: 'invalid_round' }, { status: 400 });
  }

  try {
    const saved = await getRoundOdds(body.round);
    const { odds, missing } = await fetchRoundOdds(
      roundInfo.journee.matchs,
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
