import { getTeamPoints } from '../statsUtil';

// How far a match's real margin typically lands from the forecast, in points
// (the backtest's "Margin accuracy": 10 to 13 mean error, so about 13 to 15
// standard deviation)
export const MARGIN_SD = 14;

// What the game gives a club for a match, averaged over where the result may
// land: a normal spread around the forecast margin. The margin part of the
// points is linear, so only the win/draw/loss step changes: it is weighted by
// the chance of each, not switched on at the forecast margin. Results are whole
// points, hence the half-point edges. Without a spread it is `getTeamPoints`.
export const getExpectedTeamPoints = ({
  isMatchHome,
  margin,
  sd,
}: {
  isMatchHome: boolean;
  margin: number;
  sd?: number;
}): number => {
  if (!sd) return getTeamPoints({ isMatchHome, result: margin });
  const win = 1 - normalCdf((0.5 - margin) / sd);
  const loss = normalCdf((-0.5 - margin) / sd);
  const draw = 1 - win - loss;
  const step = (result: number) =>
    getTeamPoints({ isMatchHome, result }) - result / 2;
  return win * step(1) + draw * step(0) + loss * step(-1) + margin / 2;
};

// Abramowitz and Stegun 7.1.26: good to about 1e-7
const normalCdf = (z: number): number => {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 +
      t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
};
