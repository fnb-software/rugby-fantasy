import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getPlayers } from '@/app/lib/players';
import { getExpectedResults } from '@/app/lib/expectedResults';
import { getLeaders, getMyTeams } from '@/app/lib/myTeams';
import { getAdminData } from '@/app/lib/adminData';
import { getFixtures } from '@/app/lib/resultsStore';
import lineups from '@/2027/top14/data/lineups';
import NoPlayers from '../../NoPlayers';
import BacktestRunner from './BacktestRunner';
import { mergeLineups } from './shirtNumbers';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { getPlayedPriceMargins } from '../../team-builder/priceMargin';
import { getSavedWeather } from '@/app/lib/weatherStore';
import { getMatchInfo } from '@/app/lib/matchInfoStore';
import { getPitch } from '../../pitch';
import { getHintClubs } from '../../matchHints';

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
  const { leaders, league, each } = await getLeaders(session.user.id);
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
  const fixtures = await getFixtures();

  // which clubs had rain or visited a synthetic pitch
  const hintClubs = Object.fromEntries(
    await Promise.all(
      Array.from({ length: currentRound }, async (_, i) => {
        const matches = fixtures[i + 1] ?? [];
        const info = await getMatchInfo(i + 1);
        const pitches = Object.fromEntries(
          matches.map((m) => [
            m.clubdom,
            getPitch(m.clubdom, info[m.clubdom]?.stadium),
          ]),
        );
        return [
          i + 1,
          getHintClubs(matches, await getSavedWeather(i + 1), pitches),
        ];
      }),
    ),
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
      eachLeader={each}
      bookMargins={bookMargins}
      priceMargins={getPlayedPriceMargins(players, fixtures)}
      hintClubs={hintClubs}
    />
  );
};

export default BacktestPage;
