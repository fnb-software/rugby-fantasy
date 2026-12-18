import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getAdminData } from '@/app/lib/adminData';
import { getPlayers } from '@/app/lib/players';
import { getFixtures } from '@/app/lib/resultsStore';
import { saveMatchTryOdds } from '@/app/lib/tryOddsStore';
import {
  findMatch,
  readTryScorers,
} from '@/app/2027/top14/admin/tryScorerOdds';

// `{ players: [{ name, odds }] }`: one match's try scorer list of the current
// round, as read and corrected on the admin page. Saved for the match its names
// belong to.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const scorers = readTryScorers(body?.players);
  if (!scorers) {
    return NextResponse.json({ error: 'invalid_players' }, { status: 400 });
  }
  const { currentRound } = await getAdminData();
  const matches = (await getFixtures())[currentRound] ?? [];
  const session = await auth();
  const players = (await getPlayers(session!.user!.id!)) as Parameters<
    typeof findMatch
  >[2];
  const found = findMatch(scorers, matches, players);
  if (!found) {
    return NextResponse.json(
      { error: `No match of round ${currentRound} fits these names` },
      { status: 400 },
    );
  }
  const { clubdom, clubext, date_match } = found.match;
  // later prices could be live ones
  if (Date.now() >= Date.parse(date_match)) {
    return NextResponse.json(
      { error: `${clubdom} - ${clubext} has already started` },
      { status: 400 },
    );
  }
  await saveMatchTryOdds(currentRound, clubdom, {
    savedAt: new Date().toISOString(),
    players: scorers,
  });
  return NextResponse.json({
    match: `${clubdom} - ${clubext}`,
    saved: scorers.length,
  });
}
