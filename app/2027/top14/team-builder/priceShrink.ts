// A player's average is partly luck, most for a cheap player doing well. The game's
// price, set before the round, says what a player of that position is worth: the
// average is pulled toward it, as if the price counted for `weight` matches.
// It is on by default in the team builder for starters and, with lines fitted on
// bench games, for bench players, replacing the thin-record blend.
import { getRoundPlayerOnlyPoints } from '../statsUtil';
import { blendAverage } from '../admin/backtest/backtest';

// The price counts as this many matches
export const PRICE_WEIGHT = 5;
// the heavier pull the backtest tries and the settings offer for starters
export const HEAVY_PRICE_WEIGHT = 8;

// individual points by price, for each position: average = a + b * price
export type PriceModels = Record<string, { a: number; b: number }>;

// Players per position needed to trust a line
const MIN_PLAYERS = 8;

// The price a player had before a round, from the game's history; the current
// price when there is none
export const getPriceBefore = (
  player: { valeur?: unknown; stats?: { detail?: any[] } },
  round: number,
): number => {
  const detail = player.stats?.detail ?? [];
  const current = detail.find(
    (r) => r.numero === round && r.valeuravant != null,
  );
  if (current) return Number(current.valeuravant);
  const previous = detail
    .filter((r) => r.numero < round && r.valeurapres != null)
    .sort((a, b) => b.numero - a.numero)[0];
  return previous ? Number(previous.valeurapres) : Number(player.valeur) || 0;
};

// The price to mix in for a round. For the round still to be played (`live`) it
// is today's: the game states no price for a round a player misses, so the one
// after their last game can be weeks old.
const getRoundPrice = (
  player: { valeur?: unknown; stats?: { detail?: any[] } },
  round: number,
  live: boolean,
): number => {
  const played = player.stats?.detail?.some(
    (r) => r.numero === round && r.valeuravant != null,
  );
  return live && !played
    ? Number(player.valeur) || 0
    : getPriceBefore(player, round);
};

// Fitted on the starts (or bench games) before `round`, with the prices of the
// time
export const getPriceModels = (
  players: any[],
  round: number,
  {
    maxTries,
    role = 'starter',
    live = false,
  }: { maxTries?: number; role?: 'starter' | 'sub'; live?: boolean } = {},
): PriceModels => {
  const byPosition = new Map<string, { price: number; average: number }[]>();
  for (const p of players) {
    const points = getRoundPlayerOnlyPoints(p, { maxTries });
    const games = (p.stats?.detail ?? []).filter(
      (r: any) =>
        r.numero < round &&
        (role === 'starter' ? r.titulaire : r.remplacant && !r.titulaire),
    );
    const price = getRoundPrice(p, round, live);
    if (!games.length || !(price > 0)) continue;
    const average =
      games.reduce((sum: number, r: any) => sum + points(r), 0) / games.length;
    const list = byPosition.get(p.position) ?? [];
    list.push({ price, average });
    byPosition.set(p.position, list);
  }
  const models: PriceModels = {};
  for (const [position, list] of byPosition) {
    if (list.length < MIN_PLAYERS) continue;
    const meanPrice = list.reduce((s, x) => s + x.price, 0) / list.length;
    const meanAverage = list.reduce((s, x) => s + x.average, 0) / list.length;
    const spread = list.reduce((s, x) => s + (x.price - meanPrice) ** 2, 0);
    if (!spread) continue;
    const b =
      list.reduce(
        (s, x) => s + (x.price - meanPrice) * (x.average - meanAverage),
        0,
      ) / spread;
    models[position] = { a: meanAverage - b * meanPrice, b };
  }
  return models;
};

// undefined when the position has no line or the player no price
export const getPricePrior = (
  models: PriceModels,
  player: { position: string; valeur?: unknown; stats?: { detail?: any[] } },
  round: number,
  { live = false }: { live?: boolean } = {},
): number | undefined => {
  const model = models[player.position];
  const price = getRoundPrice(player, round, live);
  return model && price > 0 ? model.a + model.b * price : undefined;
};

// What to add to the individual average in a role; undefined without a price line
export const getPriceShrinkModifier = ({
  average,
  count,
  prior,
  weight = PRICE_WEIGHT,
}: {
  average: number;
  count: number;
  prior: number | undefined;
  weight?: number;
}): number | undefined =>
  prior === undefined
    ? undefined
    : blendAverage({ average, count, typical: prior, weight }) - average;
