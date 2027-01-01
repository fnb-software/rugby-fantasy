import type { Weather } from './weather';

type Match = { clubdom: string; clubext: string };

// Says which matches a ticked "Wet" or "Referee" does nothing for, for lack of
// their weather or referee
const MissingInputsNote = ({
  matches,
  weather,
  referees,
}: {
  matches: Match[];
  // by home club; left out when the box is unticked
  weather?: Record<string, Weather>;
  referees?: Record<string, string>;
}) => {
  const lines = [
    { what: 'weather', setting: 'Wet', saved: weather },
    { what: 'referee', setting: 'Referee', saved: referees },
  ].flatMap(({ what, setting, saved }) => {
    if (!saved) return [];
    const missing = matches.filter((m) => !saved[m.clubdom]);
    if (!missing.length) return [];
    const names = missing.map((m) => `${m.clubdom} - ${m.clubext}`).join(', ');
    return [`No ${what} for ${names}: “${setting}” does nothing there.`];
  });
  if (!lines.length) return null;
  return (
    <div
      role="status"
      className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
    >
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
};

export default MissingInputsNote;
