// A correction for the strength of the two sides of a match: taken out of each
// earlier start, and added back for the coming one. The backtest's backs
// experiment builds the model (admin/backtest/unitStrength.ts).

export type LineupModel = {
  // individual points of a starter per unit of margin
  rate: number;
  // player id -> margin of their earlier starts, on average (0 without a
  // start). Only players with an earlier game are listed.
  usual: Record<string, number>;
  // club -> margin of the coming match, from the club's point of view. A match
  // that cannot be priced is missing.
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

// Null when the model has nothing for the player or the match: use the home and
// margin modifier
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
