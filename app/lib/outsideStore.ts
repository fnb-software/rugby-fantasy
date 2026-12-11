// Appearances outside the Top 14, imported from the admin page: one blob.
import 'server-only';
import { get } from './blob';
import { putIfChanged } from './putIfChanged';
import { NO_OUTSIDE, type Outside } from '../2027/top14/outside';

const PREFIX = process.env.BLOB_PREFIX ?? '';
const KEY = `top14-2027/${PREFIX}outside/appearances.json`; // TODO dynamic year

export const getSavedOutside = async (): Promise<Outside> => {
  const result = await get(KEY, { access: 'public' });
  if (!result || result.statusCode !== 200) return NO_OUTSIDE;
  return JSON.parse(await new Response(result.stream).text());
};

export const saveOutside = async (outside: Outside): Promise<void> => {
  // dated each time, so that a press with nothing new still counts
  await putIfChanged(KEY, { ...outside, importedAt: new Date().toISOString() });
};
