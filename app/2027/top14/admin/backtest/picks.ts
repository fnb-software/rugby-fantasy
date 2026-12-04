import { getTeamPoints } from '../../statsUtil';
import {
  estimatePoints,
  getBaselines,
  getForm,
} from '../../team-builder/shortlist';
import type { Margins, Match, Prediction } from './backtest';

export type PickRole = 'captain' | 'supersub';

export type Pick = { id: number; points: number };

export type PickResult = {
  current: Pick | null;
  blended: Pick | null;
  shirt: Pick | null;
  venue: Pick | null;
  thin: Pick | null;
  all: Pick | null;
  rate: Pick | null;
  you: Pick | null;
  best: Pick | null;
};

// The shortlist's "by rate" estimate for each player, from earlier rounds only
export const getRateEstimates = ({
  players,
  matches,
  round,
  margins,
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
}): Map<number, number> => {
  const history = players.map((p) => ({
    ...p,
    stats: {
      ...p.stats,
      detail: (p.stats?.detail ?? []).filter((r: any) => r.numero < round),
    },
  }));
  const baselines = getBaselines(history);
  const estimates = new Map<number, number>();
  history.forEach((p, i) => {
    const played = players[i].stats?.detail?.find(
      (r: any) => r.numero === round,
    );
    const match = matches.find(
      (m) => m.clubdom === p.club || m.clubext === p.club,
    );
    if (!match || !(played?.titulaire || played?.remplacant)) return;
    const baseline = baselines[p.position]!;
    // expected minutes: the player's average in the role they are about to have
    const inRole = p.stats.detail.filter((r: any) =>
      played.titulaire ? r.titulaire : r.remplacant,
    );
    const minutes = inRole.length
      ? inRole.reduce((sum: number, r: any) => sum + (r.minutes ?? 0), 0) /
        inRole.length
      : played.titulaire
      ? baseline.starterMinutes
      : baseline.subMinutes;
    estimates.set(
      p.id,
      estimatePoints({
        pointsPerMinute: getForm(p, baseline).pointsPerMinute,
        teamPoints: getTeamPoints({
          isMatchHome: match.clubdom === p.club,
          result: margins[p.club] ?? 0,
        }),
        minutes,
      }),
    );
  });
  return estimates;
};

// What a captain or supersub choice was worth, with the game's weights
export const getPickPoints = (p: Prediction, role: PickRole): number =>
  role === 'captain'
    ? 2 * p.actual
    : (p.isTeamsheetSub ? 3 : 0.5) * p.actual;

// Compares each method's choice with yours. Captains are chosen among players
// who started, supersubs among those who came off the bench. `squad` limits the
// choice to those ids.
export const comparePicks = ({
  role,
  current,
  blended,
  shirt,
  venue,
  thin,
  all,
  rate,
  yourId,
  squad,
}: {
  role: PickRole;
  current: Prediction[];
  blended: Prediction[];
  shirt: Prediction[];
  venue: Prediction[];
  thin: Prediction[];
  all: Prediction[];
  rate: Map<number, number>;
  yourId?: number;
  squad?: number[];
}): PickResult => {
  const eligible = (p: Prediction) =>
    (role === 'captain' ? p.isTeamsheetStarter : p.isTeamsheetSub) &&
    (!squad || squad.includes(p.id));
  const expected = (p: Prediction) =>
    role === 'captain' ? p.expectedStarterPoints : p.expectedSubPoints;
  const choose = (pool: Prediction[], value: (p: Prediction) => number) => {
    const chosen = pool
      .filter(eligible)
      .sort((a, b) => value(b) - value(a))[0];
    return chosen
      ? { id: chosen.id, points: getPickPoints(chosen, role) }
      : null;
  };
  const yours = current.find((p) => p.id === yourId);

  return {
    current: choose(current, expected),
    blended: choose(blended, expected),
    shirt: choose(shirt, expected),
    venue: choose(venue, expected),
    thin: choose(thin, expected),
    all: choose(all, expected),
    rate: choose(current, (p) => rate.get(p.id) ?? 0),
    you:
      yourId === undefined
        ? null
        : // a pick who did not play scored nothing
          { id: yourId, points: yours ? getPickPoints(yours, role) : 0 },
    best: choose(current, (p) => getPickPoints(p, role)),
  };
};
