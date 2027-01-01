import { formatDayTime } from '../../kickOff';
import type { SourceKey } from './marginSources';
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
    '"Team builder" and the other scores that count the rain are not saved, for lack of observed weather: "Save weather" on the admin page',
  referees:
    '"Team builder" and the other scores that count the referee are not saved, for lack of one: "Save referees" on the admin page',
};

// `pricesToo`: "Line-up prices" is ticked, which needs no odds
const getOddsLine = (
  { matches, withOdds }: RoundStatus,
  pricesToo: boolean,
) => {
  if (withOdds === matches) return [];
  const fetch = '"Fetch bookmaker odds" on the admin page';
  const unsolved = pricesToo
    ? 'nothing on "Bookmakers" or "Half way" is solved'
    : 'only "Best possible" is solved';
  const except = pricesToo ? ' (not those of "Line-up prices")' : '';
  return [
    withOdds === 0
      ? `no bookmaker odds, so ${unsolved}: ${fetch}`
      : `bookmaker odds for ${withOdds} of ${matches} matches, the others take the usual home margin. Scores are saved, and solved again once more odds are in${except}: ${fetch}`,
  ];
};

// of the last played round, while its scores are saved until the next upload
const UNTIL_UPLOAD: Record<'players' | 'teamsheets', string> = {
  players:
    'players are missing from your snapshot: refresh "All players" with the extension',
  teamsheets:
    'it is the last played round: once the next round\'s teamsheets are saved on the admin page, a run made before the next update keeps them for good',
};

// Which rounds the solver tables do not save in full, and what would help
const UnsavedRounds = ({
  sources,
  rounds,
  statuses,
  snapshotAt,
}: {
  // the margin sources ticked
  sources: SourceKey[];
  rounds: number[];
  statuses: Record<number, RoundStatus>;
  snapshotAt?: number;
}) => {
  const pricesToo = sources.includes('price');
  const lines = rounds.flatMap((round) => {
    const status = statuses[round];
    if (!status) return [];
    const { unsettled, untilUpload } = status;
    const inputNotes = [
      ...getOddsLine(status, pricesToo),
      // without any odds, neither column is solved on them
      ...(status.withOdds || pricesToo
        ? status.missing.map((input) => MISSING[input])
        : []),
    ];
    const notes = !unsettled
      ? inputNotes
      : untilUpload && snapshotAt !== undefined && unsettled !== 'unplayed'
        ? [
            `scores are saved only until the extension next updates your snapshot, then solved again; ${UNTIL_UPLOAD[unsettled]}`,
            ...inputNotes,
          ]
        : [`new scores are not saved: ${UNSETTLED[unsettled]}`];
    return notes.map((note) => `Round ${round}: ${note}.`);
  });
  return (
    <div className="max-w-2xl text-gray-600">
      {snapshotAt !== undefined && (
        <p>
          The extension last updated your player snapshot on{' '}
          {formatDayTime(snapshotAt)} (French time).
        </p>
      )}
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
