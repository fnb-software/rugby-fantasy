'use client';
import type { Variant } from './experiments';
import Explanation from './Explanation';
import { getColumnUnavailable, LAST_SEASON } from './lastSeason';
import type { LastSeason } from './useLastSeason';

// The buttons for last season's columns of the parameter tables
const LastSeasonControls = ({
  season,
  variants,
  busy,
}: {
  season: LastSeason;
  // the columns this season's run would solve
  variants: Variant[];
  // this season is being solved, by either table
  busy: boolean;
}) => {
  const { past, progress, running } = season;
  const solvable = variants.filter(
    (variant) => !getColumnUnavailable(variant),
  );
  const unsolved = (past?.results ?? []).reduce(
    (count, { scores }) =>
      count + solvable.filter(({ key }) => scores[key] === undefined).length,
    0,
  );

  return (
    <div className="flex flex-col gap-2 items-start">
      <h3 className="font-bold">Last season ({LAST_SEASON})</h3>
      <p className="max-w-2xl text-gray-600">
        Replayed on line-up price margins only, whatever is ticked under
        &quot;Margins&quot;.
      </p>
      <Explanation
        why="The same parameters and ideas on a whole other season, beside this season's: one that holds in both is less likely to be luck."
        read={[
          'The columns appear in the three tables above, one total per parameter: no round by round. With several margin sources ticked, they show once, in the "Line-up prices" tables if ticked, else in the first ones. They fill as soon as they are shown, from every score saved so far, whether its column is ticked or not: "Measure accuracy", "Run experiments" and "From round" above do not affect them. They follow the same "Accuracy on" choice.',
          `"Show ${LAST_SEASON}" reads it once for the whole page: the Supersub and Captain sections, once computed, show it too. They need no solving.`,
          'There were no bookmaker margins then: every column uses the margin the line-up prices imply (a match without one takes the usual home margin), whatever is ticked under "Margins". Unless this season\'s table is on line-up prices too, compare what a parameter adds, not the errors and correlations.',
          'Who started or came off the bench stands in for the teamsheet, and a player\'s club and position are those of the end of that season.',
          '"Not available" means the season has nothing to measure it with, not that it has no effect. Wet, referee and rest have no data there: "Team builder" is its formula without wet and referee.',
          `Several parameters were chosen partly on ${LAST_SEASON} (the try cap, the price pull, thin records, rest and slump among them), so it is not a clean test of those.`,
          'The two seasons are never pooled, bench results least of all: the substitution rules changed.',
          '"Solve ' + LAST_SEASON + '" solves "Team builder", "Plain" and the columns ticked under "Solve" in the tables, once: the scores are saved and read back on the next visit. A run writes to the store at most once a round, 18 times for the whole season, and not at all when nothing is new.',
        ]}
      />
      {!past && (
        <button
          onClick={season.load}
          disabled={!!progress}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          Show {LAST_SEASON}
        </button>
      )}
      {past && (
        <>
          <p className="max-w-2xl text-gray-600">
            {unsolved
              ? `${unsolved} scores are not solved yet, over ${past.results.length} rounds.`
              : 'A run has nothing to solve.'}
          </p>
          <button
            onClick={() => season.run(variants)}
            disabled={running || busy || !unsolved}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
          >
            {running ? 'Solving…' : `Solve ${LAST_SEASON}`}
          </button>
        </>
      )}
      {progress && <p className="text-gray-600">{progress}</p>}
      {season.message && (
        <p role="status" className="text-amber-800">
          {season.message}
        </p>
      )}
      {season.savedUnreadable && (
        <p className="text-amber-800">
          Saved results could not be read, so a run solves them again.
        </p>
      )}
      {season.saveFailed && (
        <p role="status" className="text-amber-800">
          Results were not saved: they are kept only until the page is reloaded.
        </p>
      )}
    </div>
  );
};

export default LastSeasonControls;
