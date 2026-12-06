import {
  getTypicalScores,
  predictRound,
  type Margins,
  type Match,
  type Prediction,
} from '../admin/backtest/backtest';
import { getUsualHomeMargin } from '../admin/backtest/margins';
import { MAX_TRIES } from './projectPlayer';
import { THIN_MAX_COUNT, THIN_WEIGHT } from './thinRecord';
import { getVenueModel, getVenueModifier } from './venueModifier';

// Club -> margin from that club's point of view, from the home margins by home
// club (a fixture without one gets `fallback`). Null with no margins at all.
export const toClubMargins = (
  matches: Match[],
  byHomeClub: Margins | undefined,
  fallback: number,
): Margins | null => {
  if (!byHomeClub || !Object.keys(byHomeClub).length) return null;
  return Object.fromEntries(
    matches.flatMap((m) => {
      const margin = byHomeClub[m.clubdom] ?? fallback;
      return [
        [m.clubdom, margin],
        [m.clubext, -margin],
      ];
    }),
  );
};

// What the team builder predicts for a past round with its defaults (home and
// margin, thin records, at most one try a match), from the earlier rounds only
// and the bookmakers' margins. Null without odds. The backtest's "Team builder".
export const getBuilderPrediction = ({
  players,
  fixtures,
  bookMargins,
  round,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  bookMargins: Margins | undefined;
  round: number;
}): Prediction[] | null => {
  const matches = fixtures[round] ?? [];
  const margins = toClubMargins(
    matches,
    bookMargins,
    getUsualHomeMargin(fixtures, round) ?? 0,
  );
  if (!margins) return null;
  const venueModel = getVenueModel(players, fixtures, round);
  return predictRound({
    players,
    matches,
    round,
    margins,
    maxTries: MAX_TRIES,
    blend: {
      typical: getTypicalScores(players, round, { maxTries: MAX_TRIES }),
      weight: THIN_WEIGHT,
      maxCount: THIN_MAX_COUNT,
    },
    starterAdjustment: (p, _minutes, fixture) =>
      getVenueModifier({ model: venueModel, playerId: p.id, ...fixture }),
  });
};
