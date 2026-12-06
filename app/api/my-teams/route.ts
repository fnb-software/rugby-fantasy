import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getStoredRoundsOf, saveTeamSheets } from '@/app/lib/myTeams';
import { parsePicks, readMyTeams } from '@/app/2027/top14/myTeam';

// Which rounds are stored, so the extension asks the game for the others only
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  return NextResponse.json(await getStoredRoundsOf(session.user.id));
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const picks = parsePicks(await req.json().catch(() => null));
  if (!picks) {
    return NextResponse.json({ error: 'invalid_teams' }, { status: 400 });
  }
  const { top: stored = [], ...sheets } = await saveTeamSheets(
    session.user.id,
    picks,
  );
  const { teams, unreadable } = readMyTeams(sheets);
  return NextResponse.json({
    ok: true,
    count: Object.keys(teams).length,
    unreadable,
    topCount: stored.length,
  });
}
