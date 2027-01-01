import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getStarterScore, mixAverage } from './starterScore.js';
import {
  DEFAULT_OPTIONS,
  getBuilderPrediction,
  type BuilderOptions,
} from './builderPrediction.js';
import { STARTER_FORMULA } from './builderSettings.js';
import { predictVariant, REFERENCE } from '../admin/backtest/experiments.js';
import { getRoleTypicalScores } from '../admin/backtest/backtest.js';
import { projectPlayer } from './projectPlayer.js';
import { getPriceModels, getPricePrior } from './priceShrink.js';
import { getSlumpModifiers } from './slump.js';
import { getVenueModel, getVenueModifier } from './venueModifier.js';
import { getBaselines } from './shortlist.js';
import { getPlayersBefore } from './playersBefore.js';
import { WET_POINTS } from '../matchHints.js';
import { REFEREE_POINTS } from '../referees.js';
import { getPriceWeight } from './builderSettings.js';
import { THIN_MAX_COUNT, THIN_WEIGHT } from './thinRecord.js';

// who a thin record and a slump belong to
const THIN_ID = 1;
const SLUMP_ID = 2;

// two clubs over five rounds, everyone a starter at one position: one has a
// single earlier start, and one scored far above the rest before falling away
const makePlayers = () =>
  ['Pau', 'Lyon'].flatMap((club, c) =>
    Array.from({ length: 15 }, (_, i) => {
      const id = c * 100 + i + 1;
      return {
        id,
        id_club: c,
        club,
        nom: `P${id}`,
        position: 'lib_34aile',
        id_position: 6,
        valeur: 5 + (i % 10),
        stats: {
          detail: (id === THIN_ID ? [4, 5] : [1, 2, 3, 4, 5]).map((numero) => {
            const tries =
              id === SLUMP_ID ? (numero < 3 ? 4 : 0) : (i + numero) % 2;
            return {
              numero,
              titulaire: true,
              remplacant: false,
              minutes: 70 - (i % 5),
              points: '10',
              valeuravant: 5 + (i % 10),
              stats: [
                { libelle: 'lib_essai', total: tries },
                { libelle: 'lib_placages', total: (i + numero) % 7 },
              ],
            };
          }),
        },
      };
    }),
  );

const players = makePlayers();
const fixtures = Object.fromEntries(
  [1, 2, 3, 4, 5].map((numero) => [
    numero,
    [
      {
        clubdom: numero % 2 ? 'Pau' : 'Lyon',
        clubext: numero % 2 ? 'Lyon' : 'Pau',
        but_dom: 20 + numero,
        but_ext: 10,
        statut: 'lib_match_gagnant',
      },
    ],
  ]),
);
const ROUND = 5;

const predict = (
  options: Partial<BuilderOptions> = {},
  clubs: { wetClubs?: string[]; refereeClubs?: string[] } = {
    wetClubs: ['Pau'],
    refereeClubs: ['Pau'],
  },
) =>
  getBuilderPrediction({
    players,
    fixtures,
    round: ROUND,
    bookMargins: { Pau: 8 },
    options: { ...DEFAULT_OPTIONS, ...options },
    ...clubs,
  })!;

const starterOf = (predictions: ReturnType<typeof predict>, id: number) =>
  predictions.find((p) => p.id === id)!.expectedStarterPoints;
// what ticking the option adds to a player's starter score
const added = (option: keyof BuilderOptions, id: number) =>
  starterOf(predict(), id) - starterOf(predict({ [option]: false }), id);
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

const OFF = {
  slump: false,
  starterThin: false,
  wet: false,
  referee: false,
};

