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
import type { Margins, Match, Prediction } from './backtest';

export type PickRole = 'captain' | 'supersub';

export type Pick = { id: number; points: number };

// a supersub this high in the round's actual bench scorers counts as a top 10
export const SUPERSUB_TOP_10 = 10;

export type PickResult = {
  current: Pick | null;
  all: Pick | null;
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

// The pick a method makes from its own scores, limited to `squad` when given
export const getTopPick = (
  predictions: Prediction[],
  role: PickRole,
  squad?: number[],
): Pick | null =>
  chooseBest(
    predictions.filter((p) => isEligible(p, role, squad)),
    (p) => getExpected(p, role),
    role,
  );

// What a captain or supersub choice was worth, with the game's weights
export const getPickPoints = (p: Prediction, role: PickRole): number =>
  role === 'captain'
    ? 2 * p.actual
    : (p.isTeamsheetSub ? 3 : 0.5) * p.actual;

// Where a supersub finished among that round's bench players, by points: 1 is
// the best. Null for someone who was not on the bench.
export const getSupersubRank = (
  predictions: Prediction[],
  id: number,
): { rank: number; of: number } | null => {
  const bench = predictions.filter((p) => p.isTeamsheetSub);
  const player = bench.find((p) => p.id === id);
  if (!player) return null;
  return {
    rank: 1 + bench.filter((p) => p.actual > player.actual).length,
    of: bench.length,
  };
};

export type PickStats = {
  // average real points, with the game's supersub weight already in `pick.points`
  points: number;
  // number finishing in the full bench's actual top 10, ties included
  top10: number;
  // the same rounds as the points average
  rounds: number;
};

// Average a pick's points and top-10 frequency over exactly the rounds where it
// has a pick. A real pick who did not come off the bench has no rank and counts
// as not top 10, without dropping its zero-point round from the average.
export const getPickStats = (
  rounds: { predictions: Prediction[]; pick: Pick | null }[],
): PickStats | null => {
  const measured = rounds.flatMap(({ predictions, pick }) => {
    if (!pick) return [];
    const place = getSupersubRank(predictions, pick.id);
    return [
      {
        points: pick.points,
        top10: place !== null && place.rank <= SUPERSUB_TOP_10,
      },
    ];
  });
  if (!measured.length) return null;
  return {
    points:
      measured.reduce((sum, { points }) => sum + points, 0) / measured.length,
    top10: measured.filter(({ top10 }) => top10).length,
    rounds: measured.length,
  };
};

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
  all,
  yourId,
  squad,
}: {
  role: PickRole;
  current: Prediction[];
  all: Prediction[];
  yourId?: number;
  squad?: number[];
}): PickResult => {
  const eligible = (p: Prediction) => isEligible(p, role, squad);
  const expected = (p: Prediction) => getExpected(p, role);
  const choose = (pool: Prediction[], value: (p: Prediction) => number) =>
    chooseBest(pool.filter(eligible), value, role);
  return {
    current: choose(current, expected),
    all: choose(all, expected),
    you: getChosenPick(current, yourId, role),
    best: choose(current, (p) => getPickPoints(p, role)),
  };
};

// The average lines of a picks table: every round that has all the picks, and
// those from `fromRound` when that leaves some out
export const getAverageLines = <T extends { round: number }>(
  complete: T[],
  fromRound?: number,
): { title: string; over: T[] }[] => {
  const later = complete.filter(({ round }) => round >= (fromRound ?? 0));
  return [
    { title: 'Average', over: complete },
    ...(later.length < complete.length
      ? [{ title: `Average from round ${fromRound}`, over: later }]
      : []),
  ];
};

// --- helpers ---

const isEligible = (p: Prediction, role: PickRole, squad?: number[]) =>
  (role === 'captain' ? p.isTeamsheetStarter : p.isTeamsheetSub) &&
  (!squad || squad.includes(p.id));

const getExpected = (p: Prediction, role: PickRole) =>
  role === 'captain' ? p.expectedStarterPoints : p.expectedSubPoints;

const chooseBest = (
  pool: Prediction[],
  value: (p: Prediction) => number,
  role: PickRole,
): Pick | null => {
  const chosen = [...pool].sort((a, b) => value(b) - value(a))[0];
  return chosen ? { id: chosen.id, points: getPickPoints(chosen, role) } : null;
};

// Players as they stood before the round
const getHistory = (players: any[], round: number): any[] =>
  players.map((p) => ({
    ...p,
    stats: {
      ...p.stats,
      detail: (p.stats?.detail ?? []).filter((r: any) => r.numero < round),
    },
  }));
