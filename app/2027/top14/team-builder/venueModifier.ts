// A starter's individual points rise at home and with a bigger winning margin,
// beyond the team points. This moves their average by how this match differs
// from the ones they started before. Bench players showed no such effect.
import { getRoundPlayerOnlyPoints } from '../statsUtil';

// Only half the measured effect: the gain in the backtest is not proven
export const VENUE_STRENGTH = 0.5;

// round number -> fixtures, with scores once played
export type Fixtures = Record<
  number,
  {
    clubdom: string;
    clubext: string;
    but_dom: string | number;
    but_ext: string | number;
  }[]
>;

// plain objects, so a server page can pass it to a client component
export type VenueModel = {
  // individual points for playing at home, and per point of margin
  home: number;
  margin: number;
  // each fitted without the other, for the backtest's rows on one of the two
  homeAlone: number;
  marginAlone: number;
  // player id -> their past starts: share at home and average margin
  history: Record<string, { home: number; margin: number }>;
};

type Start = {
  playerId: number;
  points: number;
  home: number;
  margin: number;
};

// Fitted on starts before `beforeRound`, comparing each player with themselves
export const getVenueModel = (
  players: any[],
  fixtures: Fixtures,
  beforeRound: number,
): VenueModel => {
  const byPlayer = players
    .map((p) => getStarts(p, fixtures, beforeRound))
    .filter((starts) => starts.length);

  // two-variable least squares, each player's own averages taken out
  let hh = 0;
  let hm = 0;
  let mm = 0;
  let hy = 0;
  let my = 0;
  const history: VenueModel['history'] = {};
  for (const starts of byPlayer) {
    const average = (key: 'points' | 'home' | 'margin') =>
      starts.reduce((sum, s) => sum + s[key], 0) / starts.length;
    const mean = {
      points: average('points'),
      home: average('home'),
      margin: average('margin'),
    };
    history[starts[0]!.playerId] = { home: mean.home, margin: mean.margin };
    for (const s of starts) {
      const h = s.home - mean.home;
      const m = s.margin - mean.margin;
      const y = s.points - mean.points;
      hh += h * h;
      hm += h * m;
      mm += m * m;
      hy += h * y;
      my += m * y;
    }
  }
  const det = hh * mm - hm * hm;
  return {
    // nothing to tell the two apart: no effect
    home: det > 1e-9 ? (hy * mm - my * hm) / det : 0,
    margin: det > 1e-9 ? (my * hh - hy * hm) / det : 0,
    homeAlone: hh > 1e-9 ? hy / hh : 0,
    marginAlone: mm > 1e-9 ? my / mm : 0,
    history,
  };
};

// 0 for a player without an earlier start
export const getVenueModifier = ({
  model,
  playerId,
  isHome,
  margin,
}: {
  model: VenueModel;
  playerId: number;
  isHome: boolean;
  // predicted, from the player's club point of view
  margin: number;
}): number => {
  const usual = model.history[playerId];
  if (!usual) return 0;
  return (
    VENUE_STRENGTH *
    (model.home * (Number(isHome) - usual.home) +
      model.margin * (margin - usual.margin))
  );
};

// --- helpers ---

const getStarts = (
  player: any,
  fixtures: Fixtures,
  beforeRound: number,
): Start[] => {
  const getPoints = getRoundPlayerOnlyPoints(player);
  return (player.stats?.detail ?? []).flatMap((r: any) => {
    if (!r.titulaire || r.numero >= beforeRound) return [];
    const match = fixtures[r.numero]?.find(
      (m) => m.clubdom === player.club || m.clubext === player.club,
    );
    if (!match) return [];
    const isHome = match.clubdom === player.club;
    const margin =
      (parseInt(String(match.but_dom)) - parseInt(String(match.but_ext))) *
      (isHome ? 1 : -1);
    if (Number.isNaN(margin)) return [];
    return [
      {
        playerId: player.id,
        points: getPoints(r),
        home: Number(isHome),
        margin,
      },
    ];
  });
};
