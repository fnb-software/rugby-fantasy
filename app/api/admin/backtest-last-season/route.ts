import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getSavedBacktest } from '@/app/lib/backtestStore';
import { getPastPlayers } from '@/app/lib/players';
import rounds from '@/2026/top14/data/rounds';
import lineups from '@/2026/top14/data/lineups';
import {
  hasTranslatedStats,
  LAST_SEASON_YEAR,
  toLastSeasonFixtures,
  trimSnapshot,
  type SeasonPlayer,
} from '@/app/2027/top14/admin/backtest/lastSeason';
import type { SavedResults } from '@/app/2027/top14/admin/backtest/savedResults';

// What the backtest needs to replay last season for the signed-in admin: their
// player snapshot of then, its fixtures and lineups, and the scores already
// solved
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const userId = (await auth())!.user!.id!;
  // where the snapshot is looked for, said on the page when it is not usable
  const key = `players/${LAST_SEASON_YEAR}/${process.env.BLOB_PREFIX ?? ''}<your id>.json`;
  let players: SeasonPlayer[] | null;
  try {
    players = (await getPastPlayers(userId, LAST_SEASON_YEAR)) as
      | SeasonPlayer[]
      | null;
  } catch (e) {
    console.error('Could not read last season’s players', e);
    return NextResponse.json({ error: 'store_unavailable' }, { status: 503 });
  }
  if (!players?.length) {
    return NextResponse.json({ problem: 'missing', key });
  }
  if (!hasTranslatedStats(players)) {
    return NextResponse.json({ problem: 'untranslated', key });
  }

  let saved: SavedResults | null = null;
  let savedUnreadable = false;
  try {
    saved = await getSavedBacktest(userId, LAST_SEASON_YEAR);
  } catch (e) {
    console.error('Could not read last season’s backtest results', e);
    savedUnreadable = true;
  }
  return NextResponse.json({
    players: trimSnapshot(players),
    fixtures: toLastSeasonFixtures(rounds),
    lineups,
    saved,
    savedUnreadable,
  });
}
