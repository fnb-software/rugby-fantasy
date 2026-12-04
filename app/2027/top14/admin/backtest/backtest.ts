import { getRoundPlayerOnlyPoints } from "../../statsUtil";
import { projectPlayer } from "../../team-builder/projectPlayer";

export type Match = {
  clubdom: string;
  clubext: string;
  // numbers once played, empty strings before
  but_dom: string | number;
  but_ext: string | number;
  statut: string;
};

// Club -> predicted (or actual) margin from that club's point of view
export type Margins = Record<string, number>;

export type Prediction = {
  id: number;
  id_club: number;
  id_position: number;
  valeur: number;
  isTeamsheetStarter: boolean;
  isTeamsheetSub: boolean;
  hasTeamsheet: true;
  // appearances before this round
  startCount: number;
  subCount: number;
  expectedStarterPoints: number;
  expectedSubPoints: number;
  // points the game awarded for this round
  actual: number;
};

// Rounds worth testing: someone appeared, and there is at least one round before
export const getTestableRounds = (players: any[]): number[] => {
  const rounds = new Set<number>();
  for (const p of players) {
    for (const r of p.stats?.detail ?? []) {
      if (r.numero > 1 && (r.titulaire || r.remplacant)) rounds.add(r.numero);
    }
  }
  return [...rounds].sort((a, b) => a - b);
};

// null when any fixture of the round has no result yet
export const getActualMargins = (matches: Match[]): Margins | null => {
  const margins: Margins = {};
  for (const m of matches) {
    const margin = parseInt(String(m.but_dom)) - parseInt(String(m.but_ext));
    if (m.statut === "lib_match_a_venir" || Number.isNaN(margin)) return null;
    margins[m.clubdom] = margin;
    margins[m.clubext] = -margin;
  }
  return margins;
};

export type Role = "starter" | "sub";

// Typical individual points, keyed by position and role
export type TypicalScores = Record<string, number>;

const typicalKey = (position: string, role: Role) => `${position}:${role}`;

// Average over every appearance in rounds before `round`
export const getTypicalScores = (
  players: any[],
  round: number,
): TypicalScores => {
  const totals: Record<string, { points: number; count: number }> = {};
  for (const p of players) {
    const getPoints = getRoundPlayerOnlyPoints(p);
    for (const r of p.stats?.detail ?? []) {
      if (r.numero >= round || !(r.titulaire || r.remplacant)) continue;
      const key = typicalKey(p.position, r.titulaire ? "starter" : "sub");
      totals[key] ??= { points: 0, count: 0 };
      totals[key].points += getPoints(r);
      totals[key].count += 1;
    }
  }
  return Object.fromEntries(
    Object.entries(totals).map(([key, t]) => [key, t.points / t.count]),
  );
};

// Counts the typical score as `weight` extra matches, so it dominates with
// little history and fades as appearances add up. A weight of 0 changes nothing.
export const blendAverage = ({
  average,
  count,
  typical,
  weight,
}: {
  average: number;
  count: number;
  typical: number;
  weight: number;
}): number =>
  count + weight
    ? (average * count + typical * weight) / (count + weight)
    : average;

// Predicts every player who appeared in `round` using only earlier rounds.
// Who started and who came off the bench stands in for the teamsheet.
export const predictRound = ({
  players,
  matches,
  round,
  margins,
  blend,
  starterAdjustment,
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  // omit to predict as the team builder does
  // maxCount limits it to players with that many earlier appearances or fewer
  blend?: { typical: TypicalScores; weight: number; maxCount?: number };
  // added to the starter score of players who started, e.g. for their shirt
  starterAdjustment?: (
    player: any,
    minutes: number,
    fixture: { isHome: boolean; margin: number },
  ) => number;
}): Prediction[] =>
  players.flatMap((p) => {
    const played = p.stats?.detail?.find((r: any) => r.numero === round);
    if (!played || !(played.titulaire || played.remplacant)) return [];
    const match = matches.find(
      (m) => m.clubdom === p.club || m.clubext === p.club,
    );
    const actual = parseFloat(played.points);
    if (!match || Number.isNaN(actual)) return [];

    const projection = projectPlayer({
      player: p,
      isMatchHome: match.clubdom === p.club,
      // same default as the team builder for a fixture left empty
      margin: margins[p.club] ?? 0,
      maxRound: round - 1,
    });
    const expected = (role: Role) => {
      const isStarter = role === "starter";
      const average = isStarter
        ? projection.starterPlayerAverage
        : projection.subPlayerAverage;
      const count = isStarter ? projection.startCount : projection.subCount;
      const individual =
        blend && count <= (blend.maxCount ?? Infinity)
          ? blendAverage({
              average,
              count,
              typical: blend.typical[typicalKey(p.position, role)] ?? 0,
              weight: blend.weight,
            })
          : average;
      const team = isStarter
        ? projection.expectedStarterTeamPoints
        : projection.expectedSubTeamPoints;
      return individual + team;
    };
    return [
      {
        id: p.id,
        id_club: p.id_club,
        id_position: p.id_position,
        valeur: p.valeur,
        isTeamsheetStarter: !!played.titulaire,
        isTeamsheetSub: !played.titulaire,
        hasTeamsheet: true as const,
        startCount: projection.startCount,
        subCount: projection.subCount,
        expectedStarterPoints:
          expected("starter") +
          (played.titulaire
            ? starterAdjustment?.(p, projection.starterMinutes, {
                isHome: match.clubdom === p.club,
                margin: margins[p.club] ?? 0,
              }) ?? 0
            : 0),
        expectedSubPoints: expected("sub"),
        actual,
      },
    ];
  });

