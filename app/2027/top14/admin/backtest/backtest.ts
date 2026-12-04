import { projectPlayer } from '../../team-builder/projectPlayer';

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
    if (m.statut === 'lib_match_a_venir' || Number.isNaN(margin)) return null;
    margins[m.clubdom] = margin;
    margins[m.clubext] = -margin;
  }
  return margins;
};

// Predicts every player who appeared in `round` using only earlier rounds.
// Who started and who came off the bench stands in for the teamsheet.
export const predictRound = ({
  players,
  matches,
  round,
  margins,
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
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
        expectedStarterPoints: projection.expectedStarterPoints,
        expectedSubPoints: projection.expectedSubPoints,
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

export const APPEARANCE_BUCKETS = ['0', '1', '2', '3+', 'All'] as const;

type ErrorStats = {
  count: number;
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
    const asStarter = p.isTeamsheetStarter;
    const appearances = asStarter ? p.startCount : p.subCount;
    const expected = asStarter
      ? p.expectedStarterPoints
      : p.expectedSubPoints;
    return {
      bucket: appearances >= 3 ? '3+' : String(appearances),
      diff: expected - p.actual,
    };
  });
  return Object.fromEntries(
    APPEARANCE_BUCKETS.map((bucket) => {
      const values = diffs
        .filter((d) => bucket === 'All' || d.bucket === bucket)
        .map((d) => d.diff);
      return [
        bucket,
        {
          count: values.length,
          meanError: mean(values.map(Math.abs)),
          bias: mean(values),
        },
      ];
    }),
  ) as Record<(typeof APPEARANCE_BUCKETS)[number], ErrorStats>;
};

export const mean = (values: number[]): number | null =>
  values.length
    ? values.reduce((sum, v) => sum + v, 0) / values.length
    : null;
