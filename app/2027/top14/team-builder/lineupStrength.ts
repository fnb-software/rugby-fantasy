// A starter's individual points rise when their line-up is worth more than the
// opponent's. This corrects each earlier start for the strength of the two
// line-ups of that match, and adds back that of the coming one. It is the other
// choice to venueModifier.ts, for starters only.
import { getRoundPlayerOnlyPoints } from '../statsUtil';
import { getPastPriceMargins, getPlayedRoundMargins } from './priceMargin';
import { MAX_TRIES } from './projectPlayer';
import type { Fixtures } from './venueModifier';

// plain objects, so a server page can pass it to a client component
export type LineupModel = {
  // individual points of a starter per point of line-up margin
  rate: number;
  // player id -> line-up margin of their earlier starts, on average (0 without
  // a start). Only players with an earlier game are listed.
  usual: Record<string, number>;
  // club -> line-up margin of the coming match, from the club's point of view.
  // A match without two priced line-ups is missing.
  next: Record<string, number>;
  // when given, only these players are adjusted
  only?: Record<string, true>;
};

export type LineupAdjustment = {
  // taken off the average of earlier starts
  past: number;
  // added for the coming match
  coming: number;
};

// From the starts before `round`; `margins` are the coming match's line-up
// margins by home club (getPriceMargins, or who played for a past round)
export const getLineupModel = ({
  players,
  fixtures,
  round,
  margins,
}: {
  players: any[];
  fixtures: Fixtures;
  round: number;
  margins: Record<string, number>;
}): LineupModel => {
  const past = getPastPriceMargins(players, fixtures, round);
  const usual: LineupModel['usual'] = {};
  // least squares, each player's own averages taken out
  let xy = 0;
  let xx = 0;
  for (const p of players) {
    const getPoints = getRoundPlayerOnlyPoints(p, { maxTries: MAX_TRIES });
    const earlier = (p.stats?.detail ?? []).filter(
      (r: any) => r.numero < round && (r.titulaire || r.remplacant),
    );
    if (!earlier.length) continue;
    const starts = earlier.filter((r: any) => r.titulaire);
    const known: { margin: number; points: number }[] = starts.flatMap(
      (r: any) => {
        const margin = past[r.numero]?.[p.club];
        return margin === undefined
          ? []
          : [{ margin, points: getPoints(r) }];
      },
    );
    usual[p.id] = starts.length
      ? known.reduce((sum, s) => sum + s.margin, 0) / starts.length
      : 0;
    if (known.length < 2) continue;
    const meanMargin =
      known.reduce((sum, s) => sum + s.margin, 0) / known.length;
    const meanPoints =
      known.reduce((sum, s) => sum + s.points, 0) / known.length;
    for (const s of known) {
      xy += (s.margin - meanMargin) * (s.points - meanPoints);
      xx += (s.margin - meanMargin) ** 2;
    }
  }
  const next = Object.fromEntries(
    (fixtures[round] ?? []).flatMap((m) => {
      const margin = margins[m.clubdom];
      return margin === undefined
        ? []
        : [
            [m.clubdom, margin],
            [m.clubext, -margin],
          ];
    }),
  );
  return { rate: xx ? xy / xx : 0, usual, next };
};

// For replaying a past round: who played stands in for the teamsheets
export const getPlayedLineupModel = (
  players: any[],
  fixtures: Fixtures,
  round: number,
): LineupModel =>
  getLineupModel({
    players,
    fixtures,
    round,
    margins: getPlayedRoundMargins(players, fixtures, round),
  });

// Null when the match has no line-up margin: use the home and margin modifier
export const getLineupAdjustment = (
  model: LineupModel,
  player: { id: number; club: string },
): LineupAdjustment | null => {
  if (model.only && !model.only[player.id]) return null;
  const coming = model.next[player.club];
  if (coming === undefined) return null;
  const usual = model.usual[player.id];
  // nothing known of the player: left as they are
  return usual === undefined
    ? { past: 0, coming: 0 }
    : { past: model.rate * usual, coming: model.rate * coming };
};

// The adjustment as one figure to add to an expected score. The average it
// corrects may be mixed with a typical score counted as `weight` matches, which
// leaves only the player's own share of the correction.
export const getLineupModifier = ({
  adjustment: { past, coming },
  count,
  weight,
}: {
  adjustment: LineupAdjustment;
  // earlier starts behind the average
  count: number;
  // 0 when the average is not mixed
  weight: number;
}): number => coming - (weight ? (past * count) / (count + weight) : past);
