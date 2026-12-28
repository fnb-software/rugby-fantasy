// Last season (2025/26) replayed for the parameter tables, from its own
// snapshot and fixtures only: nothing here may read this season's data. There
// were no bookmaker margins then, so the line-up price margins stand in.
import {
  getTestableRounds,
  type Margins,
  type Match,
  type Prediction,
} from './backtest';
import { getPairs, type Group, type Pair } from './accuracy';
import { getUsualHomeMargin } from './margins';
import { predictVariant, REFERENCE, type Variant } from './experiments';
import { getPlayedBackModel } from './unitStrength';
import type { Lineups } from './shirtNumbers';
import {
  experimentColumn,
  getRoundStatuses,
  RESULTS_VERSION,
  type RoundStatus,
  type SavedResults,
} from './savedResults';
import { toClubMargins } from '../../team-builder/builderPrediction';
import { getPlayedLineupModel } from '../../team-builder/lineupStrength';
import { getPlayedPriceMargins } from '../../team-builder/priceMargin';
import { getVenueModel } from '../../team-builder/venueModifier';

export const LAST_SEASON = '2025/26';
// the year the season ends, as in the blob keys
export const LAST_SEASON_YEAR = 2026;
// the experiments' usual start: the margins need two earlier rounds
export const LAST_SEASON_FROM = 4;

// what of a snapshot the replay reads
export type SeasonPlayer = {
  id: number;
  id_club: number;
  club: string;
  id_position: number;
  position: string;
  // to find the player in the lineups
  nom?: string;
  nomcomplet?: string;
  valeur?: string | number;
  stats?: { detail?: SeasonAppearance[] };
};

type SeasonAppearance = {
  numero: number;
  titulaire?: boolean;
  remplacant?: boolean;
  minutes?: number;
  points?: string | number;
  valeuravant?: string | number;
  valeurapres?: string | number;
  stats?: { libelle: string; total?: number }[];
};

export type SeasonInputs = {
  players: SeasonPlayer[];
  fixtures: Record<number, Match[]>;
  // by club, per round
  clubMargins: Record<string, Margins>;
  // the rounds replayed
  rounds: number[];
  statuses: Record<number, RoundStatus>;
  // with shirt numbers, for the bench tables' ideas that need them
  lineups: Lineups;
};

export type RoundScores = { round: number; scores: Record<string, number> };

// Why the season has nothing to say about a column, else undefined. Such a
// column is not predicted or solved: it would show as an idea with no effect.
export const getUnavailable = ({
  wet,
  referee,
  rest,
  halfToPrice,
}: Pick<Variant, 'wet' | 'referee' | 'rest' | 'halfToPrice'>):
  | string
  | undefined => {
  if (wet) return 'no saved weather';
  if (referee) return 'no saved referees';
  if (rest) return 'no European or international matches';
  if (halfToPrice) return 'its margins are already line-up price';
  return undefined;
};

// Last season's rounds file as this season's code reads fixtures. It gives the
// result of a match in English.
export const toLastSeasonFixtures = (
  rounds: {
    journee: {
      numero: string | number;
      matchs: {
        clubdom: string;
        clubext: string;
        but_dom: string | number;
        but_ext: string | number;
        statut: string;
      }[];
    };
  }[],
): Record<number, Match[]> => {
  const statuses: Record<string, string> = {
    Win: 'lib_match_gagnant',
    Draw: 'lib_match_nul',
  };
  return Object.fromEntries(
    rounds.map(({ journee }) => [
      Number(journee.numero),
      journee.matchs.map(({ clubdom, clubext, but_dom, but_ext, statut }) => ({
        clubdom,
        clubext,
        but_dom,
        but_ext,
        statut: statuses[statut] ?? 'lib_match_a_venir',
      })),
    ]),
  );
};

// False for a snapshot kept as the game gave it last season, with English stat
// names: every individual score would come out as 0
export const hasTranslatedStats = (players: SeasonPlayer[]): boolean => {
  const labels = new Set(
    players.flatMap((p) =>
      (p.stats?.detail ?? []).flatMap((r) =>
        (r.stats ?? []).map((s) => s.libelle),
      ),
    ),
  );
  return labels.has('lib_essai') && labels.has('lib_placages');
};

