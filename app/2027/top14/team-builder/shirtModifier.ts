// How much a player's shirt number for this match should move their expected
// starter score, compared with the numbers they usually wear. A flat bonus per
// shirt would count it twice: their average already includes their own shirts.
import type { ShirtStart } from '../admin/backtest/shirtNumbers';

// Damps small samples: an effect is mixed with this many minutes of "no effect"
export const SHIRT_PRIOR_MINUTES = 800;
const FIT_ITERATIONS = 50;
const LAST_STARTER_NUMBER = 15;

// plain objects, so a server page can pass it to a client component
export type ShirtModel = {
  // "position:number" -> individual points per 80 minutes
  effects: Record<string, number>;
  // player id -> minutes started under each number
  history: Record<string, Record<number, number>>;
};

// Fits each shirt's effect with every player's own level taken out, so that
// good players wearing a number don't count as the number being good.
export const getShirtModel = (
  starts: ShirtStart[],
  priorMinutes = SHIRT_PRIOR_MINUTES,
): ShirtModel => {
  const per80 = (s: ShirtStart) => (s.points / s.minutes) * 80;
  const shirtKey = (s: ShirtStart) => `${s.position}:${s.number}`;
  let effects: Record<string, number> = {};
  for (let i = 0; i < FIT_ITERATIONS; i++) {
    const levels = weightedMeans(
      starts,
      (s) => String(s.playerId),
      (s) => per80(s) - (effects[shirtKey(s)] ?? 0),
      0,
    );
    effects = weightedMeans(
      starts,
      shirtKey,
      (s) => per80(s) - levels[String(s.playerId)]!,
      priorMinutes,
    );
  }

  const history: ShirtModel['history'] = {};
  for (const s of starts) {
    const minutes = (history[s.playerId] ??= {});
    minutes[s.number] = (minutes[s.number] ?? 0) + s.minutes;
  }
  return { effects, history };
};

// null when there is nothing to say: no shirt number, a bench number, no
// earlier start, or a shirt nobody of this position has started in
export const getShirtModifier = ({
  model,
  playerId,
  position,
  number,
  minutes,
}: {
  model: ShirtModel;
  playerId: number;
  position: string;
  number: number | undefined;
  // expected minutes on the pitch
  minutes: number;
}): { delta: number; usualNumber: number; otherNumbers: number[] } | null => {
  const worn = Object.entries(model.history[playerId] ?? {});
  if (!number || number > LAST_STARTER_NUMBER || !worn.length) return null;
  const effect = model.effects[`${position}:${number}`];
  if (effect === undefined) return null;

  const total = worn.reduce((sum, [, m]) => sum + m, 0);
  const usualEffect = worn.reduce(
    (sum, [n, m]) => sum + ((model.effects[`${position}:${n}`] ?? 0) * m) / total,
    0,
  );
  // on a tie, today's number is the usual one
  const [first] = worn.sort(
    (a, b) =>
      b[1] - a[1] || Number(Number(b[0]) === number) - Number(Number(a[0]) === number),
  );
  return {
    delta: ((effect - usualEffect) * minutes) / 80,
    usualNumber: Number(first![0]),
    otherNumbers: worn.map(([n]) => Number(n)).filter((n) => n !== number),
  };
};

// Why there is a figure at all: a player wearing their usual number still gets
// one when part of their record was made under other numbers
export const describeShirtHistory = (
  number: number | undefined,
  usualNumber: number | undefined,
  otherNumbers: number[] = [],
): string =>
  number === usualNumber
    ? `also started at ${otherNumbers.map((n) => `#${n}`).join(', ')}`
    : `usually #${usualNumber}`;

// --- helpers ---

const weightedMeans = (
  starts: ShirtStart[],
  key: (s: ShirtStart) => string,
  value: (s: ShirtStart) => number,
  priorMinutes: number,
): Record<string, number> => {
  const sums: Record<string, { total: number; minutes: number }> = {};
  for (const s of starts) {
    const sum = (sums[key(s)] ??= { total: 0, minutes: 0 });
    sum.total += value(s) * s.minutes;
    sum.minutes += s.minutes;
  }
  return Object.fromEntries(
    Object.entries(sums).map(([k, s]) => [
      k,
      s.total / (s.minutes + priorMinutes),
    ]),
  );
};
