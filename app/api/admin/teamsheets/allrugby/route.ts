import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { fetchLineups, matchesLineupName } from '@/app/lib/allrugby';
import { getPlayers } from '@/app/lib/players';
import { entryName, entryNumber } from '@/app/2027/top14/teamsheets';
import rounds from '@/2027/top14/data/rounds';

const SEASON = '2026-2027'; // TODO dynamic year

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

  const session = await auth();
  const players = (await getPlayers(session!.user!.id)) as any[];

  try {
    const { teamsheets, missing } = await fetchLineups(
      SEASON,
      roundInfo.journee.matchs,
    );
    // use the roster's spelling where a player is found, so matching works
    const resolved = Object.fromEntries(
      Object.entries(teamsheets).map(([club, ts]) => {
        const roster = players.filter((p) => p.club === club);
        const resolve = (entries: typeof ts.starters) =>
          entries.map((e) => {
            const found = roster.filter((p) =>
              matchesLineupName(p, entryName(e)),
            );
            return {
              name: found.length === 1 ? found[0].nom : entryName(e),
              number: entryNumber(e),
              uncertain: false,
            };
          });
        return [
          club,
          { starters: resolve(ts.starters), subs: resolve(ts.subs) },
        ];
      }),
    );
    return NextResponse.json({ teamsheets: resolved, missing });
  } catch (e) {
    console.error('/api/admin/teamsheets/allrugby failed', e);
    const message = e instanceof Error ? e.message : 'import_failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
