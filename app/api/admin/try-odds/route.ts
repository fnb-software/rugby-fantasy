import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { getAdminData } from '@/app/lib/adminData';
import { getPlayers } from '@/app/lib/players';
import { getFixtures } from '@/app/lib/resultsStore';
import { saveMatchTryOdds } from '@/app/lib/tryOddsStore';
import {
  findMatch,
  parseTryScorers,
} from '@/app/2027/top14/admin/tryScorerOdds';

// `{ text }`: one match's try scorer list of the current round, as copied from
// the bookmaker's page. Saved for the match its names belong to.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { text } = await request.json().catch(() => ({}));
  if (typeof text !== 'string' || text.length > 20_000) {
    return NextResponse.json({ error: 'invalid_text' }, { status: 400 });
  }
  const scorers = parseTryScorers(text);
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
    unknown: found.unknown,
  });
}
