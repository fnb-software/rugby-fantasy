import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { saveTeamSheets } from '@/app/lib/myTeams';
import { parsePicks, readMyTeams } from '@/app/2027/top14/myTeam';

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const picks = parsePicks(await req.json().catch(() => null));
  if (!picks) {
    return NextResponse.json({ error: 'invalid_teams' }, { status: 400 });
  }
  const { sheets, top } = picks;
  const { teams, unreadable } = readMyTeams(sheets);
  const count = Object.keys(teams).length;
  // don't replace stored teams with something that holds none
  if (!count) {
    return NextResponse.json({ error: 'no_readable_team' }, { status: 422 });
  }
  await saveTeamSheets(session.user.id, sheets, top);
  return NextResponse.json({
    ok: true,
    count,
    unreadable,
    topCount: top.length,
  });
}
