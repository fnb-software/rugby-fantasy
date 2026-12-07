// Quick checks on a starter, for the position shortlists and the captain list:
// the same idea as the supersub checklist, shown as chips. Information only: in the
// backtest no check beat the expected points consistently over two seasons, so
// they help to judge, not to rank.
import { isWet } from '../matchHints';
import { getRoundPlayerOnlyPoints } from '../statsUtil';
import type { Weather } from '../weather';
import { getPriceBefore } from './priceShrink';
import { MAX_TRIES } from './projectPlayer';

export const MIN_MARGIN = 10;
export const MIN_STARTS = 3;
export const MIN_PRICE = 10;
// starts needed to compare the latest games with the average
const MIN_FORM_STARTS = 4;
const FORM_GAMES = 3;

export type StarterCheck = {
  key: 'home' | 'margin' | 'form' | 'starts' | 'price' | 'dry';
  status: 'pass' | 'fail' | 'unknown';
  label: string;
  title: string;
};

export const getStarterChecks = ({
  player,
  margin,
  round,
}: {
  player: { isMatchHome: boolean; valeur?: unknown; stats: { detail: any[] } } & {
    position: string;
  };
  // predicted margin of his club
  margin: number | undefined;
  // the round being picked: only earlier rounds count
  round: number;
}): StarterCheck[] => {
  const points = getRoundPlayerOnlyPoints(player, { maxTries: MAX_TRIES });
  const starts = player.stats.detail
    .filter((r) => r.numero < round && r.titulaire)
    .sort((a, b) => b.numero - a.numero);
  const average = starts.length
    ? starts.reduce((sum, r) => sum + points(r), 0) / starts.length
    : 0;
  const latest = starts.slice(0, FORM_GAMES);
  const latestAverage = latest.length
    ? latest.reduce((sum, r) => sum + points(r), 0) / latest.length
    : 0;
  const price = getPriceBefore(player, round);
  return [
    {
      key: 'home',
      status: player.isMatchHome ? 'pass' : 'fail',
      label: 'Home',
      title: 'Plays at home',
    },
    {
      key: 'margin',
      status: margin === undefined ? 'unknown' : margin >= MIN_MARGIN ? 'pass' : 'fail',
      label: `Margin ${MIN_MARGIN}+`,
      title: `Predicted margin of ${MIN_MARGIN} or more`,
    },
    {
      key: 'form',
      status:
        starts.length < MIN_FORM_STARTS
          ? 'unknown'
          : latestAverage > average
            ? 'pass'
            : 'fail',
      label: 'Form',
      title: `Last ${FORM_GAMES} starts above his average of the season`,
    },
    {
      key: 'starts',
      status: starts.length >= MIN_STARTS ? 'pass' : 'fail',
      label: `${MIN_STARTS}+ starts`,
      title: `${MIN_STARTS} or more earlier starts`,
    },
    {
      key: 'price',
      status: price > 0 ? (price >= MIN_PRICE ? 'pass' : 'fail') : 'unknown',
      label: `Price ${MIN_PRICE}+`,
      title: `Priced ${MIN_PRICE} or more before the round: such players did better than expected last season`,
    },
  ];
};

// For the captain and supersub lists. `weather` is that of the player's match.
export const getDryCheck = (weather?: Weather): StarterCheck => ({
  key: 'dry',
  status: !weather ? 'unknown' : isWet(weather) ? 'fail' : 'pass',
  label: 'Dry',
  title:
    'Less than 0.5 mm of rain, or under a roof. Captain and supersub candidates tended to score less in the wet, on too few cases to be sure',
});
