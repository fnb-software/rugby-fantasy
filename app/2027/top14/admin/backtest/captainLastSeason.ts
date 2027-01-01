// The captain picks on last season, from what lastSeason.ts reads: its own
// snapshot, fixtures and line-up price margins. Nothing here may read this
// season's data. No real picks of then are saved, so every starter is eligible.
import { CAPPED, type CapRound } from './captainCap';
import { CAPTAIN_VARIANTS, predictPlain, REFERENCE } from './experiments';
import {
  getColumnUnavailable,
  makeRoundPredictor,
  type SeasonInputs,
} from './lastSeason';
import { comparePicks, getTopPick, type Pick } from './picks';

// the columns the season has nothing to measure with
export const CAPTAIN_PAST_UNAVAILABLE = CAPTAIN_VARIANTS.flatMap((variant) => {
  const reason = getColumnUnavailable(variant);
  return reason ? [{ key: variant.key, label: variant.label, reason }] : [];
});

// A replayed round's picks, keyed as this season's captain tables, and the
// predictions the cap's comparison reads
export const predictCaptainPastRound = (
  inputs: SeasonInputs,
  round: number,
) => {
  const predict = makeRoundPredictor(inputs, round);
  const ways: CapRound = {
    round,
    plain: predictPlain({
      players: inputs.players,
      matches: inputs.fixtures[round] ?? [],
      round,
      margins: inputs.clubMargins[String(round)]!,
    }),
    builder: predict(REFERENCE),
    capped: predict(CAPPED),
  };
  const { current, all, best } = comparePicks({
    role: 'captain',
    current: ways.plain,
    all: ways.builder,
  });
  const result: Record<string, Pick | null> = { current, all, best };
  for (const variant of CAPTAIN_VARIANTS) {
    if (getColumnUnavailable(variant)) continue;
    result[`exp:${variant.key}`] = getTopPick(
      variant === CAPPED ? ways.capped : predict(variant),
      'captain',
    );
  }
  return { round, result, ways };
};
