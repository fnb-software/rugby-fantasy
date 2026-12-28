// The captain picks on last season, from what lastSeason.ts reads: its own
// snapshot, fixtures and line-up price margins. Nothing here may read this
// season's data. No real picks of then are saved, so every starter is eligible.
import { predictRound } from './backtest';
import { CAPTAIN_VARIANTS, REFERENCE } from './experiments';
import {
  getUnavailable,
  makeRoundPredictor,
  type SeasonInputs,
} from './lastSeason';
import { comparePicks, getTopPick, type Pick } from './picks';

// the columns the season has nothing to measure with
export const CAPTAIN_PAST_UNAVAILABLE = CAPTAIN_VARIANTS.flatMap((variant) => {
  const reason = getUnavailable(variant);
  return reason ? [{ key: variant.key, label: variant.label, reason }] : [];
});

// A replayed round's picks, keyed as this season's captain tables
export const predictCaptainPastRound = (
  inputs: SeasonInputs,
  round: number,
) => {
  const predict = makeRoundPredictor(inputs, round);
  const { current, all, best } = comparePicks({
    role: 'captain',
    current: predictRound({
      players: inputs.players,
      matches: inputs.fixtures[round] ?? [],
      round,
      margins: inputs.clubMargins[String(round)]!,
    }),
    all: predict(REFERENCE),
  });
  const result: Record<string, Pick | null> = { current, all, best };
  for (const variant of CAPTAIN_VARIANTS) {
    if (getUnavailable(variant)) continue;
    result[`exp:${variant.key}`] = getTopPick(predict(variant), 'captain');
  }
  return { round, result };
};
