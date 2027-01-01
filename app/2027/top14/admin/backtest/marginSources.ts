// The margin sources the backtest replays this season with, ticked on the page.
// Each is a margin by club per round, with saved scores of its own, so that a
// parameter is compared with the team builder on the same margins.
import { mean, type Margins, type Match } from './backtest';
import { getAccuracy, type Pair } from './accuracy';
import { getHalfWayMargins, REFERENCE } from './experiments';
import { getUsualHomeMargin } from './margins';
import type { Column } from './savedResults';
import { toClubMargins } from '../../team-builder/builderPrediction';
import {
  getPlayedClubMargins,
  getPlayedPriceMargins,
} from '../../team-builder/priceMargin';

export type SourceKey = 'book' | 'price' | 'halfWay';

export const MARGIN_SOURCES: {
  key: SourceKey;
  label: string;
  // how the explanations and the what-if's gap row name its margins
  margins: string;
  gapTo: string;
  // said when no round has it
  none: string;
}[] = [
  {
    key: 'book',
    label: 'Bookmakers',
    margins: "the bookmakers' margins",
    gapTo: 'bookmakers',
    none: 'No round with bookmaker odds.',
  },
  {
    key: 'price',
    label: 'Line-up prices',
    margins: 'the margins the line-up prices imply',
    gapTo: 'line-up prices',
    none: 'No round with line-up price margins.',
  },
  {
    key: 'halfWay',
    label: 'Half way',
    margins:
      "margins half way between the bookmakers' and the line-up prices'",
    gapTo: 'the "Half way" source\'s margins',
    none: 'No round with bookmaker odds.',
  },
];

export type Source = (typeof MARGIN_SOURCES)[number] & {
  // added to the title of each of its tables; empty with only Bookmakers ticked
  suffix: string;
  // by club, per round; a round the source does not have is missing
  clubMargins: Record<string, Margins>;
};

type SeasonData = {
  players: Parameters<typeof getPlayedPriceMargins>[0];
  fixtures: Record<number, Match[]>;
  // the odds, by round then home club
  bookMargins: Record<string, Margins>;
  rounds: number[];
};

// The ticked sources, in the order of MARGIN_SOURCES
export const getSources = (ticked: SourceKey[], data: SeasonData): Source[] => {
  const alone = ticked.length === 1 && ticked[0] === 'book';
  return MARGIN_SOURCES.filter(({ key }) => ticked.includes(key)).map(
    (source) => ({
      ...source,
      suffix: alone ? '' : ` (${source.label})`,
      clubMargins: getSourceMargins(source.key, data),
    }),
  );
};

export const getSourceMargins = (
  source: SourceKey,
  { players, fixtures, bookMargins, rounds }: SeasonData,
): Record<string, Margins> => {
  const byHomeClub =
    source === 'price'
      ? getPlayedPriceMargins(players, fixtures)
      : bookMargins;
  return Object.fromEntries(
    rounds.flatMap((round) => {
      const margins = toClubMargins(
        fixtures[round] ?? [],
        byHomeClub[String(round)],
        getUsualHomeMargin(fixtures, round) ?? 0,
      );
      if (!margins) return [];
      return [
        [
          String(round),
          source === 'halfWay'
            ? getHalfWayMargins(
                margins,
                getPlayedClubMargins(players, fixtures, round),
              )
            : margins,
        ],
      ];
    }),
  );
};

// A column's saved scores on a source. Bookmakers keeps the column as it always
// was; no column id holds an "@".
export const onSource = (column: Column, source: SourceKey): Column =>
  source === 'book'
    ? column
    : {
        ...column,
        id: `${column.id}@${source}`,
        usesOdds: source === 'halfWay',
      };

// Last season has line-up price margins only, and is shown once: beside that
// source's tables when ticked, else beside the first ones
export const getPastHost = (sources: Source[]): SourceKey | undefined =>
  (sources.find(({ key }) => key === 'price') ?? sources[0])?.key;

// The team builder under each source: the points of its solved teams and the
// accuracy of its predictions, each over the rounds all the sources have
export const compareSources = ({
  keys,
  solved,
  measured,
  group,
}: {
  keys: SourceKey[];
  solved: {
    round: number;
    scores: Partial<Record<SourceKey, Record<string, number>>>;
  }[];
  measured: Partial<
    Record<
      SourceKey,
      { rounds: number[]; pairs: Record<number, Record<string, Pair[]>> }
    >
  >;
  // the players whose accuracy is compared
  group: string;
}) => {
  const scored = solved.filter(({ scores }) =>
    keys.every((key) => scores[key]?.[REFERENCE.key] !== undefined),
  );
  const measuredRounds = (measured[keys[0]!]?.rounds ?? []).filter((round) =>
    keys.every((key) => measured[key]?.rounds.includes(round)),
  );
  return {
    solvedRounds: scored.map(({ round }) => round),
    measuredRounds,
    figures: keys.map((key) => ({
      key,
      points: mean(scored.map(({ scores }) => scores[key]![REFERENCE.key]!)),
      accuracy: getAccuracy(
        measuredRounds.flatMap(
          (round) =>
            measured[key]!.pairs[round]?.[`${group}:${REFERENCE.key}`] ?? [],
        ),
      ),
    })),
  };
};
