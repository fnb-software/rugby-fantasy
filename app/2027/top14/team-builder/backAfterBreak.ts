// Expensive players who have not played for a while: their record says little or
// nothing, so the shortlists can miss them. A reminder only, no score uses it.
// Rounds 2 to 4 are too early for a break: they look for dearer players without
// a game yet.
import { getPriceBefore } from './priceShrink';

export const MIN_BREAK_PRICE = 12;
export const BREAK_ROUNDS = 4;
export const MIN_EARLY_PRICE = 14;
// The game gives no price for a round not played. About what an expensive player
// without a game loses each round.
export const DECAY_PER_ROUND = 0.3;

type Player = { valeur?: unknown; stats?: { detail?: any[] } };

export type Break = {
  // the price their last game left them with, or the estimated opening price
  price: number;
  // undefined: no game yet this season
  lastRound?: number;
};

// too few rounds behind to speak of a break
export const isEarlyRound = (round: number): boolean => round <= BREAK_ROUNDS;

// undefined when the player does not qualify for `round`. Takes the whole
// history, including `round` and later when the snapshot has them.
export const getBreak = (player: Player, round: number): Break | undefined => {
  // nobody has a game before round 1
  if (round <= 1) return undefined;
  const early = isEarlyRound(round);
  const games = (player.stats?.detail ?? [])
    .filter((r) => r.titulaire || r.remplacant)
    .sort((a, b) => a.numero - b.numero);
  const last = games.filter((r) => r.numero < round).at(-1);
  if (last && (early || last.numero >= round - BREAK_ROUNDS)) return undefined;
  const price = last
    ? Number(last.valeurapres ?? getPriceBefore(player, round))
    : getOpeningPrice(player, games[0], round);
  // to one decimal, as the game's prices are: 10.8 + 4 * 0.3 must reach 12
  const rounded = Math.round(price * 10) / 10;
  return rounded >= (early ? MIN_EARLY_PRICE : MIN_BREAK_PRICE)
    ? { price: rounded, lastRound: last?.numero }
    : undefined;
};

// For a player without a game before `round`: back from the price at their first
// game, or from today's price when they have none
const getOpeningPrice = (
  player: Player,
  firstGame: any,
  round: number,
): number =>
  firstGame?.valeuravant != null
    ? Number(firstGame.valeuravant) + DECAY_PER_ROUND * (firstGame.numero - 1)
    : (Number(player.valeur) || 0) + DECAY_PER_ROUND * (round - 1);

export const describeBreak = ({ price, lastRound }: Break): string =>
  lastRound === undefined
    ? `~${price.toFixed(1)}, no game yet`
    : `${price.toFixed(1)}, last played round ${lastRound}`;
