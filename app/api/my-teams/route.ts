import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { saveTeamSheets } from '@/app/lib/myTeams';
import { parseTeamSheets, readMyTeams } from '@/app/2027/top14/myTeam';

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const sheets = parseTeamSheets(await req.json().catch(() => null));
  if (!sheets) {
    return NextResponse.json({ error: 'invalid_teams' }, { status: 400 });
  }
  const { teams, unreadable } = readMyTeams(sheets);
  const count = Object.keys(teams).length;
  // don't replace stored teams with something that holds none
  if (!count) {
    return NextResponse.json({ error: 'no_readable_team' }, { status: 422 });
  }
  await saveTeamSheets(session.user.id, sheets);
  return NextResponse.json({ ok: true, count, unreadable });
}
