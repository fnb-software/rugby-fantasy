import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getPlayers } from '@/app/lib/players';
import { getExpectedResults } from '@/app/lib/expectedResults';
import { getLeaders, getMyTeams } from '@/app/lib/myTeams';
import { getAdminData } from '@/app/lib/adminData';
import rounds from '@/2027/top14/data/rounds';
import lineups from '@/2027/top14/data/lineups';
import NoPlayers from '../../NoPlayers';
import BacktestRunner from './BacktestRunner';
import { mergeLineups } from './shirtNumbers';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { getPlayedPriceMargins } from '../../team-builder/priceMargin';

const BacktestPage = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/signin?callbackUrl=/2027/top14/admin/backtest');
  }
  if (session.user.role !== 'admin') {
    return <div className="p-6">403 — admin only.</div>;
  }
  const players = (await getPlayers(session.user.id)) as any[];
  if (players.length === 0) return <NoPlayers />;
  const savedMargins = await getExpectedResults(session.user.id);
  const myTeams = await getMyTeams(session.user.id);
  const { leaders, league } = await getLeaders(session.user.id);
  const { teamsheets, currentRound } = await getAdminData();
  const bookMargins = Object.fromEntries(
    await Promise.all(
      Array.from({ length: currentRound }, async (_, i) => [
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
  const fixtures = Object.fromEntries(
    rounds.map((r) => [parseInt(String(r.journee.numero)), r.journee.matchs]),
  );

  return (
    <BacktestRunner
      players={players}
      fixtures={fixtures}
      savedMargins={savedMargins}
      lineups={mergeLineups(lineups as any, teamsheets)}
      myTeams={myTeams}
      leaders={leaders}
      league={league}
      bookMargins={bookMargins}
      priceMargins={getPlayedPriceMargins(players, fixtures)}
    />
  );
};

export default BacktestPage;
