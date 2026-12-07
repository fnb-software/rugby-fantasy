import type { ActualAppearance } from './actualAppearance';

// A player's real score and minutes in the round on screen
const ActualResult = ({ actual }: { actual?: ActualAppearance }) =>
  actual ? (
    <span
      className="whitespace-nowrap"
      title={`${actual.points} points, ${actual.minutes} minutes, ${
        actual.started ? 'started' : 'off the bench'
      }`}
    >
      <span className="font-bold">{actual.points}</span>{' '}
      <span className="text-slate-500">
        {actual.minutes}&apos; {actual.started ? 'start' : 'bench'}
      </span>
    </span>
  ) : (
    <span className="text-slate-400" title="No appearance in the stats">
      –
    </span>
  );

export default ActualResult;
