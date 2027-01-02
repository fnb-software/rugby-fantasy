import { getLeaders, getMyTeams } from '@/app/lib/myTeams';
import { getPlayerSnapshot } from '@/app/lib/players';
import lineups from '@/2027/top14/data/lineups';
import NoPlayers from '../../NoPlayers';
import BacktestRunner from './BacktestRunner';
import { mergeLineups } from './shirtNumbers';
import { getRoundStatuses, type SavedResults } from './savedResults';
import { getSavedBacktest } from '@/app/lib/backtestStore';
import {
  getBacktestBaseData,
  getBacktestPageAuth,
  type BacktestPlayers,
} from './backtestPageData';
import { getSavedWeather } from '@/app/lib/weatherStore';
import { getWetClubs } from '../../matchHints';
import { getSavedReferees } from '@/app/lib/refereeStore';
import { getHighScoringClubs } from '../../referees';
import { getSavedOutside } from '@/app/lib/outsideStore';
import { getRecentMinutes } from '../../outside';

const BacktestPage = async () => {
  const userId = await getBacktestPageAuth('/2027/top14/admin/backtest');
  if (!userId) return <div className="p-6">403 — admin only.</div>;
  const snapshot = await getPlayerSnapshot(userId);
  const players = snapshot.players as BacktestPlayers;
  if (players.length === 0) return <NoPlayers />;
  const { fixtures, bookMargins, currentRound, teamsheets } =
    await getBacktestBaseData(snapshot, { includeTeamsheets: true });
  const myTeams = await getMyTeams(userId);
  const { leaders, league, each, leagueTeams } = await getLeaders(userId, players);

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
    saved = await getSavedBacktest(userId);
  } catch (e) {
    console.error('Could not read the saved backtest results', e);
    savedUnreadable = true;
  }

  return (
    <BacktestRunner
      players={players}
      fixtures={fixtures}
      lineups={mergeLineups(lineups as any, teamsheets!)}
      myTeams={myTeams}
      leaders={leaders}
      league={league}
      eachLeader={each}
      leagueTeams={leagueTeams}
      bookMargins={bookMargins}
      wetClubs={wetClubs}
      refereeClubs={refereeClubs}
      recentMinutes={recentMinutes}
      saved={saved}
      savedUnreadable={savedUnreadable}
      snapshotAt={snapshot.uploadedAt?.getTime()}
      roundStatuses={getRoundStatuses({
        players,
        fixtures,
        teamsheets: teamsheets!,
        bookMargins,
        weather,
        referees,
      })}
    />
  );
};

export default BacktestPage;
