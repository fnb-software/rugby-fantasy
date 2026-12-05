type Game = {
  round: number;
  started: boolean;
  minutes: number;
  points: number;
  tries: number;
};

// One tile per game: round and minutes above, points below
const LatestGames = ({ games }: { games: Game[] }) => (
  <div className="flex gap-1">
    {games.map((g) => (
      <div
        key={g.round}
        title={`Round ${g.round}: ${g.started ? 'started' : 'off the bench'}, ${
          g.minutes
        } minutes, ${g.points} points${g.tries ? `, tries: ${g.tries}` : ''}`}
        className={`w-14 shrink-0 rounded px-1 py-0.5 text-center leading-tight ${
          g.started ? 'bg-slate-200' : 'bg-amber-100'
        }`}
      >
        <div className="text-[10px] text-slate-500">
          R{g.round} · {g.minutes}&apos;
        </div>
        <div className="font-medium">
          {g.points}
          {g.tries > 0 && (
            <span className="ml-0.5 text-[10px] text-emerald-700">
              {g.tries}T
            </span>
          )}
        </div>
      </div>
    ))}
  </div>
);

export default LatestGames;
