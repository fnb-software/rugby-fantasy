import { getExpectedResults } from '@/app/lib/expectedResults';
import { getPlayerSnapshot } from '@/app/lib/players';
import NoPlayers from '../../../NoPlayers';
import {
  getBacktestBaseData,
  getBacktestPageAuth,
  type BacktestPlayers,
} from '../backtestPageData';
import MarginsRunner from './MarginsRunner';

const MarginsPage = async () => {
  const userId = await getBacktestPageAuth(
    '/2027/top14/admin/backtest/margins',
  );
  if (!userId) return <div className="p-6">403 — admin only.</div>;

  const snapshot = await getPlayerSnapshot(userId);
  const players = snapshot.players as BacktestPlayers;
  if (players.length === 0) return <NoPlayers />;
  const { fixtures, bookMargins } = await getBacktestBaseData(snapshot);
  const savedMargins = await getExpectedResults(userId);

  return (
    <MarginsRunner
      players={players}
      fixtures={fixtures}
      savedMargins={savedMargins}
      bookMargins={bookMargins}
    />
  );
};

export default MarginsPage;
