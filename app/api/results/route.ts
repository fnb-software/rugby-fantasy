import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import {
  getFileFixtures,
  getFixtures,
  saveResults,
} from '@/app/lib/resultsStore';
import { getRoundsToRefresh, readResults } from '@/app/2027/top14/results';

// The rounds the extension should ask the game for. Results are shared by all
// users, so only an admin saves them.
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const canSave = session.user.role === 'admin';
  return NextResponse.json({
    canSave,
    // named for the extension's sake
    missing: canSave ? getRoundsToRefresh(await getFixtures(), new Date()) : [],
  });
}

// { rounds: { "11": [match, ...] } }, each round whole
export async function POST(req: Request) {
  const refused = await requireAdmin();
  if (refused) return refused;
  const body = await req.json().catch(() => null);
  const fixtures = getFileFixtures();
  const entries = Object.entries(body?.rounds ?? {});
  if (!entries.length || entries.some(([round]) => !fixtures[Number(round)])) {
    return NextResponse.json({ error: 'invalid_rounds' }, { status: 400 });
  }
  let saved = 0;
  let unknown = 0;
  for (const [round, matches] of entries) {
    const read = readResults(matches, fixtures[Number(round)]!);
    unknown += read.unknown;
    // nothing usable: keep what is stored
    if (!read.results.length) continue;
    await saveResults(Number(round), read.results);
    saved += read.results.filter((r) => r.but_dom !== undefined).length;
  }
  return NextResponse.json({ ok: true, saved, unknown });
}
