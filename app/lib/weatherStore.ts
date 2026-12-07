// Weather saved from the admin page, shared by all users. One blob per round,
// keyed by home club.
import 'server-only';
import { get, put } from '@vercel/blob';
import type { Weather } from '../2027/top14/weather';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const weatherBlobKey = (round: number): string =>
  `top14-2027/${PREFIX}weather/round-${round}.json`; // TODO dynamic year

export const getSavedWeather = async (
  round: number,
): Promise<Record<string, Weather>> => {
  const result = await get(weatherBlobKey(round), { access: 'public' });
  if (!result || result.statusCode !== 200) return {};
  return JSON.parse(await new Response(result.stream).text());
};

export const saveWeather = async (
  round: number,
  weather: Record<string, Weather>,
): Promise<void> => {
  await put(weatherBlobKey(round), JSON.stringify(weather), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};
