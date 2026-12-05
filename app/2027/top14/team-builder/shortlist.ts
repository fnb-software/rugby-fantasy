import {
  getRoundPlayerOnlyPoints,
  getStatPointsMultiplier,
} from '../statsUtil';

// Minutes of "typical player for the position" mixed into each player's rate,
// so a couple of tries in a short cameo don't top the list
export const PRIOR_MINUTES = 150;
const MATCH_MINUTES = 80;
const RECENT_GAMES = 4;

export type Baseline = {
  pointsPerMinute: number;
  starterMinutes: number;
  subMinutes: number;
};

// Typical figures per position, over every appearance
export const getBaselines = (players: any[]): Record<string, Baseline> => {
  const totals: Record<string, any> = {};
  for (const p of players) {
    const getPoints = getRoundPlayerOnlyPoints(p);
    const t = (totals[p.position] ??= {
      points: 0,
      minutes: 0,
      starts: 0,
      startMinutes: 0,
      subs: 0,
      subMinutes: 0,
    });
    for (const r of getAppearances(p)) {
      t.points += getPoints(r);
      t.minutes += r.minutes ?? 0;
      if (r.titulaire) {
        t.starts += 1;
        t.startMinutes += r.minutes ?? 0;
      } else {
        t.subs += 1;
        t.subMinutes += r.minutes ?? 0;
      }
    }
  }
  return Object.fromEntries(
    Object.entries(totals).map(([position, t]) => [
      position,
      {
        pointsPerMinute: t.minutes ? t.points / t.minutes : 0,
        starterMinutes: t.starts ? t.startMinutes / t.starts : 60,
        subMinutes: t.subs ? t.subMinutes / t.subs : 20,
      },
    ]),
  );
};

// Minutes to expect in a role: the player's own, else typical for the position
export const getDefaultMinutes = (
  player: any,
  role: 'starter' | 'sub',
  baseline: Baseline,
): number => {
  const isSub = role === 'sub';
  const count = isSub ? player.subCount : player.startCount;
  return Math.round(
    count
      ? isSub
        ? player.subMinutes
        : player.starterMinutes
      : isSub
      ? baseline.subMinutes
      : baseline.starterMinutes,
  );
};

// How strong a player is per minute, counting starts and bench games alike
export const getForm = (player: any, baseline: Baseline) => {
  const getPoints = getRoundPlayerOnlyPoints(player);
  const getMultiplier = getStatPointsMultiplier({
    isForward: isForward(player.position),
  });
  const games = getAppearances(player).map((r) => ({
    round: r.numero as number,
    started: !!r.titulaire,
    minutes: (r.minutes ?? 0) as number,
    points: getPoints(r) as number,
    tries: getTries(r).reduce(
      (sum: number, s: any) => sum + (Number(s.total) || 0),
      0,
    ) as number,
    tryPoints: getTries(r).reduce(
      (sum: number, s: any) => sum + getMultiplier(s) * (s.total || 0),
      0,
    ) as number,
  }));
  const sum = (key: 'minutes' | 'points' | 'tries' | 'tryPoints') =>
    games.reduce((total, g) => total + g[key], 0);
  const minutes = sum('minutes');
  const per80 = (points: number) =>
    minutes ? (points / minutes) * MATCH_MINUTES : 0;

  return {
    pointsPerMinute:
      (sum('points') + baseline.pointsPerMinute * PRIOR_MINUTES) /
      (minutes + PRIOR_MINUTES),
    // raw figures, to see what the player's record is made of
    minutes,
    triesPer80: per80(sum('tries')),
    tryPointsPer80: per80(sum('tryPoints')),
    otherPer80: per80(sum('points') - sum('tryPoints')),
    recent: games.sort((a, b) => b.round - a.round).slice(0, RECENT_GAMES),
  };
};

// Individual points at the player's rate, plus team points, over `minutes`
export const estimatePoints = ({
  pointsPerMinute,
  teamPoints,
  minutes,
}: {
  pointsPerMinute: number;
  teamPoints: number;
  minutes: number;
}): number =>
  pointsPerMinute * minutes + (teamPoints * minutes) / MATCH_MINUTES;

// --- helpers ---

const getAppearances = (player: any): any[] =>
  (player.stats?.detail ?? []).filter(
    (r: any) => r.titulaire || r.remplacant,
  );

const getTries = (appearance: any): any[] =>
  appearance.stats.filter((s: any) => s.libelle === 'lib_essai');

const isForward = (position: string) =>
  [
    'lib_3emeligne',
    'lib_2emeligne',
    'lib_pilier',
    'lib_talonneur',
  ].includes(position);
