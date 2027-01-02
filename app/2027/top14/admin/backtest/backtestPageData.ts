import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import type { getPlayerSnapshot } from '@/app/lib/players';
import { getAdminData } from '@/app/lib/adminData';
import { getFixtures } from '@/app/lib/resultsStore';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import type { getPlayedPriceMargins } from '../../team-builder/priceMargin';
import type { Margins } from './backtest';

export type BacktestPlayers = Parameters<typeof getPlayedPriceMargins>[0];

// Authenticate before either route reads any backtest data. A null user id is
// the existing non-admin 403; signed-out users keep their route after sign-in.
export const getBacktestPageAuth = async (
  callbackUrl: string,
): Promise<string | null> => {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/signin?callbackUrl=${callbackUrl}`);
  }
  if (session.user.role !== 'admin') return null;
  return session.user.id;
};

// Only data shared by the Backtest and Margins routes belongs here. In
// particular, the full backtest loader stays in its own page.
export const getBacktestBaseData = async (
  snapshot: Awaited<ReturnType<typeof getPlayerSnapshot>>,
  { includeTeamsheets = false }: { includeTeamsheets?: boolean } = {},
) => {
  const players = snapshot.players as BacktestPlayers;
  const [fixtures, admin] = await Promise.all([getFixtures(), getAdminData()]);
  const bookMargins: Record<string, Margins> = Object.fromEntries(
    await Promise.all(
      Array.from({ length: admin.currentRound }, async (_, i) => [
        String(i + 1),
        Object.fromEntries(
          Object.entries(await getRoundOdds(i + 1)).map(([home, o]) => [
            home,
            o.margin,
          ]),
        ),
      ]),
    ),
  );
  return {
    snapshot,
    players,
    fixtures,
    currentRound: admin.currentRound,
    bookMargins,
    teamsheets: includeTeamsheets ? admin.teamsheets : undefined,
  };
};
