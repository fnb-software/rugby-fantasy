import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/app/lib/adminAuth';
import { saveBacktest } from '@/app/lib/backtestStore';
import { parseSavedResults } from '@/app/2027/top14/admin/backtest/savedResults';

// Saves the signed-in admin's solved backtest scores
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const userId = (await auth())!.user!.id!;
  const results = parseSavedResults(await req.json().catch(() => null));
  if (!results) {
    return NextResponse.json({ error: 'invalid_results' }, { status: 400 });
  }
  try {
    if (!(await saveBacktest(userId, results))) {
      return NextResponse.json({ error: 'outdated_page' }, { status: 409 });
    }
  } catch (e) {
    console.error('Could not save the backtest results', e);
    return NextResponse.json({ error: 'store_unavailable' }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
