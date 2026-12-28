import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getPlayerSnapshot } from '@/app/lib/players';
import { getExpectedResults } from '@/app/lib/expectedResults';
import { getLeaders, getMyTeams } from '@/app/lib/myTeams';
import { getAdminData } from '@/app/lib/adminData';
import { getFixtures } from '@/app/lib/resultsStore';
import lineups from '@/2027/top14/data/lineups';
import NoPlayers from '../../NoPlayers';
import BacktestRunner from './BacktestRunner';
import { mergeLineups } from './shirtNumbers';
import { getRoundStatuses, type SavedResults } from './savedResults';
import { getSavedBacktest } from '@/app/lib/backtestStore';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { getPlayedPriceMargins } from '../../team-builder/priceMargin';
import { getSavedWeather } from '@/app/lib/weatherStore';
import { getWetClubs } from '../../matchHints';
import { getSavedReferees } from '@/app/lib/refereeStore';
import { getHighScoringClubs } from '../../referees';
import { getSavedOutside } from '@/app/lib/outsideStore';
import { getRecentMinutes } from '../../outside';

const BacktestPage = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/signin?callbackUrl=/2027/top14/admin/backtest');
  }
  if (session.user.role !== 'admin') {
    return <div className="p-6">403 — admin only.</div>;
  }
  const snapshot = await getPlayerSnapshot(session.user.id);
  const players = snapshot.players as any[];
  if (players.length === 0) return <NoPlayers />;
  const savedMargins = await getExpectedResults(session.user.id);
  const myTeams = await getMyTeams(session.user.id);
  const { leaders, league, each, leagueTeams } = await getLeaders(
    session.user.id,
    players,
  );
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

  const weather = Object.fromEntries(
    await Promise.all(
      Array.from(
        { length: currentRound },
        async (_, i) => [i + 1, await getSavedWeather(i + 1)] as const,
      ),
    ),
  );
  const wetClubs = Object.fromEntries(
    Object.entries(weather).map(([round, saved]) => [
      round,
      getWetClubs(fixtures[Number(round)] ?? [], saved),
    ]),
  );

  const referees = Object.fromEntries(
    await Promise.all(
      Array.from(
        { length: currentRound },
        async (_, i) => [i + 1, await getSavedReferees(i + 1)] as const,
      ),
    ),
  );
  const refereeClubs = Object.fromEntries(
    Object.entries(referees).map(([round, saved]) => [
      round,
      getHighScoringClubs(fixtures[Number(round)] ?? [], saved),
    ]),
  );

  const outside = await getSavedOutside();
  const recentMinutes = Object.fromEntries(
    Array.from({ length: currentRound }, (_, i) => [
      i + 1,
      getRecentMinutes({ players, fixtures, round: i + 1, outside }),
    ]),
  );

  let saved: SavedResults | null = null;
  let savedUnreadable = false;
  try {
    saved = await getSavedBacktest(session.user.id);
  } catch (e) {
    console.error('Could not read the saved backtest results', e);
    savedUnreadable = true;
  }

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
      leagueTeams={leagueTeams}
      bookMargins={bookMargins}
      priceMargins={getPlayedPriceMargins(players, fixtures)}
      wetClubs={wetClubs}
      refereeClubs={refereeClubs}
      recentMinutes={recentMinutes}
      saved={saved}
      savedUnreadable={savedUnreadable}
      snapshotAt={snapshot.uploadedAt?.getTime()}
      roundStatuses={getRoundStatuses({
        players,
        fixtures,
        teamsheets,
        bookMargins,
        weather,
        referees,
      })}
    />
  );
};

export default BacktestPage;
