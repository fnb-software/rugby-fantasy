// Try scorer odds pasted on the admin page. One blob per match: matches are
// pasted one after the other, and a shared file read back from the CDN could
// still be the old one and lose the match before.
import 'server-only';
import { get } from './blob';
import { putIfChanged } from './putIfChanged';
import type { MatchTryOdds } from '../2027/top14/admin/tryScorerOdds';

const PREFIX = process.env.BLOB_PREFIX ?? '';

const tryOddsBlobKey = (round: number, homeClub: string): string =>
  `top14-2027/${PREFIX}try-odds/round-${round}/${homeClub
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\W+/g, '-')}.json`; // TODO dynamic year

export const getMatchTryOdds = async (
  round: number,
  homeClub: string,
): Promise<MatchTryOdds | null> => {
  const result = await get(tryOddsBlobKey(round, homeClub), {
    access: 'public',
  });
  if (!result || result.statusCode !== 200) return null;
  return JSON.parse(await new Response(result.stream).text());
};

export const saveMatchTryOdds = async (
  round: number,
  homeClub: string,
  odds: MatchTryOdds,
): Promise<void> => {
  await putIfChanged(tryOddsBlobKey(round, homeClub), odds);
};