// Only what the replay reads: the whole snapshot is too big to send to the page
export const trimSnapshot = (players: SeasonPlayer[]): SeasonPlayer[] =>
  players.map(({ nom = '', nomcomplet = '', ...player }) => ({
    nom,
    nomcomplet,
    ...trimPlayer(player),
  }));

const trimPlayer = ({
  id,
  id_club,
  club,
  id_position,
  position,
  valeur,
  stats,
}: SeasonPlayer): SeasonPlayer => ({
  id,
  id_club,
  club,
  id_position,
  position,
  valeur,
  stats: {
    detail: (stats?.detail ?? []).map((r) => ({
      numero: r.numero,
      titulaire: r.titulaire,
      remplacant: r.remplacant,
      minutes: r.minutes,
      points: r.points,
      valeuravant: r.valeuravant,
      valeurapres: r.valeurapres,
      stats: (r.stats ?? []).flatMap(({ libelle, total }) =>
        total ? [{ libelle, total }] : [],
      ),
    })),
  },
});

export const getSeasonInputs = (
  players: SeasonPlayer[],
  fixtures: Record<number, Match[]>,
  lineups: Lineups = {},
): SeasonInputs => {
  const priceMargins = getPlayedPriceMargins(players, fixtures);
  const clubMargins: Record<string, Margins> = {};
  for (const round of getTestableRounds(players)) {
    const margins = toClubMargins(
      fixtures[round] ?? [],
      priceMargins[String(round)],
      getUsualHomeMargin(fixtures, round) ?? 0,
    );
    if (margins) clubMargins[String(round)] = margins;
  }
  return {
    players,
    fixtures,
    lineups,
    clubMargins,
    rounds: getTestableRounds(players).filter(
      (round) => round >= LAST_SEASON_FROM && clubMargins[String(round)],
    ),
    statuses: getRoundStatuses({
      players,
      fixtures,
      past: true,
      teamsheets: {},
      bookMargins: {},
      weather: {},
      referees: {},
    }),
  };
};

// The round's models, worked out once, then any column's predictions
export const makeRoundPredictor = (
  { players, fixtures, clubMargins }: SeasonInputs,
  round: number,
) => {
  const venueModel = getVenueModel(players, fixtures, round);
  const lineupModel = getPlayedLineupModel(players, fixtures, round);
  const backModel = getPlayedBackModel(players, fixtures, round);
  return (variant: Variant): Prediction[] =>
    predictVariant({
      players,
      matches: fixtures[round] ?? [],
      round,
      margins: clubMargins[String(round)]!,
      venueModel,
      lineupModel,
      backModel,
      variant,
    });
};

// A round's predicted and real points, keyed `group:column` as this season's
export const getRoundPairs = (
  inputs: SeasonInputs,
  round: number,
  variants: Variant[],
  groups: Group[],
): Record<string, Pair[]> => {
  const predict = makeRoundPredictor(inputs, round);
  const reference = predict(REFERENCE);
  return Object.fromEntries(
    variants
      .filter((variant) => !getUnavailable(variant))
      .flatMap((variant) => {
        const predictions =
          variant.key === REFERENCE.key ? reference : predict(variant);
        return groups.map((group) => [
          `${group.key}:${variant.key}`,
          getPairs({ reference, variant: predictions, group }),
        ]);
      }),
  );
};

// The saved scores that still count, a row per replayed round
export const getSavedScores = (
  saved: SavedResults | null,
  rounds: number[],
  variants: Variant[],
): RoundScores[] =>
  rounds.map((round) => {
    const columns =
      saved?.version === RESULTS_VERSION ? saved.rounds[round] : undefined;
    return {
      round,
      scores: Object.fromEntries(
        variants.flatMap((variant) => {
          const { id, version } = experimentColumn(variant);
          const entry = columns?.[id];
          return entry?.[0] === version && !getUnavailable(variant)
            ? [[variant.key, entry[1]]]
            : [];
        }),
      ),
    };
  });
