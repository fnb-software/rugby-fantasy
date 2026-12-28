type Scheduled = {
  date_match?: string;
  // false while only the day is known
  horaire_match?: boolean;
};

// Earliest first; matches at the same time keep their order
export const sortByKickOff = <T extends Scheduled>(matches: T[]): T[] =>
  [...matches].sort(
    (a, b) => Date.parse(a.date_match ?? '') - Date.parse(b.date_match ?? ''),
  );

// French time whatever the machine's, so the server and the browser agree
const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

// `at` in ms, as a French day and time
export const formatDayTime = (at: number): string =>
  `${DAY.format(at)}, ${TIME.format(at)}`;

// Matches in kick-off order, one group per French day
export const groupByDay = <T extends Scheduled>(
  matches: T[],
): { day: string; matches: T[] }[] => {
  const groups: { day: string; matches: T[] }[] = [];
  for (const match of sortByKickOff(matches)) {
    const day = match.date_match ? DAY.format(new Date(match.date_match)) : '';
    const last = groups.at(-1);
    if (last?.day === day) last.matches.push(match);
    else groups.push({ day, matches: [match] });
  }
  return groups;
};

// null while only the day is known
export const formatTime = ({
  date_match,
  horaire_match,
}: Scheduled): string | null =>
  date_match && horaire_match !== false
    ? TIME.format(new Date(date_match))
    : null;
