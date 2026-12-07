// What the weather and the pitch suggest about a match. In the team builder they
// are hints only; the backtest tries them as adjustments. Evidence in docs/next-steps.md ("Weather", "Type of field").
import type { Pitch } from './pitch';
import type { Weather } from './weather';

// mm over the match, as tested
const WET_RAIN = 0.5;

// Expected points added to each player concerned, as measured on 2025/26 and
// 2026/27 up to round 11. Synthetic is the figure without Montauban.
export const HINT_POINTS = { wet: -1.4, syntheticVisitor: 2.9 };

export type Hint = 'wet' | 'syntheticVisitor';

export const isWet = (weather?: Weather) =>
  !!weather && !weather.indoor && weather.rain >= WET_RAIN;

// The clubs of a round each hint applies to. Weather and pitches are keyed by
// home club.
export const getHintClubs = (
  matches: { clubdom: string; clubext: string }[],
  weather: Record<string, Weather>,
  pitches: Record<string, Pitch>,
): Record<Hint, string[]> => ({
  wet: matches
    .filter((m) => isWet(weather[m.clubdom]))
    .flatMap((m) => [m.clubdom, m.clubext]),
  syntheticVisitor: matches
    .filter((m) => pitches[m.clubdom] === 'synthetic')
    .map((m) => m.clubext),
});

export type MatchHint = { text: string; detail: string };

export const getMatchHints = (
  weather?: Weather,
  pitch?: Pitch,
): MatchHint[] => {
  const hints: MatchHint[] = [];
  if (isWet(weather)) {
    hints.push({
      text: 'Wet: players may score less',
      detail:
        'About 1.4 points a player below prediction, 15 wet matches over two seasons, 12 of them in 2025/26.',
    });
  }
  if (pitch === 'synthetic') {
    hints.push({
      text: 'Synthetic: visitors may score more',
      detail:
        'Visitors beat their prediction by about 4 points over two seasons (3 without Montauban), mostly in 2025/26.',
    });
  }
  return hints;
};
