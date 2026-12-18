// What the weather suggests about a match. A hint on the fixture cards; the
// team builder's "Rain" checkbox (off by default) and the backtest apply it as
// an adjustment. Evidence in docs/next-steps.md
// ("Weather").
import type { Weather } from './weather';

// mm over the match, as tested
const WET_RAIN = 0.5;

// Expected points added to each player of a wet match, as measured on 2025/26
// and 2026/27 up to round 11
export const WET_POINTS = -1.4;

export const isWet = (weather?: Weather) =>
  !!weather && !weather.indoor && weather.rain >= WET_RAIN;

// The clubs playing a wet match. Weather is keyed by home club.
export const getWetClubs = (
  matches: { clubdom: string; clubext: string }[],
  weather: Record<string, Weather>,
): string[] =>
  matches
    .filter((m) => isWet(weather[m.clubdom]))
    .flatMap((m) => [m.clubdom, m.clubext]);

export type MatchHint = { text: string; detail: string };

export const getMatchHints = (weather?: Weather): MatchHint[] =>
  isWet(weather)
    ? [
        {
          text: 'Wet: players may score less',
          detail:
            'About 1.4 points a player below prediction, 15 wet matches over two seasons, 12 of them in 2025/26.',
        },
      ]
    : [];
