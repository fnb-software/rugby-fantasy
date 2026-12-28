import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { saveBacktest } from '@/app/lib/backtestStore';
import { parseSavedResults } from '@/app/2027/top14/admin/backtest/savedResults';
import { LAST_SEASON_YEAR } from '@/app/2027/top14/admin/backtest/lastSeason';

// Saves the signed-in admin's solved backtest scores; `?season=2026` for those
// of last season, kept apart
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const userId = (await auth())!.user!.id!;
  const results = parseSavedResults(await req.json().catch(() => null));
  if (!results) {
    return NextResponse.json({ error: 'invalid_results' }, { status: 400 });
  }
  const season = new URL(req.url).searchParams.get('season');
  if (season !== null && season !== String(LAST_SEASON_YEAR)) {
    return NextResponse.json({ error: 'invalid_season' }, { status: 400 });
  }
  try {
    const year = season === null ? undefined : LAST_SEASON_YEAR;
    if (!(await saveBacktest(userId, results, year))) {
      return NextResponse.json({ error: 'outdated_page' }, { status: 409 });
    }
  } catch (e) {
    console.error('Could not save the backtest results', e);
    return NextResponse.json({ error: 'store_unavailable' }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
