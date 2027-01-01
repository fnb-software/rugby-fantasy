import { getRoundPlayerOnlyPoints } from "../../statsUtil";
import { projectPlayer, type Fade, type Form } from "../../team-builder/projectPlayer";
import { getPricePrior, type PriceModels } from "../../team-builder/priceShrink";
import { getThinRecordMinutes } from "../../team-builder/thinRecord";
import { mixAverage } from "../../team-builder/starterScore";
import {
  getBenchWithStarts,
  getStartsWithBench,
  type StartsScale,
} from "../../team-builder/benchStarts";
import { relieveFirstCard } from "../../team-builder/cardRelief";
import {
  getLineupAdjustment,
  type LineupModel,
} from "../../team-builder/lineupStrength";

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

export type Role = "starter" | "sub";

// Typical individual points, keyed by position and role
export type TypicalScores = Record<string, number>;

const typicalKey = (position: string, role: Role) => `${position}:${role}`;

// Average over every appearance in rounds before `round`
export const getTypicalScores = (
  players: any[],
  round: number,
  options: { maxTries?: number } = {},
): TypicalScores => {
  const totals: Record<string, { points: number; count: number }> = {};
  for (const p of players) {
    const getPoints = getRoundPlayerOnlyPoints(p, options);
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

// Typical scores when the bench has its own cap on tries. `thin` is for the
// thin-record mix: each role under its own cap. `bench` is all under the bench's,
// to bring starts down to bench level.
export const getRoleTypicalScores = (
  players: any[],
  round: number,
  {
    maxTries,
    benchMaxTries,
  }: { maxTries?: number; benchMaxTries?: number },
): { thin: TypicalScores; bench: TypicalScores } => {
  const starter = getTypicalScores(players, round, { maxTries });
  const bench = getTypicalScores(players, round, { maxTries: benchMaxTries });
  const thin = Object.fromEntries(
    Object.keys(starter).map((key) => [
      key,
      key.endsWith(':sub') ? bench[key] : starter[key],
    ]),
  );
  return { thin, bench };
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

// what a bench score may be worked out with that a starter's is not, and the
// other way round
export type BenchOnly = {
  // the starters' margins unless given
  margins?: Margins;
  fade?: Fade;
  form?: Form;
  marginSd?: number;
  cardRelief?: boolean;
};

// Predicts every player who appeared in `round` using only earlier rounds.
// Who started and who came off the bench stands in for the teamsheet.
export const predictRound = ({
  players,
  matches,
  round,
  margins,
  blend,
  starterAdjustment,
  maxTries,
  benchMaxTries = maxTries,
  fade,
  form,
  price,
  subPrice,
  benchStarts,
  cardRelief,
  startsWithBench,
  lineup,
  marginSd,
  slump,
  bench = {},
}: {
  players: any[];
  matches: Match[];
  round: number;
  margins: Margins;
  // omit to predict as the team builder does
  // maxCount limits it to players with that many earlier appearances or fewer
  // `minutes`: typical ones by position, to mix those of a thin record too, as
  // the team builder does (it needs maxCount)
  blend?: {
    typical: TypicalScores;
    weight: number;
    // false mixes the bench only, starters' records left as they are
    starters?: boolean;
    // false mixes starters only
    bench?: boolean;
    maxCount?: number;
    minutes?: Record<string, { starterMinutes: number; subMinutes: number }>;
  };
  // added to the starter score of players who started, e.g. for their shirt
  starterAdjustment?: (
    player: any,
    minutes: number,
    fixture: { isHome: boolean; margin: number },
  ) => number;
  // experiments, see projectPlayer: `fade`, `form`, `marginSd` and
  // `cardRelief` here change starter scores only, those of `bench` bench ones
  maxTries?: number;
  // the cap for bench scores, the same as the starters' unless given
  benchMaxTries?: number;
  fade?: Fade;
  form?: Form;
  // experiment: a starter's average is pulled toward what his price implies for
  // his position, counted as `weight` matches. It replaces the thin-record blend
  // for starters; a player without a price line keeps that blend.
  price?: { models: PriceModels; weight: number };
  // experiment: the same for the bench score, with lines fitted on bench games
  subPrice?: { models: PriceModels; weight: number };
  // a bench player's average counts their starts too, brought down to bench
  // level (see benchStarts.ts)
  benchStarts?: {
    scale: StartsScale;
    typical: TypicalScores;
    minutes: Record<string, { subMinutes: number }>;
  };
  // forgive the first card of the season in the player's own average (see
  // cardRelief.ts); price lines and typical scores are as without it
  cardRelief?: boolean;
  // experiment: a starter's average counts their bench games too (see
  // getStartsWithBench); `typical` under the starters' try cap
  startsWithBench?: { weight: number; typical: TypicalScores };
  // unit strength for those who started (unitStrength.ts). It replaces
  // `starterAdjustment`, which stays for those the model does not cover.
  lineup?: LineupModel;
  // see projectPlayer
  marginSd?: number;
  // experiment: added to the starter average of the players listed, before the
  // price pull (slump.ts)
  slump?: Map<number, number>;
  bench?: BenchOnly;
}): Prediction[] =>
  players.flatMap((p) => {
    const played = p.stats?.detail?.find((r: any) => r.numero === round);
    if (!played || !(played.titulaire || played.remplacant)) return [];
    const match = matches.find(
      (m) => m.clubdom === p.club || m.clubext === p.club,
    );
    const actual = parseFloat(played.points);
    if (!match || Number.isNaN(actual)) return [];

    const isMatchHome = match.clubdom === p.club;
    // each role's own projection: the bench has its own cap on tries, and an
    // idea tried on one role leaves the other as it is
    const project = (role: BenchOnly, roleMaxTries: number | undefined) =>
      projectPlayer({
        player: role.cardRelief ? relieveFirstCard(p, round) : p,
        isMatchHome,
        // same default as the team builder for a fixture left empty
        margin: (role.margins ?? margins)[p.club] ?? 0,
        maxRound: round - 1,
        maxTries: roleMaxTries,
        fade: role.fade,
        form: role.form,
        marginSd: role.marginSd,
      });
    const projection = project({ fade, form, marginSd, cardRelief }, maxTries);
    const benchProjection = project(bench, benchMaxTries);
    const strength =
      lineup && played.titulaire ? getLineupAdjustment(lineup, p) : null;
    const expected = (role: Role) => {
      const isStarter = role === "starter";
      const mixes = isStarter ? blend?.starters : blend?.bench;
      const thin = mixes === false ? undefined : blend;
      const roleProjection = isStarter ? projection : benchProjection;
      const roleCount = isStarter
        ? roleProjection.startCount
        : roleProjection.subCount;
      // only for those on the bench, as the team builder does
      const withStarts =
        benchStarts && !isStarter && !played.titulaire
          ? getBenchWithStarts({
              projection: benchProjection,
              scale: benchStarts.scale,
              typicalSub: benchStarts.typical[typicalKey(p.position, "sub")] ?? 0,
              typicalStarter:
                benchStarts.typical[typicalKey(p.position, "starter")] ?? 0,
              typicalSubMinutes: benchStarts.minutes[p.position]?.subMinutes ?? 0,
            })
          : undefined;
      // only for those who started
      const withBench =
        startsWithBench && isStarter && played.titulaire
          ? getStartsWithBench({
              projection,
              weight: startsWithBench.weight,
              typicalSub:
                startsWithBench.typical[typicalKey(p.position, "sub")] ?? 0,
              typicalStarter:
                startsWithBench.typical[typicalKey(p.position, "starter")] ?? 0,
            })
          : undefined;
      const own =
        withStarts?.average ??
        withBench?.average ??
        (isStarter
          ? projection.starterPlayerAverage
          : benchProjection.subPlayerAverage);
      const roleStrength = isStarter ? strength : null;
      // earlier starts corrected for their matches, before any mixing
      const average =
        own -
        (roleStrength?.past ?? 0) +
        (isStarter ? slump?.get(p.id) ?? 0 : 0);
      const count = withStarts?.count ?? withBench?.count ?? roleCount;
      const pull = isStarter ? price : subPrice;
      const prior = pull ? getPricePrior(pull.models, p, round) : undefined;
      const mixed = mixAverage({
        average,
        count,
        price: pull ? { prior, weight: pull.weight } : undefined,
        thin: thin && {
          typical: thin.typical[typicalKey(p.position, role)] ?? 0,
          weight: thin.weight,
          maxCount: thin.maxCount,
        },
      });
      const individual = mixed + (roleStrength?.coming ?? 0);
      const team = isStarter
        ? roleProjection.expectedStarterTeamPoints
        : roleProjection.expectedSubTeamPoints;
      const typical = thin?.minutes?.[p.position];
      if (!typical) return individual + team;
      const minutes = getThinRecordMinutes({
        minutes: isStarter
          ? roleProjection.starterMinutes
          : roleProjection.subMinutes,
        count: roleCount,
        typical: isStarter ? typical.starterMinutes : typical.subMinutes,
      });
      return individual + (roleProjection.expectedTeamPoints * minutes) / 80;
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
        subCount: benchProjection.subCount,
        expectedStarterPoints:
          expected("starter") +
          (played.titulaire && !strength
            ? starterAdjustment?.(p, projection.starterMinutes, {
                isHome: isMatchHome,
                margin: margins[p.club] ?? 0,
              }) ?? 0
            : 0),
        expectedSubPoints: expected("sub"),
        actual,
      },
    ];
  });

// One role's score moved for everyone at the clubs listed
export const addClubPoints = ({
  predictions,
  players,
  clubs,
  points,
  role,
}: {
  predictions: Prediction[];
  players: Parameters<typeof predictRound>[0]['players'];
  clubs: string[];
  points: number;
  role: 'expectedStarterPoints' | 'expectedSubPoints';
}): Prediction[] => {
  if (!clubs.length) return predictions;
  const ids = new Set(
    players.filter((p) => clubs.includes(p.club)).map((p) => p.id),
  );
  return predictions.map((p) =>
    ids.has(p.id) ? { ...p, [role]: p[role] + points } : p,
  );
};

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
  withoutSupersub = false,
  withoutCaptainBonus = false,
}: {
  teamIds: number[];
  captainId: number;
  predictions: Pick<Prediction, 'id' | 'actual' | 'isTeamsheetSub'>[];
  // leaves the supersub slot out: it is judged on its own, and its luck hides
  // the rest of the team
  withoutSupersub?: boolean;
  // counts the captain once: captain picks are judged on their own too
  withoutCaptainBonus?: boolean;
}): number => {
  const byId = new Map(predictions.map((p) => [p.id, p]));
  return teamIds.reduce((total, id, slot) => {
    const player = byId.get(id);
    // fillers and players who did not play score nothing
    if (!player || (withoutSupersub && slot === 15)) return total;
    const weight =
      slot === 15
        ? player.isTeamsheetSub
          ? 3
          : 0.5
        : slot > 15
        ? 0.5
        : id === captainId && !withoutCaptainBonus
        ? 2
        : 1;
    return total + weight * player.actual;
  }, 0);
};

export const mean = (values: number[]): number | null =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
