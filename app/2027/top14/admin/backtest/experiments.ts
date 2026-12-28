import {
  getRoleTypicalScores,
  getTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { getVenueModel, getVenueModifier } from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import { getPriceModels, PRICE_WEIGHT } from '../../team-builder/priceShrink';
import { getBaselines } from '../../team-builder/shortlist';
import { getPlayersBefore } from '../../team-builder/playersBefore';
import {
  MAX_BENCH_TRIES,
  MAX_TRIES,
  type Fade,
  type Form,
} from '../../team-builder/projectPlayer';
import { WET_POINTS } from '../../matchHints';
import { MARGIN_SD } from '../../team-builder/teamPoints';
import { REFEREE_POINTS } from '../../referees';
import { withRest } from './rest';
import { getSlumpModifiers } from '../../team-builder/slump';
import type { LineupModel } from '../../team-builder/lineupStrength';

// New ideas are tried here against the settled strategy: in the experiments'
// solver and accuracy tables, and in the captain picks. Once an idea has proved
// itself, move it to the team builder's defaults and drop it from this list.
export type Variant = {
  key: string;
  label: string;
  // bump it when this column's formula changes, so that its saved scores are
  // solved again (savedResults.ts); 1 if not given
  version?: number;
  // the team builder's cap unless a column sets its own (0 or more) or `uncapped`
  maxTries?: number;
  uncapped?: boolean;
  fade?: Fade;
  form?: Form;
  // thin records: how many earlier appearances still blend, and the weight
  thin?: { maxCount: number; weight: number };
  // the team builder's price pull for starters (PRICE_WEIGHT matches) unless a
  // column sets its own weight or `noPrice`
  price?: { weight: number };
  noPrice?: boolean;
  // the fixture card's rain hint, applied as points (WET_POINTS)
  wet?: boolean;
  // points added in a high-scoring referee's match (referees.ts)
  referee?: boolean;
  // the first card of the season forgiven (cardRelief.ts)
  cards?: boolean;
  // bench games counted in a starter's average, each as this much of a game
  benchGames?: number;
  // the team builder's other match modifiers: line-up strength instead of home
  // and margin, or none
  lineup?: boolean;
  // the bookmaker margins moved half way to the line-up price margins, where a
  // match has both (home and margin modifier as usual)
  halfToPrice?: boolean;
  noVenue?: boolean;
  // backs by what both units are worth (unitStrength.ts), forwards as usual
  backUnits?: boolean;
  // starters moved by their recent minutes in all competitions (rest.ts)
  rest?: boolean;
  // every club's margin held within this many points either way, so a big
  // favourite counts no more than a modest one (clipMargins)
  marginCap?: number;
  // team points averaged over this spread of the result (teamPoints.ts)
  marginSd?: number;
  // outliers in a slump moved toward their last starts (slump.ts)
  // `true` for the rule's own ratio and weight
  slump?: boolean | { ratio?: number; weight?: number };
};

// The latest three results weigh almost the same, then each older one halves:
// 1, .98, .95, .48, .24, .12 (the sixth back counts a ninth of the latest)
const PLATEAU_FADE: Fade = (ago) =>
  ago < 3 ? 1 - 0.025 * ago : 0.95 * 0.5 ** (ago - 2);

export const REFERENCE: Variant = { key: 'reference', label: 'Team builder' };
export const EXPERIMENTS: Variant[] = [
  // the team builder counts one try a match: this is how it did without
  { key: 'uncapped', label: 'No try cap', uncapped: true },
  { key: 'lineup', label: 'Line-up price', lineup: true },
  {
    key: 'halfToPrice',
    label: 'Margins half way to line-up price',
    halfToPrice: true,
  },
  { key: 'noVenue', label: 'No home or margin', noVenue: true },
  { key: 'backUnits', label: 'Backs: pack and backline', backUnits: true },
  { key: 'wet', label: `Wet: ${WET_POINTS}`, wet: true },
  { key: 'referee', label: `Referee: +${REFEREE_POINTS}`, referee: true },
  { key: 'cards', label: 'First card forgiven', cards: true },
  { key: 'rest', label: 'Rest: minutes in 28 days', rest: true },
  { key: 'marginCap5', label: 'Margins capped at ±5', marginCap: 5 },
  {
    key: 'teamPointsSpread',
    label: 'Win bonus by chance of winning',
    marginSd: MARGIN_SD,
  },
  { key: 'slump', label: 'Slump: half last 2 starts', slump: true },
  {
    key: 'slump75',
    label: 'Slump: 3/4 last 2 starts',
    slump: { weight: 0.75 },
  },
  { key: 'benchGames', label: 'Bench games at half', benchGames: 0.5 },
  // the team builder pulls toward the price: this is how it did without
  { key: 'noPrice', label: 'No price pull', noPrice: true },
  { key: 'price8', label: 'Price pull, weight 8', price: { weight: 8 } },
  { key: 'fade90', label: 'Fade 0.9', fade: 0.9 },
  { key: 'plateau', label: 'Fade: last 3 flat, then halving', fade: PLATEAU_FADE },
  { key: 'form50', label: 'Form: half last 3', form: { games: 3, weight: 0.5 } },
  { key: 'form100', label: 'Form: only last 3', form: { games: 3, weight: 1 } },
];

// Margins held within [-cap, cap]: the size of a big favourite's margin is the
// least reliable part of it, and the squads built on it fell together on an upset
export const clipMargins = (margins: Margins, cap: number): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => [
      club,
      Math.max(-cap, Math.min(cap, margin)),
    ]),
  );

