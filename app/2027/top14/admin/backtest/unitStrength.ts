// Backs score by what both units are worth: their back line against the other,
// and their pack against the other, plus home advantage. Only the backtest's
// "Backs: pack and backline" column uses it; forwards are left to the team
// builder's modifier. A unit's worth is the average price of those who appeared.
import { getRoundPlayerOnlyPoints } from '../../statsUtil';
import type { LineupModel } from '../../team-builder/lineupStrength';
import { MAX_TRIES } from '../../team-builder/projectPlayer';
import type { Fixtures } from '../../team-builder/venueModifier';

const FORWARDS = [
  'lib_pilier',
  'lib_talonneur',
  'lib_2emeligne',
  'lib_3emeligne',
];
// fewer priced players and a unit's average is not trusted
const MIN_FORWARDS = 8;
const MIN_BACKS = 6;

// A model in the shape of lineupStrength.ts, in points, for backs only. From the
// starts before `round`; who played in `round` stands in for the teamsheets.
export const getPlayedBackModel = (
  players: any[],
  fixtures: Fixtures,
  round: number,
): LineupModel => {
  const getGaps = makeGaps(players, fixtures);
  const backs = players.filter((p) => !FORWARDS.includes(p.position));
  const histories = backs.map((p) => {
    const getPoints = getRoundPlayerOnlyPoints(p, { maxTries: MAX_TRIES });
    const earlier: any[] = (p.stats?.detail ?? []).filter(
      (r: any) => r.numero < round && (r.titulaire || r.remplacant),
    );
    const starts = earlier.filter((r) => r.titulaire);
    return {
      id: p.id as number,
      played: earlier.length > 0,
      count: starts.length,
      known: starts.flatMap((r) => {
        const gaps = getGaps(p.club, r.numero);
        return gaps ? [{ gaps, points: getPoints(r) }] : [];
      }),
    };
  });
  const rates = fitWithinPlayers(histories.map((h) => h.known));
  const toPoints = (gaps: number[]) =>
    gaps.reduce((sum, v, i) => sum + v * rates[i]!, 0);

  const usual: LineupModel['usual'] = {};
  for (const { id, played, count, known } of histories) {
    if (!played) continue;
    usual[id] = count
      ? known.reduce((sum, s) => sum + toPoints(s.gaps), 0) / count
      : 0;
  }
  const next = Object.fromEntries(
    (fixtures[round] ?? [])
      .flatMap((m) => [m.clubdom, m.clubext])
      .flatMap((club) => {
        const gaps = getGaps(club, round);
        return gaps ? [[club, toPoints(gaps)]] : [];
      }),
  );
  return {
    rate: 1,
    usual,
    next,
    only: Object.fromEntries(backs.map((p) => [p.id, true])),
  };
};

// --- helpers ---

// [back line gap, pack gap, home (1) or away (-1)] of a club's match
const makeGaps = (players: any[], fixtures: Fixtures) => {
  const worths = new Map<string, { forwards: number; backs: number } | null>();
  const getWorth = (club: string, round: number) => {
    const key = `${club}:${round}`;
    if (!worths.has(key)) worths.set(key, getUnitPrices(players, club, round));
    return worths.get(key)!;
  };
  return (club: string, round: number): number[] | null => {
    const match = (fixtures[round] ?? []).find(
      (m) => m.clubdom === club || m.clubext === club,
    );
    if (!match) return null;
    const home = match.clubdom === club;
    const us = getWorth(club, round);
    const them = getWorth(home ? match.clubext : match.clubdom, round);
    return us && them
      ? [us.backs - them.backs, us.forwards - them.forwards, home ? 1 : -1]
      : null;
  };
};

const getUnitPrices = (players: any[], club: string, round: number) => {
  const forwards: number[] = [];
  const backs: number[] = [];
  for (const p of players) {
    if (p.club !== club) continue;
    const r = p.stats?.detail?.find((g: any) => g.numero === round);
    const price = parseFloat(String(r?.valeuravant));
    if (!(r?.titulaire || r?.remplacant) || !(price > 0)) continue;
    (FORWARDS.includes(p.position) ? forwards : backs).push(price);
  }
  const average = (v: number[]) => v.reduce((sum, x) => sum + x, 0) / v.length;
  return forwards.length >= MIN_FORWARDS && backs.length >= MIN_BACKS
    ? { forwards: average(forwards), backs: average(backs) }
    : null;
};

// Least squares of points on the gaps, each player's own averages taken out
const fitWithinPlayers = (
  players: { gaps: number[]; points: number }[][],
): number[] => {
  const size = 3;
  const xx = Array.from({ length: size }, () => Array(size).fill(0));
  const xy = Array(size).fill(0);
  for (const games of players) {
    if (games.length < 2) continue;
    const mean = (f: (g: (typeof games)[number]) => number) =>
      games.reduce((sum, g) => sum + f(g), 0) / games.length;
    const meanGaps = [0, 1, 2].map((i) => mean((g) => g.gaps[i]!));
    const meanPoints = mean((g) => g.points);
    for (const game of games) {
      const x = game.gaps.map((v, i) => v - meanGaps[i]!);
      x.forEach((v, i) => {
        xy[i] += v * (game.points - meanPoints);
        x.forEach((w, j) => (xx[i]![j] += v * w));
      });
    }
  }
  return solve(xx, xy);
};

// Gauss-Jordan; all zero when the gaps never varied enough to tell them apart
const solve = (a: number[][], b: number[]): number[] => {
  const m = a.map((row, i) => [...row, b[i]!]);
  const size = b.length;
  for (let i = 0; i < size; i++) {
    let pivot = i;
    for (let r = i + 1; r < size; r++) {
      if (Math.abs(m[r]![i]!) > Math.abs(m[pivot]![i]!)) pivot = r;
    }
    [m[i], m[pivot]] = [m[pivot]!, m[i]!];
    if (Math.abs(m[i]![i]!) < 1e-9) return Array(size).fill(0);
    for (let r = 0; r < size; r++) {
      if (r === i) continue;
      const factor = m[r]![i]! / m[i]![i]!;
      for (let c = i; c <= size; c++) m[r]![c]! -= factor * m[i]![c]!;
    }
  }
  return m.map((row, i) => row[size]! / row[i]!);
};