describe('the starters’ formula', () => {
  it('takes points off a player in a slump only', () => {
    assert.ok(added('slump', SLUMP_ID) < 0);
    assert.equal(added('slump', SLUMP_ID + 1), 0);
  });

  it('mixes a thin record only', () => {
    assert.notEqual(added('starterThin', THIN_ID), 0);
    assert.equal(added('starterThin', THIN_ID + 2), 0);
  });

  it('counts the rain for the clubs of a wet match only', () => {
    close(added('wet', 3), WET_POINTS);
    assert.equal(added('wet', 103), 0);
  });

  it('counts the referee for the clubs of his match only', () => {
    close(added('referee', 3), REFEREE_POINTS);
    assert.equal(added('referee', 103), 0);
  });

  it('adds both wet and referee', () => {
    close(
      starterOf(predict(), 3) - starterOf(predict({}, {}), 3),
      WET_POINTS + REFEREE_POINTS,
    );
  });

  it('follows a change of the formula’s price weight and slump', () => {
    const { price, slump } = STARTER_FORMULA;
    const before = { price: price.weight, slump: slump.weight };
    const old = predict();
    try {
      price.weight = 9;
      slump.weight = 1;
      assert.equal(getPriceWeight('default'), 9);
      assert.notDeepEqual(predict(), old);
      assert.deepEqual(
        predictVariant({
          players,
          matches: fixtures[ROUND]!,
          round: ROUND,
          margins: { Pau: 8, Lyon: -8 },
          venueModel: getVenueModel(players, fixtures, ROUND),
          variant: REFERENCE,
          wetClubs: ['Pau'],
          refereeClubs: ['Pau'],
        }),
        predict(),
      );
    } finally {
      price.weight = before.price;
      slump.weight = before.slump;
    }
  });

  it('does nothing for wet and referee without their clubs', () => {
    assert.deepEqual(predict({}, {}), predict({ wet: false, referee: false }));
  });

  it('is the price pull and home and margin alone with the four off', () => {
    assert.deepEqual(
      predict(OFF),
      predictVariant({
        players,
        matches: fixtures[ROUND]!,
        round: ROUND,
        margins: { Pau: 8, Lyon: -8 },
        venueModel: getVenueModel(players, fixtures, ROUND),
        variant: {
          key: 'before',
          label: 'Before',
          home: true,
          marginEffect: true,
          price: STARTER_FORMULA.price,
        },
      }),
    );
  });

  it('leaves every bench score as it was', () => {
    const bench = (options: Partial<BuilderOptions>) =>
      predict(options).map((p) => p.expectedSubPoints);
    assert.deepEqual(bench({}), bench(OFF));
  });

  it('is the backtest’s "Team builder"', () => {
    assert.deepEqual(
      predictVariant({
        players,
        matches: fixtures[ROUND]!,
        round: ROUND,
        margins: { Pau: 8, Lyon: -8 },
        venueModel: getVenueModel(players, fixtures, ROUND),
        variant: REFERENCE,
        wetClubs: ['Pau'],
        refereeClubs: ['Pau'],
      }),
      predict(),
    );
  });
});

// as TeamBuilder.tsx calls it, against the main page and the backtest
describe('getStarterScore', () => {
  it('gives the starter scores of predictRound', () => {
    const typical = getRoleTypicalScores(players, ROUND, {}).thin;
    const baselines = getBaselines(getPlayersBefore(players, ROUND));
    const priceModels = getPriceModels(players, ROUND);
    const slumps = getSlumpModifiers(players, ROUND, STARTER_FORMULA.slump);
    const venueModel = getVenueModel(players, fixtures, ROUND);
    const predictions = predict();
    for (const player of players) {
      const isHome = player.club === 'Pau';
      const margin = isHome ? 8 : -8;
      const { points } = getStarterScore({
        projection: projectPlayer({
          player,
          isMatchHome: isHome,
          margin,
          maxRound: ROUND - 1,
        }),
        price: {
          prior: getPricePrior(priceModels, player, ROUND),
          weight: STARTER_FORMULA.price.weight,
        },
        thin: {
          weight: THIN_WEIGHT,
          maxCount: THIN_MAX_COUNT,
          typical: typical[`${player.position}:starter`]!,
          typicalMinutes: baselines[player.position]!.starterMinutes,
        },
        slump: slumps.get(player.id),
        venue: getVenueModifier({
          model: venueModel,
          playerId: player.id,
          isHome,
          margin,
        }),
        wet: isHome ? WET_POINTS : 0,
        referee: isHome ? REFEREE_POINTS : 0,
      });
      close(points, starterOf(predictions, player.id));
    }
  });
});

describe('mixAverage', () => {
  const thin = { typical: 10, weight: 3, maxCount: 1 };

  it('takes the price over the thin-record mix', () => {
    const price = { prior: 20, weight: 1 };
    assert.equal(mixAverage({ average: 0, count: 1, price, thin }), 10);
  });

  it('mixes a thin record where there is no price line', () => {
    const price = { prior: undefined, weight: 5 };
    assert.equal(mixAverage({ average: 0, count: 0, price, thin }), 10);
  });

  it('leaves a longer record as it is', () => {
    assert.equal(mixAverage({ average: 4, count: 2, thin }), 4);
  });
});
