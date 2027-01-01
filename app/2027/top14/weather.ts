// Weather of each match, at the home club's ground around kick-off. Shown on
// the fixtures, and its rain counts in the starters' scores (matchHints.ts).
// Data from Open-Meteo.

type Venue = { latitude: number; longitude: number } | { indoor: true };

// What allrugby says of a match
export type MatchInfo = { stadium?: string; kickOff?: string };

// Each club's home ground, to within what the weather grid can tell apart. A
// match moved elsewhere is not known.
export const VENUES: Record<string, Venue> = {
  Bayonne: { latitude: 43.487, longitude: -1.482 },
  'Bordeaux-Bègles': { latitude: 44.829, longitude: -0.598 },
  Castres: { latitude: 43.599, longitude: 2.249 },
  Clermont: { latitude: 45.79, longitude: 3.104 },
  'La Rochelle': { latitude: 46.166, longitude: -1.174 },
  Lyon: { latitude: 45.724, longitude: 4.832 },
  Montpellier: { latitude: 43.583, longitude: 3.866 },
  Pau: { latitude: 43.313, longitude: -0.322 },
  Perpignan: { latitude: 42.713, longitude: 2.888 },
  // Paris La Défense Arena has a roof
  'Racing 92': { indoor: true },
  'Stade français': { latitude: 48.843, longitude: 2.253 },
  Toulon: { latitude: 43.119, longitude: 5.937 },
  Toulouse: { latitude: 43.632, longitude: 1.409 },
  Vannes: { latitude: 47.66, longitude: -2.76 },
};

// Grounds by a part of their name, lower case and without accents or dashes
const STADIUMS: [RegExp, Venue][] = [
  [/jean dauger/, VENUES.Bayonne!],
  [/chaban/, VENUES['Bordeaux-Bègles']!],
  [/atlantique/, { latitude: 44.897, longitude: -0.561 }],
  [/pierre (fabre|antoine)/, VENUES.Castres!],
  [/michelin/, VENUES.Clermont!],
  [/deflandre/, VENUES['La Rochelle']!],
  [/gerland/, VENUES.Lyon!],
  [/groupama/, { latitude: 45.765, longitude: 4.982 }],
  [/ggl|septeo|altrad|yves du manoir/, VENUES.Montpellier!],
  [/hameau/, VENUES.Pau!],
  [/aime giral/, VENUES.Perpignan!],
  [/defense arena|u arena|plenitude/, { indoor: true }],
  [/dominique duvauchelle/, { latitude: 48.768, longitude: 2.45 }],
  [/jean bouin/, VENUES['Stade français']!],
  [/stade de france/, { latitude: 48.924, longitude: 2.36 }],
  [/mayol/, VENUES.Toulon!],
  [/velodrome/, { latitude: 43.27, longitude: 5.396 }],
  [/allianz riviera/, { latitude: 43.705, longitude: 7.193 }],
  [/ernest wallon/, VENUES.Toulouse!],
  [/stadium (de )?(toulouse|municipal)/, { latitude: 43.583, longitude: 1.434 }],
  [/rabine/, VENUES.Vannes!],
  [/beaujoire/, { latitude: 47.256, longitude: -1.525 }],
  [/roazhon/, { latitude: 48.107, longitude: -1.713 }],
  [/pierre mauroy|decathlon arena/, { latitude: 50.612, longitude: 3.13 }],
  [/anoeta|reale arena/, { latitude: 43.301, longitude: -1.974 }],
];

// as STADIUMS writes them
export const normalizeStadium = (stadium: string) =>
  stadium
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ');

// Where a match is played: the stadium named by allrugby when it is known here,
// else the home club's ground, saying so
export const getVenue = (
  club: string,
  stadium?: string,
): { venue: Venue; unknownStadium?: boolean } | null => {
  const name = stadium && normalizeStadium(stadium);
  const known = name && STADIUMS.find(([part]) => part.test(name))?.[1];
  if (known) return { venue: known };
  const venue = VENUES[club];
  return venue ? { venue, unknownStadium: !!stadium } : null;
};

type Place = { stadium?: string; unknownStadium?: boolean };

export type Weather =
  | ({ indoor: true } & Place)
  | (Place & {
      indoor?: false;
      icon: string;
      label: string;
      // at kick-off, °C
      temperature: number;
      // over the match
      rain: number;
      gusts: number;
      // false once the match has kicked off
      isForecast: boolean;
    });

// Saved weather that will not change: indoors, or read once the match had kicked
// off. A saved forecast is not.
export const isSettled = (weather?: Weather) =>
  !!weather && (weather.indoor === true || !weather.isForecast);

// What the admin's save asks for: all of the current round, and for a past one
// the matches without settled weather
export const getMatchesToSave = <T extends { clubdom: string }>(
  matches: T[],
  saved: Record<string, Weather>,
  isCurrentRound: boolean,
): T[] =>
  isCurrentRound
    ? matches
    : matches.filter((m) => !isSettled(saved[m.clubdom]));

// The hourly part of an Open-Meteo response, times in GMT
export type Hourly = {
  time: string[];
  temperature_2m: (number | null)[];
  precipitation: (number | null)[];
  weather_code: (number | null)[];
  wind_gusts_10m: (number | null)[];
  is_day: (number | null)[];
};

const HOUR = 3_600_000;

// The kick-off, or null while its time is not announced (midnight in the file)
export const getKickOff = (dateMatch: string): Date | null => {
  const date = new Date(dateMatch);
  return Number.isNaN(date.getTime()) || date.getUTCHours() === 0 ? null : date;
};

// The hour nearest to kick-off gives the temperature. Rain, gusts and the icon
// cover the two hours that follow, as rain starting during the match counts.
export const readMatchWeather = (
  hourly: Hourly,
  kickOff: Date,
): Omit<Extract<Weather, { icon: string }>, 'isForecast'> | null => {
  const nearest = new Date(Math.round(kickOff.getTime() / HOUR) * HOUR);
  const i = hourly.time.indexOf(nearest.toISOString().slice(0, 16));
  const temperature = hourly.temperature_2m[i];
  if (i < 0 || temperature == null) return null;
  const values = (list: (number | null)[], from: number) =>
    list.slice(from, i + 3).map((v) => v ?? 0);
  // the codes are ordered by severity, near enough
  const code = Math.max(...values(hourly.weather_code, i));
  return {
    ...describeCode(code, hourly.is_day[i] !== 0),
    temperature: Math.round(temperature),
    // each hour's figure is the rain of the hour before it
    rain:
      Math.round(
        values(hourly.precipitation, i + 1).reduce((a, b) => a + b, 0) * 10,
      ) / 10,
    gusts: Math.round(Math.max(...values(hourly.wind_gusts_10m, i))),
  };
};

// WMO weather codes
export const describeCode = (code: number, isDay = true) => {
  if (code >= 95) return { icon: '⛈️', label: 'Thunderstorm' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { icon: '🌨️', label: 'Snow' };
  if (code >= 51) return { icon: '🌧️', label: code < 61 ? 'Drizzle' : 'Rain' };
  if (code >= 45) return { icon: '🌫️', label: 'Fog' };
  if (code === 3) return { icon: '☁️', label: 'Overcast' };
  if (code >= 1)
    return { icon: isDay ? '⛅' : '☁️', label: 'Partly cloudy' };
  return { icon: isDay ? '☀️' : '🌙', label: 'Clear' };
};
