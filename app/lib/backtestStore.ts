// The solved backtest scores, one blob per user and season as the player
// snapshot they are solved from (admin/backtest/savedResults.ts).
import 'server-only';
import { get } from './blob';
import {
  mergeSavedResults,
  parseSavedResults,
  type SavedResults,
} from '../2027/top14/admin/backtest/savedResults';
import { putIfChanged } from './putIfChanged';

const PREFIX = process.env.BLOB_PREFIX ?? '';

// `year` is the one the season ends in
const backtestBlobKey = (userId: string, year: number): string =>
  `backtest/${year}/${PREFIX}${userId}.json`;

const SEASON = 2027; // TODO dynamic year

// Null when nothing is saved; throws when the store cannot be read
export const getSavedBacktest = async (
  userId: string,
  year = SEASON,
): Promise<SavedResults | null> => {
  const result = await get(backtestBlobKey(userId, year), {
    access: 'public',
  });
  if (!result) return null;
  if (result.statusCode !== 200) {
    throw new Error(`Backtest results: status ${result.statusCode}`);
  }
  return parseSavedResults(
    JSON.parse(await new Response(result.stream).text()),
  );
};

// Merged with what is stored, which a second tab may have added to. A failed
// read throws, so it never counts as nothing saved. False when what is stored
// is of newer code, and nothing was written.
export const saveBacktest = async (
  userId: string,
  results: SavedResults,
  year = SEASON,
): Promise<boolean> => {
  const merged = mergeSavedResults(
    await getSavedBacktest(userId, year),
    results,
  );
  if (!merged) return false;
  await putIfChanged(backtestBlobKey(userId, year), merged);
  return true;
};
