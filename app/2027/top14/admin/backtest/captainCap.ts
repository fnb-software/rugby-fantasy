// Three ways to choose a captain from every starter, compared: "Plain", "Team
// builder" and "Team builder" with the margins capped (the captain tables'
// column of that name). Shown only: nothing picks with the cap.
import { mean, type Prediction } from './backtest';
import { getAccuracy, getMeanGap, getPairs, getTopActual } from './accuracy';
import { CAPTAIN_VARIANTS } from './experiments';
import { getTopPick } from './picks';

export const CAPPED = CAPTAIN_VARIANTS.find(({ key }) => key === 'marginCap5')!;

// this season's first round compared, and the first that did not help choose
// the idea
export const CAP_STARTS = [4, 14];

export const CAP_WAYS = [
  { key: 'plain', label: 'Plain' },
  { key: 'builder', label: 'Team builder' },
  { key: 'capped', label: 'Team builder + margins capped at ±5' },
] as const;

export type CapWay = (typeof CAP_WAYS)[number]['key'];

// a round's predictions by way
export type CapRound = { round: number } & Record<CapWay, Prediction[]>;

// how many of each round's players the correlation is measured on, as "Plain"
// rates them
const SHARED = 30;

// Null without a round. A round whose starters have no points yet is left out.
export const compareCaptains = (all: CapRound[]) => {
  const rounds = all.filter(({ plain }) => getTopPick(plain, 'captain'));
  if (!rounds.length) return null;
  const picks = rounds.map((round) => pickCaptains(round));
  const shared = rounds.map(({ plain }) => getShared(plain));
  const ways = CAP_WAYS.map(({ key, label }) => {
    const points = picks.map((p) => p[key].points);
    // null for the way the others are set against
    const against =
      key === 'builder'
        ? null
        : picks.map((p) => p[key].points - p.builder.points);
    return {
      key,
      label,
      // the way's own average and its range
      points: getMeanGap(points)!,
      withoutBest: getMeanWithoutBest(points),
      against: against && getMeanGap(against),
      againstWithoutBest: against && getMeanWithoutBest(against),
      topTen: picks.filter((p) => p[key].rank <= 10).length,
      firstFive: mean(
        rounds.map(
          (round) =>
            getTopActual(
              getPairs({
                reference: round.plain,
                variant: round[key],
                group: STARTERS,
              }),
              5,
            )!,
        ),
      ),
      correlation:
        getAccuracy(
          rounds.flatMap((round, i) =>
            getPairs({
              reference: shared[i]!,
              variant: round[key],
              group: STARTERS,
            }),
          ),
        )?.correlation ?? null,
    };
  });
  // the rounds where the cap changes the captain, and who did better in them
  const gaps = picks
    .filter((p) => p.capped.id !== p.builder.id)
    .map((p) => p.capped.points - p.builder.points);
  return {
    rounds: rounds.length,
    ways,
    differing: {
      rounds: gaps.length,
      better: gaps.filter((gap) => gap > 0).length,
      worse: gaps.filter((gap) => gap < 0).length,
      same: gaps.filter((gap) => gap === 0).length,
    },
  };
};

export type CaptainComparison = NonNullable<ReturnType<typeof compareCaptains>>;

// This season compared from each of `CAP_STARTS`
export const compareCaptainPeriods = (rounds: CapRound[]) =>
  CAP_STARTS.map((from) => ({
    from,
    comparison: compareCaptains(rounds.filter(({ round }) => round >= from)),
  }));

// --- helpers ---

const STARTERS = { key: 'starters', label: 'Starters', role: 'starter' } as const;

// Each way's captain, as the captain tables choose it, and his place among the
// round's starters by actual score (1 is the best)
const pickCaptains = (round: CapRound) =>
  Object.fromEntries(
    CAP_WAYS.map(({ key }) => {
      const predictions = round[key];
      const pick = getTopPick(predictions, 'captain')!;
      const { actual } = predictions.find((p) => p.id === pick.id)!;
      const rank =
        1 +
        predictions.filter((p) => p.isTeamsheetStarter && p.actual > actual)
          .length;
      return [key, { ...pick, rank }];
    }),
  ) as Record<CapWay, { id: number; points: number; rank: number }>;

const getShared = (plain: Prediction[]) =>
  plain
    .filter((p) => p.isTeamsheetStarter)
    .sort((a, b) => b.expectedStarterPoints - a.expectedStarterPoints)
    .slice(0, SHARED);

// the average once the highest value is left out; null with nothing left
const getMeanWithoutBest = (values: number[]) =>
  mean([...values].sort((a, b) => b - a).slice(1));
