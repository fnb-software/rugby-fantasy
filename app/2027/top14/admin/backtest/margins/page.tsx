import { getExpectedResults } from '@/app/lib/expectedResults';
import NoPlayers from '../../../NoPlayers';
import { getBacktestBaseData, getBacktestPageAuth } from '../backtestPageData';
import MarginsRunner from './MarginsRunner';

const MarginsPage = async () => {
  const userId = await getBacktestPageAuth(
    '/2027/top14/admin/backtest/margins',
  );
  if (!userId) return <div className="p-6">403 — admin only.</div>;

  const { players, fixtures, bookMargins } = await getBacktestBaseData(userId);
  if (players.length === 0) return <NoPlayers />;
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
