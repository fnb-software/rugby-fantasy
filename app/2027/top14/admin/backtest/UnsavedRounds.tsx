import type { Input, RoundStatus } from './savedResults';

const UNSETTLED: Record<NonNullable<RoundStatus['unsettled']>, string> = {
  unplayed: 'a match is still to play',
  players:
    'players are missing from your snapshot: refresh "All players" with the extension',
  teamsheets:
    'it is the last played round: save the next round\'s teamsheets on the admin page',
};

const MISSING: Record<Input, string> = {
  odds: 'only "Best possible" is saved, for lack of bookmaker odds: "Fetch bookmaker odds" on the admin page',
  weather:
    '"Wet" is not saved, for lack of observed weather: "Save weather" on the admin page',
  referees:
    '"Referee" is not saved, for lack of a referee: "Save referees" on the admin page',
};

// Which rounds the solver tables solve again on every run, and what would let
// them be saved
const UnsavedRounds = ({
  rounds,
  statuses,
}: {
  rounds: number[];
  statuses: Record<number, RoundStatus>;
}) => {
  const lines = rounds.flatMap((round) => {
    const status = statuses[round];
    if (!status) return [];
    if (status.unsettled) {
      return [`Round ${round} is not saved: ${UNSETTLED[status.unsettled]}.`];
    }
    // without odds, the other two change nothing
    const missing = status.missing.includes('odds')
      ? ['odds' as const]
      : status.missing;
    return missing.map((input) => `Round ${round}: ${MISSING[input]}.`);
  });
  return (
    <div className="max-w-2xl text-gray-600">
      <p>A team the solver did not finish within its time limit is not saved either.</p>
      {lines.length > 0 && (
        <ul className="list-disc pl-5">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default UnsavedRounds;
