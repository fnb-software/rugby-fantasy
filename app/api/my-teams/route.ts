import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { saveMyTeams } from '@/app/lib/myTeams';
import { parseMyTeams } from '@/app/2027/top14/myTeam';

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const teams = parseMyTeams(await req.json().catch(() => null));
  if (!teams) {
    return NextResponse.json({ error: 'invalid_teams' }, { status: 400 });
  }
  await saveMyTeams(session.user.id, teams);
  return NextResponse.json({ ok: true, count: Object.keys(teams).length });
}
