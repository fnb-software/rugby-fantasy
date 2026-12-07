import { getTeamPoints } from '../../statsUtil';
import {
  estimatePoints,
  getBaselines,
  getForm,
} from '../../team-builder/shortlist';
import {
  getSupersubChecks,
  orderSupersubs,
  type SupersubCheck,
} from '../../team-builder/supersubChecks';
import { getPriceBefore } from '../../team-builder/priceShrink';
import type { Margins, Match, Prediction } from './backtest';

export type PickRole = 'captain' | 'supersub';

export type Pick = { id: number; points: number };

export type PickResult = {
  current: Pick | null;
  shirt: Pick | null;
  venue: Pick | null;
  thin: Pick | null;
  all: Pick | null;
  // bench tries capped as the starters', and the "Builder and price" order
  oneTry: Pick | null;
  builderPrice: Pick | null;
  // supersub only: the first of the shortlist's "checklist" order
  checklist: Pick | null;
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
  const history = getHistory(players, round);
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

// The supersub checklist of every player who came off the bench that round,
// from earlier rounds only. They stand in for the teamsheet benches.
export const getBenchChecks = ({
  players,
  matches,
  round,
  margins,
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
}): Map<number, SupersubCheck[]> => {
  const rates = getRateEstimates({ players, matches, round, margins });
  const history = getHistory(players, round);
  const baselines = getBaselines(history);
  const bench = history.flatMap((p, i) => {
    const played = players[i].stats?.detail?.find(
      (r: any) => r.numero === round,
    );
    const rate = rates.get(p.id);
    return played?.remplacant && !played.titulaire && rate !== undefined
      ? [{ player: p, rate }]
      : [];
  });
  return new Map(
    bench.map(({ player, rate }) => {
      const form = getForm(player, baselines[player.position]!);
      return [
        player.id,
        getSupersubChecks({
          isHome: matches.some((m) => m.clubdom === player.club),
          margin: margins[player.club],
          rateRank: 1 + bench.filter((other) => other.rate > rate).length,
          rateCount: bench.length,
          triesPer80: form.triesPer80,
          minutesPlayed: form.minutes,
          position: player.position,
        }),
      ];
    }),
  );
};

// The checklist's order as bench scores, higher first, so it can be measured
// like the other methods. The numbers are places, not points. Players without
// checks are left out.
export const getChecklistOrder = (
  current: Prediction[],
  checks: Map<number, SupersubCheck[]>,
): Prediction[] => {
  const rows = current.flatMap((prediction) => {
    const playerChecks = prediction.isTeamsheetSub
      ? checks.get(prediction.id)
      : undefined;
    return playerChecks
      ? [
          {
            prediction,
            current: prediction.expectedSubPoints,
            checks: playerChecks,
          },
        ]
      : [];
  });
  const ordered = orderSupersubs(rows, 'checklist', rows.length);
  return ordered.map(({ prediction }, i) => ({
    ...prediction,
    expectedSubPoints: ordered.length - i,
  }));
};

// "Builder and price": bench players ordered by their place on the builder's
// bench score added to their place on price, ties by the score. As with the
// checklist, the numbers are places, not points.
export const getBuilderPriceOrder = ({
  predictions,
  players,
  round,
}: {
  predictions: Prediction[];
  players: any[];
  round: number;
}): Prediction[] => {
  const byId = new Map(players.map((p) => [p.id, p]));
  const bench = predictions
    .filter((p) => p.isTeamsheetSub && byId.has(p.id))
    .map((prediction) => ({
      prediction,
      score: prediction.expectedSubPoints,
      price: getPriceBefore(byId.get(prediction.id), round),
    }));
  const below = (key: 'score' | 'price', value: number) =>
    bench.filter((b) => b[key] < value).length;
  const place = (b: (typeof bench)[number]) =>
    below('score', b.score) + below('price', b.price);
  const ordered = [...bench].sort(
    (a, b) => place(b) - place(a) || b.score - a.score,
  );
  return ordered.map(({ prediction }, i) => ({
    ...prediction,
    expectedSubPoints: ordered.length - i,
  }));
};

// What a captain or supersub choice was worth, with the game's weights
export const getPickPoints = (p: Prediction, role: PickRole): number =>
  role === 'captain'
    ? 2 * p.actual
    : (p.isTeamsheetSub ? 3 : 0.5) * p.actual;

// What a real choice was worth: a pick who did not play scored nothing
export const getChosenPick = (
  predictions: Prediction[],
  id: number | undefined,
  role: PickRole,
): Pick | null => {
  if (id === undefined) return null;
  const player = predictions.find((p) => p.id === id);
  return { id, points: player ? getPickPoints(player, role) : 0 };
};

// The choice that paid most among several real teams' picks for a role
export const getBestChosenPick = (
  predictions: Prediction[],
  ids: number[],
  role: PickRole,
): Pick | null =>
  ids
    .map((id) => getChosenPick(predictions, id, role)!)
    .sort((a, b) => b.points - a.points)[0] ?? null;

// Compares each method's choice with yours. Captains are chosen among players
// who started, supersubs among those who came off the bench. `squad` limits the
// choice to those ids.
export const comparePicks = ({
  role,
  current,
  shirt,
  venue,
  thin,
  all,
  oneTry = [],
  builderPrice = [],
  checks,
  yourId,
  squad,
}: {
  role: PickRole;
  current: Prediction[];
  shirt: Prediction[];
  venue: Prediction[];
  thin: Prediction[];
  all: Prediction[];
  oneTry?: Prediction[];
  builderPrice?: Prediction[];
  checks?: Map<number, SupersubCheck[]>;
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
  const chooseByChecklist = () => {
    if (role !== 'supersub' || !checks) return null;
    const rows = current.filter(eligible).flatMap((prediction) => {
      const playerChecks = checks.get(prediction.id);
      return playerChecks
        ? [
            {
              prediction,
              current: prediction.expectedSubPoints,
              checks: playerChecks,
            },
          ]
        : [];
    });
    const first = orderSupersubs(rows, 'checklist', 1)[0]?.prediction;
    return first
      ? { id: first.id, points: getPickPoints(first, role) }
      : null;
  };

  return {
    current: choose(current, expected),
    shirt: choose(shirt, expected),
    venue: choose(venue, expected),
    thin: choose(thin, expected),
    all: choose(all, expected),
    oneTry: choose(oneTry, expected),
    builderPrice: choose(builderPrice, expected),
    checklist: chooseByChecklist(),
    you: getChosenPick(current, yourId, role),
    best: choose(current, (p) => getPickPoints(p, role)),
  };
};

// --- helpers ---

// Players as they stood before the round
const getHistory = (players: any[], round: number): any[] =>
  players.map((p) => ({
    ...p,
    stats: {
      ...p.stats,
      detail: (p.stats?.detail ?? []).filter((r: any) => r.numero < round),
    },
  }));
