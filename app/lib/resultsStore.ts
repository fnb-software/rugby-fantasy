// The season's fixtures with their results: data/rounds.js, plus the kick-off
// times and results the extension saved since it was generated. They are shared by all users, one
// blob per round, so saving a round never rewrites another.
import 'server-only';
import { get, put } from '@vercel/blob';
import rounds from '@/2027/top14/data/rounds';
import {
  applyResults,
  getRoundsToRefresh,
  type Result,
} from '../2027/top14/results';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const resultsBlobKey = (round: number): string =>
  `top14-2027/${PREFIX}results/round-${round}.json`; // TODO dynamic year

type Match = (typeof rounds)[number]['journee']['matchs'][number];

export const getFileFixtures = (): Record<number, Match[]> =>
  Object.fromEntries(
    rounds.map((r) => [parseInt(String(r.journee.numero)), r.journee.matchs]),
  );

// Only the rounds that can have something newer than the file are looked up
export const getFixtures = async (): Promise<Record<number, Match[]>> => {
  const fixtures = getFileFixtures();
  const saved = await Promise.all(
    getRoundsToRefresh(fixtures, new Date()).map(
      async (round) => [round, await getSavedResults(round)] as const,
    ),
  );
  for (const [round, results] of saved) {
    fixtures[round] = applyResults(fixtures[round]!, results) as Match[];
  }
  return fixtures;
};

// Replaces the round's results: the extension always sends the whole round
export const saveResults = async (
  round: number,
  results: Result[],
): Promise<void> => {
  await put(resultsBlobKey(round), JSON.stringify(results), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
};

const getSavedResults = async (round: number): Promise<Result[]> => {
  const result = await get(resultsBlobKey(round), { access: 'public' });
  if (!result || result.statusCode !== 200) return [];
  return JSON.parse(await new Response(result.stream).text()) as Result[];
};