// Each club's bookmaker margin plus half its gap to the line-up price margin
// (same side's view); a club without both keeps what it has
export const getHalfWayMargins = (
  margins: Margins,
  priceMargins: Margins,
): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => {
      const price = priceMargins[club];
      return [club, price === undefined ? margin : margin + (price - margin) / 2];
    }),
  );

// Same settings as the team builder (bookmaker margins, home adjustment, max 1 try, thin
// records, bench starts) plus the variant's change
export const predictVariant = ({
  players,
  matches,
  round,
  margins,
  venueModel,
  variant: {
    maxTries: variantTries,
    uncapped,
    fade,
    form,
    thin,
    price,
    noPrice,
    wet,
    referee,
    cards,
    benchGames,
    lineup,
    halfToPrice,
    noVenue,
    backUnits,
    rest,
    marginCap,
    marginSd,
    slump,
  },
  lineupModel,
  backModel,
  wetClubs = [],
  refereeClubs = [],
  recentMinutes = {},
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  venueModel: ReturnType<typeof getVenueModel>;
  variant: Variant;
  // needed by the "Line-up price" column
  lineupModel?: LineupModel;
  // needed by the "Backs: pack and backline" column
  backModel?: LineupModel;
  wetClubs?: string[];
  refereeClubs?: string[];
  // by player id, for the "Rest" column
  recentMinutes?: Record<number, number>;
}): Prediction[] => {
  const maxTries = uncapped ? undefined : variantTries ?? MAX_TRIES;
  // bench scores keep their own cap, unless the column has none
  const benchMaxTries = uncapped ? undefined : MAX_BENCH_TRIES;
  const typical = getRoleTypicalScores(players, round, {
    maxTries,
    benchMaxTries,
  });
  const baselines = getBaselines(getPlayersBefore(players, round));
  const usedMargins = halfToPrice
    ? getHalfWayMargins(margins, lineupModel?.next ?? {})
    : margins;
  const predictions = predictRound({
    benchStarts: { scale: 'position', typical: typical.bench, minutes: baselines },
    players,
    matches,
    round,
    margins: marginCap === undefined ? usedMargins : clipMargins(usedMargins, marginCap),
    maxTries,
    benchMaxTries,
    fade,
    form,
    marginSd,
    slump: slump
      ? getSlumpModifiers(players, round, {
          maxTries,
          ...(slump === true ? {} : slump),
        })
      : undefined,
    cardRelief: cards,
    startsWithBench: benchGames
      ? {
          weight: benchGames,
          typical: getTypicalScores(players, round, { maxTries }),
        }
      : undefined,
    subPrice: {
      models: getPriceModels(players, round, {
        maxTries: benchMaxTries,
        role: 'sub',
      }),
      weight: PRICE_WEIGHT,
    },
    price: noPrice
      ? undefined
      : {
          models: getPriceModels(players, round, { maxTries }),
          weight: price?.weight ?? PRICE_WEIGHT,
        },
    blend: {
      typical: typical.thin,
      weight: thin?.weight ?? THIN_WEIGHT,
      maxCount: thin?.maxCount ?? THIN_MAX_COUNT,
      minutes: baselines,
    },
    lineup: lineup ? lineupModel : backUnits ? backModel : undefined,
    starterAdjustment: noVenue
      ? undefined
      : (p, _minutes, fixture) =>
          getVenueModifier({ model: venueModel, playerId: p.id, ...fixture }),
  });
  const rested = rest ? withRest(predictions, recentMinutes) : predictions;
  // a column's flat points for everyone at the clubs concerned
  const clubs = wet ? wetClubs : referee ? refereeClubs : [];
  const points = wet ? WET_POINTS : REFEREE_POINTS;
  if (!clubs.length) return rested;
  const ids = new Set(
    players.filter((p) => clubs.includes(p.club)).map((p) => p.id),
  );
  return rested.map((p) =>
    ids.has(p.id)
      ? {
          ...p,
          expectedStarterPoints: p.expectedStarterPoints + points,
          expectedSubPoints: p.expectedSubPoints + points,
        }
      : p,
  );
};
