// A margin from what the two line-ups are worth: each side's average player
// price against the other's, plus home advantage, fitted on earlier rounds.
// A cross-check for the bookmaker margin, which it did not improve on.
import { matchesName } from '../statsUtil';
import { entryName, type Teamsheet } from '../teamsheets';
import type { Fixtures } from './venueModifier';

// fewer players with a price and a side's average is not trusted
export const MIN_PRICED_PLAYERS = 20;
// two rounds
const MIN_FITTED_MATCHES = 14;

// Home margin of each fixture of `round` with two usable teamsheets, keyed by
// home club
export const getPriceMargins = ({
  players,
  fixtures,
  round,
  teamsheets,
}: {
  players: any[];
  fixtures: Fixtures;
  round: number;
  teamsheets: Record<string, Teamsheet>;
}): Record<string, number> => {
  const model = fitModel(players, fixtures, round);
  if (!model) return {};
  return Object.fromEntries(
    (fixtures[round] ?? []).flatMap((m) => {
      const home = getSheetPrice(players, m.clubdom, round, teamsheets);
      const away = getSheetPrice(players, m.clubext, round, teamsheets);
      return home === null || away === null
        ? []
        : [[m.clubdom, model.home + model.perPrice * (home - away)]];
    }),
  );
};

// The same figure for past rounds, from who actually appeared, each round
// fitted on the ones before: round -> home club -> margin
export const getPlayedPriceMargins = (
  players: any[],
  fixtures: Fixtures,
  // only these rounds, all of them unless given
  only?: number[],
): Record<string, Record<string, number>> =>
  Object.fromEntries(
    Object.entries(fixtures).flatMap(([key, matches]) => {
      const round = Number(key);
      if (only && !only.includes(round)) return [];
      const model = fitModel(players, fixtures, round);
      if (!model) return [];
      const margins = matches.flatMap((m) => {
        const home = getPlayedPrice(players, m.clubdom, round);
        const away = getPlayedPrice(players, m.clubext, round);
        return home === null || away === null
          ? []
          : [[m.clubdom, model.home + model.perPrice * (home - away)]];
      });
      return margins.length ? [[key, Object.fromEntries(margins)]] : [];
    }),
  );

// The line-up margin of every match before `beforeRound`, by who played, all
// from one fit on those matches: round -> club -> margin from its point of view
export const getPastPriceMargins = (
  players: any[],
  fixtures: Fixtures,
  beforeRound: number,
): Record<string, Record<string, number>> => {
  const model = fitModel(players, fixtures, beforeRound);
  if (!model) return {};
  return Object.fromEntries(
    Object.entries(fixtures)
      .filter(([round]) => Number(round) < beforeRound)
      .map(([key, matches]) => [
        key,
        Object.fromEntries(
          matches.flatMap((m) => {
            const home = getPlayedPrice(players, m.clubdom, Number(key));
            const away = getPlayedPrice(players, m.clubext, Number(key));
            if (home === null || away === null) return [];
            const margin = model.home + model.perPrice * (home - away);
            return [
              [m.clubdom, margin],
              [m.clubext, -margin],
            ];
          }),
        ),
      ]),
  );
};

// One round of getPlayedPriceMargins, by home club
export const getPlayedRoundMargins = (
  players: any[],
  fixtures: Fixtures,
  round: number,
): Record<string, number> =>
  getPlayedPriceMargins(players, fixtures, [round])[String(round)] ?? {};

// --- helpers ---

// margin = home + perPrice * (home price - away price), least squares
const fitModel = (players: any[], fixtures: Fixtures, beforeRound: number) => {
  const matches = Object.entries(fixtures)
    .filter(([round]) => Number(round) < beforeRound)
    .flatMap(([key, list]) =>
      list.flatMap((m) => {
        const margin =
          parseInt(String(m.but_dom)) - parseInt(String(m.but_ext));
        const home = getPlayedPrice(players, m.clubdom, Number(key));
        const away = getPlayedPrice(players, m.clubext, Number(key));
        return Number.isNaN(margin) || home === null || away === null
          ? []
          : [{ gap: home - away, margin }];
      }),
    );
  if (matches.length < MIN_FITTED_MATCHES) return null;
  const meanGap = average(matches.map((m) => m.gap));
  const meanMargin = average(matches.map((m) => m.margin));
  const spread = matches.reduce((sum, m) => sum + (m.gap - meanGap) ** 2, 0);
  const perPrice = spread
    ? matches.reduce(
        (sum, m) => sum + (m.gap - meanGap) * (m.margin - meanMargin),
        0,
      ) / spread
    : 0;
  return { home: meanMargin - perPrice * meanGap, perPrice };
};

// Of those who appeared, at their price before that round
const getPlayedPrice = (players: any[], club: string, round: number) =>
  averagePrice(
    players
      .filter((p) => p.club === club)
      .flatMap((p) => {
        const r = getRound(p, round);
        return r?.titulaire || r?.remplacant ? [r.valeuravant] : [];
      }),
  );

// Of the teamsheet's players found in the stats
const getSheetPrice = (
  players: any[],
  club: string,
  round: number,
  teamsheets: Record<string, Teamsheet>,
) => {
  const sheet = teamsheets[club];
  if (!sheet) return null;
  const squad = players.filter((p) => p.club === club);
  return averagePrice(
    [...sheet.starters, ...sheet.subs].flatMap((entry) => {
      const found = squad.filter((p) => matchesName(p, entryName(entry)));
      // two players answering to one name: no telling which price
      return found.length === 1
        ? [getRound(found[0], round)?.valeuravant ?? found[0].valeur]
        : [];
    }),
  );
};

const getRound = (player: any, round: number) =>
  player.stats?.detail?.find((r: any) => r.numero === round);

const averagePrice = (values: (string | number | undefined)[]) => {
  const prices = values.map((v) => parseFloat(String(v))).filter((v) => v > 0);
  return prices.length >= MIN_PRICED_PLAYERS ? average(prices) : null;
};

const average = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
