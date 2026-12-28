import type { Input, RoundStatus } from './savedResults';

const UNSETTLED: Record<NonNullable<RoundStatus['unsettled']>, string> = {
  unplayed: 'a match is still to play',
  players:
    'players are missing from your snapshot: refresh "All players" with the extension',
  teamsheets:
    'it is the last played round: save the next round\'s teamsheets on the admin page',
};

const MISSING: Record<Input, string> = {
  weather:
    'a "Wet" score is not saved, for lack of observed weather: "Save weather" on the admin page',
  referees:
    'a "Referee" score is not saved, for lack of a referee: "Save referees" on the admin page',
};

const getOddsLine = ({ matches, withOdds }: RoundStatus) => {
  if (withOdds === matches) return [];
  const fetch = '"Fetch bookmaker odds" on the admin page';
  return [
    withOdds === 0
      ? `no bookmaker odds, so only "Best possible" is solved: ${fetch}`
      : `bookmaker odds for ${withOdds} of ${matches} matches, the others take the usual home margin. Scores are saved, and solved again once more odds are in: ${fetch}`,
  ];
};

// Which rounds the solver tables do not save in full, and what would help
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
    const notes = status.unsettled
      ? [`new scores are not saved: ${UNSETTLED[status.unsettled]}`]
      : [
          ...getOddsLine(status),
          // without any odds, neither column is solved
          ...(status.withOdds
            ? status.missing.map((input) => MISSING[input])
            : []),
        ];
    return notes.map((note) => `Round ${round}: ${note}.`);
  });
  return (
    <div className="max-w-2xl text-gray-600">
      <p>
        A team the solver did not finish within its time limit is not saved
        either.
      </p>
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
