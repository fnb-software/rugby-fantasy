// The playing surface of a match, for the stadium it is played in. Information
// only: no score uses it. "grass" is natural or hybrid. From published sources
// as of December 2026.
import { normalizeStadium } from './weather';

export type Pitch = 'synthetic' | 'grass' | 'unknown';

const SYNTHETIC_CLUBS = ['Lyon', 'Racing 92'];
const SYNTHETIC = /gerland|defense arena|u arena|plenitude/;
// the other clubs' grounds, all hybrid
const GRASS =
  /jean dauger|chaban|pierre (fabre|antoine)|michelin|deflandre|ggl|septeo|altrad|yves du manoir|hameau|aime giral|jean bouin|mayol|ernest wallon|rabine/;

// `stadium` is allrugby's; without it the match is taken to be at the home
// club's ground. A stadium not checked here is "unknown".
export const getPitch = (club: string, stadium?: string): Pitch => {
  if (!stadium) return SYNTHETIC_CLUBS.includes(club) ? 'synthetic' : 'grass';
  const name = normalizeStadium(stadium);
  if (SYNTHETIC.test(name)) return 'synthetic';
  return GRASS.test(name) ? 'grass' : 'unknown';
};