// Mirrors the chart's "min teamsheets per player", per role
export const applyMinAppearances = (
  predictions: Prediction[],
  min: number,
): Prediction[] =>
  predictions.map((p) => ({
    ...p,
    expectedStarterPoints: p.startCount >= min ? p.expectedStarterPoints : 0,
    expectedSubPoints: p.subCount >= min ? p.expectedSubPoints : 0,
  }));

// Solver input that knows the results, to find the best possible team
export const withHindsight = (predictions: Prediction[]): Prediction[] =>
  predictions.map((p) => ({
    ...p,
    expectedStarterPoints: p.actual,
    expectedSubPoints: p.isTeamsheetSub ? p.actual : 0,
  }));

// Points a solved team really scored, with the weights of fantasy_total.mzn
export const scoreTeam = ({
  teamIds,
  captainId,
  predictions,
}: {
  teamIds: number[];
  captainId: number;
  predictions: Prediction[];
}): number => {
  const byId = new Map(predictions.map((p) => [p.id, p]));
  return teamIds.reduce((total, id, slot) => {
    const player = byId.get(id);
    // fillers and players who did not play score nothing
    if (!player) return total;
    const weight =
      slot === 15
        ? player.isTeamsheetSub
          ? 3
          : 0.5
        : slot > 15
        ? 0.5
        : id === captainId
        ? 2
        : 1;
    return total + weight * player.actual;
  }, 0);
};

// What the player was predicted to score in the role they actually had
const expectedInRole = (p: Prediction) =>
  p.isTeamsheetStarter ? p.expectedStarterPoints : p.expectedSubPoints;

// The highest predictions of one round, which is where a solver shops
export const getTopPredictions = (
  predictions: Prediction[],
  { starters, subs }: { starters: number; subs: number },
): Prediction[] => {
  const top = (isStarter: boolean, count: number) =>
    predictions
      .filter((p) => p.isTeamsheetStarter === isStarter)
      .sort((a, b) => expectedInRole(b) - expectedInRole(a))
      .slice(0, count);
  return [...top(true, starters), ...top(false, subs)];
};

export const APPEARANCE_BUCKETS = ["0", "1", "2", "3+", "All"] as const;

export type ErrorStats = {
  count: number;
  // average points really scored
  actual: number | null;
  // average distance between prediction and result
  meanError: number | null;
  // positive when predictions are too high
  bias: number | null;
};

// Prediction error for the role each player actually had, grouped by how many
// earlier appearances in that role the prediction was built on
export const getPredictionErrors = (
  predictions: Prediction[],
): Record<(typeof APPEARANCE_BUCKETS)[number], ErrorStats> => {
  const diffs = predictions.map((p) => {
    const appearances = p.isTeamsheetStarter ? p.startCount : p.subCount;
    return {
      bucket: appearances >= 3 ? "3+" : String(appearances),
      actual: p.actual,
      diff: expectedInRole(p) - p.actual,
    };
  });
  return Object.fromEntries(
    APPEARANCE_BUCKETS.map((bucket) => {
      const inBucket = diffs.filter(
        (d) => bucket === "All" || d.bucket === bucket,
      );
      const values = inBucket.map((d) => d.diff);
      return [
        bucket,
        {
          count: values.length,
          actual: mean(inBucket.map((d) => d.actual)),
          meanError: mean(values.map(Math.abs)),
          bias: mean(values),
        },
      ];
    }),
  ) as Record<(typeof APPEARANCE_BUCKETS)[number], ErrorStats>;
};

export const mean = (values: number[]): number | null =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
