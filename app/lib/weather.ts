// Asks Open-Meteo for the weather of a round's matches. Only stadium positions
// and dates are sent. A failure leaves the weather out, never the page.
import 'server-only';
import {
  getKickOff,
  getVenue,
  readMatchWeather,
  type MatchInfo,
  type Weather,
} from '../2027/top14/weather';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
// what the forecasts said, for matches already played
const PAST_URL = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
const DAY = 86_400_000;
// how far ahead the forecast goes
const FORECAST_DAYS = 15;

// Keyed by home club. `info` is allrugby's, preferred to the fixtures' time and
// the home ground. A match is left out while its kick-off time is unknown or
// too far ahead.
export const getRoundWeather = async (
  matches: { clubdom: string; date_match: string }[],
  info: Record<string, MatchInfo> = {},
  now = new Date(),
): Promise<Record<string, Weather>> => {
  const result: Record<string, Weather> = {};
  const wanted = matches.flatMap((match) => {
    const known = info[match.clubdom];
    const found = getVenue(match.clubdom, known?.stadium);
    if (!found) return [];
    const { venue, unknownStadium } = found;
    const place = { stadium: known?.stadium, unknownStadium };
    if ('indoor' in venue) {
      result[match.clubdom] = { indoor: true, ...place };
      return [];
    }
    const kickOff = getKickOff(known?.kickOff ?? match.date_match);
    if (!kickOff) return [];
    if (kickOff.getTime() - now.getTime() > FORECAST_DAYS * DAY) return [];
    return [{ club: match.clubdom, venue, place, kickOff }];
  });

  for (const isForecast of [true, false]) {
    const group = wanted.filter((m) => m.kickOff > now === isForecast);
    if (!group.length) continue;
    const dates = group.map((m) => m.kickOff.toISOString().slice(0, 10)).sort();
    const params = new URLSearchParams({
      latitude: group.map((m) => m.venue.latitude).join(),
      longitude: group.map((m) => m.venue.longitude).join(),
      hourly:
        'temperature_2m,precipitation,weather_code,wind_gusts_10m,is_day',
      start_date: dates[0]!,
      end_date: dates[dates.length - 1]!,
      timezone: 'GMT',
    });
    try {
      const res = await fetch(
        `${isForecast ? FORECAST_URL : PAST_URL}?${params}`,
        {
          signal: AbortSignal.timeout(4000),
          // forecasts change; the past does not
          next: { revalidate: isForecast ? 3600 : 86_400 },
        },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      // one location comes alone, several as a list, in the order asked
      const locations = Array.isArray(body) ? body : [body];
      group.forEach((m, i) => {
        const weather = readMatchWeather(locations[i].hourly, m.kickOff);
        if (weather) result[m.club] = { ...weather, ...m.place, isForecast };
      });
    } catch (e) {
      console.error('Weather unavailable', e);
    }
  }
  return result;
};
