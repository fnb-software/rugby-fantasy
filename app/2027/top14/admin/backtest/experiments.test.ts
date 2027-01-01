import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDER_PARAMETERS,
  CAPTAIN_VARIANTS,
  clipMargins,
  getHalfWayMargins,
  getRemovalGain,
  getScoreGain,
  getSides,
  getVariants,
  PLAIN,
  predictPlain,
  predictVariant,
  REFERENCE,
  SECTIONS,
  VARIANTS,
  type Variant,
} from './experiments.js';
import {
  createResultsCache,
  experimentColumn,
  methodColumn,
  RESULTS_VERSION,
} from './savedResults.js';
import { onSource, type SourceKey } from './marginSources.js';
import { STARTER_FORMULA } from '../../team-builder/builderSettings.js';
import { getRoleTypicalScores, predictRound } from './backtest.js';
import {
  DEFAULT_OPTIONS,
  getBuilderPrediction,
  type BuilderOptions,
} from '../../team-builder/builderPrediction.js';
import {
  getVenueModel,
  getVenueModifier,
} from '../../team-builder/venueModifier.js';
import {
  getCappedStarterPoints,
  MARGIN_CAP,
} from '../../team-builder/marginCap.js';
import {
  getPriceModels,
  getPricePrior,
  PRICE_WEIGHT,
} from '../../team-builder/priceShrink.js';
import { getSlumpModifiers } from '../../team-builder/slump.js';
import {
  THIN_MAX_COUNT,
  THIN_WEIGHT,
} from '../../team-builder/thinRecord.js';
import { getBaselines } from '../../team-builder/shortlist.js';
import { getPlayersBefore } from '../../team-builder/playersBefore.js';
import { MAX_BENCH_TRIES } from '../../team-builder/projectPlayer.js';
import { WET_POINTS } from '../../matchHints.js';
import { REFEREE_POINTS } from '../../referees.js';

// the ideas that would move a bench score too if nothing held them to starters
const BOTH_ROLES = [
  'teamPointsSpread', 'cards', 'marginCap5',
  'fade90', 'plateau', 'form50', 'form100',
];

// a variant without what only names it
const settingsOf = (variant: Variant) =>
  Object.fromEntries(
    Object.entries(variant).filter(
      ([field]) =>
        !['key', 'label', 'version', 'savedAs', 'about'].includes(field),
    ),
  );

const [builderSection, ...ideaSections] = SECTIONS;

// two clubs over five rounds: some start often, one has a single start (a thin
// record), and everyone on the bench changes places now and then
const makePlayers = () =>
  ['Pau', 'Lyon'].flatMap((club, c) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: c * 100 + i + 1,
      id_club: c,
      club,
      nom: `P${c}-${i}`,
      position: ['lib_arriere', 'lib_34aile', 'lib_demi_melee'][i % 3],
      id_position: 5 + (i % 3),
      valeur: 5 + (i % 10),
      stats: {
        detail: [1, 2, 3, 4, 5]
          .filter((numero) => (i === 0 ? numero >= 4 : true))
          .map((numero) => {
            const titulaire = (i + numero) % 4 !== 0;
            return {
              numero,
              titulaire,
              remplacant: !titulaire,
              minutes: titulaire ? 70 - (i % 5) : 20 + (i % 3),
              points: String((i * numero) % 37),
              valeuravant: 5 + (i % 10),
              stats: [
                { libelle: 'lib_essai', total: (i + numero) % 3 },
                { libelle: 'lib_placages', total: (i * 3 + numero) % 11 },
              ],
            };
          }),
      },
    })),
  );

const makeMatch = (numero: number) => ({
  clubdom: numero % 2 ? 'Pau' : 'Lyon',
  clubext: numero % 2 ? 'Lyon' : 'Pau',
  but_dom: 20 + numero,
  but_ext: 10,
  statut: 'lib_match_gagnant',
});

const makeRound = () => {
  const players = makePlayers();
  const fixtures = Object.fromEntries(
    [1, 2, 3, 4, 5].map((numero) => [numero, [makeMatch(numero)]]),
  );
  return {
    players,
    fixtures,
    matches: fixtures[5]!,
    round: 5,
    margins: { Pau: 8, Lyon: -8 },
    venueModel: getVenueModel(players, fixtures, 5),
  };
};

describe('team builder parameters', () => {
  it('make up the "Team builder" column', () => {
    assert.deepEqual(
      settingsOf(REFERENCE),
      Object.assign({}, ...BUILDER_PARAMETERS.map((p) => p.settings)),
    );
  });

  it('each have a row in the first section', () => {
    assert.deepEqual(
      builderSection!.rows.map((row) => row.name),
      BUILDER_PARAMETERS.map((p) => p.name),
    );
  });

  it('are left out one at a time by the "without" columns', () => {
    builderSection!.rows.forEach(({ builder }, i) => {
      assert.deepEqual(
        { ...settingsOf(builder.variant), ...BUILDER_PARAMETERS[i]!.settings },
        settingsOf(REFERENCE),
      );
      assert.equal(
        Object.keys(settingsOf(builder.variant)).length,
        BUILDER_PARAMETERS.length - 1,
      );
    });
  });

  it('are added to the price pull in the "Plain + it" columns', () => {
    builderSection!.rows.forEach(({ alone }, i) => {
      const { settings, baseline } = BUILDER_PARAMETERS[i]!;
      assert.deepEqual(
        alone && settingsOf(alone.variant),
        baseline ? undefined : { ...settingsOf(PLAIN), ...settings },
      );
    });
  });

  it('have "Plain" as the price pull alone', () => {
    assert.deepEqual(settingsOf(PLAIN), { price: STARTER_FORMULA.price });
  });

  it('are compared as with minus without', () => {
    for (const { alone, builder } of builderSection!.rows) {
      if (alone) {
        assert.deepEqual(
          [alone.having, alone.lacking],
          [alone.variant.key, PLAIN.key],
        );
      }
      assert.deepEqual(
        [builder.having, builder.lacking],
        [REFERENCE.key, builder.variant.key],
      );
    }
  });
});

describe('the two parts of the match modifier', () => {
  const data = makeRound();
  const { venueModel } = data;
  const starters = (variant: Variant) =>
    predictVariant({ ...data, variant }).map((p) => p.expectedStarterPoints);
  const variant = (key: string) => VARIANTS.find((v) => v.key === key)!;
  // what a column adds to "Plain", against the modifier of the model given
  const assertAdds = (column: Variant, model: typeof venueModel) => {
    const plain = starters(PLAIN);
    const added = starters(column);
    data.players.forEach((p, i) => {
      const isHome = p.club === data.matches[0]!.clubdom;
      const expected = getVenueModifier({
        model,
        playerId: p.id,
        isHome,
        margin: data.margins[p.club as 'Pau' | 'Lyon'],
      });
      assert.ok(Math.abs(added[i]! - plain[i]! - expected) < 1e-9, p.nom);
    });
  };

  it('add home fitted alone', () => {
    assertAdds(variant('plain:home'), {
      ...venueModel,
      home: venueModel.homeAlone,
      margin: 0,
    });
  });

  it('add the margin effect fitted alone', () => {
    assertAdds(variant('plain:marginEffect'), {
      ...venueModel,
      home: 0,
      margin: venueModel.marginAlone,
    });
  });

  it('are fitted together when both are on', () => {
    assertAdds(
      { ...PLAIN, key: 'both', home: true, marginEffect: true },
      venueModel,
    );
  });

  it('leave each other in the "without" columns', () => {
    assert.deepEqual(
      [variant('noHome'), variant('noMarginEffect')].map((v) => [
        !!v.home,
        !!v.marginEffect,
      ]),
      [
        [false, true],
        [true, false],
      ],
    );
  });
});

describe('the try cap, which the team builder has off for starters', () => {
  const data = makeRound();
  const starters = (variant: Variant) =>
    predictVariant({ ...data, variant }).map((p) => p.expectedStarterPoints);

  for (const key of ['tries']) {
    it(`are "it adds" rows that move starter scores: ${key}`, () => {
      const variant = VARIANTS.find((v) => v.key === key)!;
      assert.notDeepEqual(starters(variant), starters(REFERENCE));
    });
  }
});

describe('ideas', () => {
  const rows = ideaSections.flatMap((section) => section.rows);

  it('keep every team builder parameter they do not replace', () => {
    for (const { alone, builder } of rows) {
      assert.deepEqual(settingsOf(builder.variant), {
        ...settingsOf(REFERENCE),
        // "Plain + it" holds the price pull, which the idea may replace
        ...settingsOf(alone!.variant),
        ...(alone!.variant.price === PLAIN.price
          ? { price: REFERENCE.price }
          : {}),
      });
    }
  });

  it('are compared as with minus without', () => {
    for (const { alone, builder } of rows) {
      assert.deepEqual(
        [alone!.having, alone!.lacking, builder.having, builder.lacking],
        [alone!.variant.key, PLAIN.key, builder.variant.key, REFERENCE.key],
      );
    }
  });
});

describe('columns', () => {
  it('have a key each, the references included', () => {
    const keys = [REFERENCE, PLAIN, ...VARIANTS].map((v) => v.key);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('are all in the captain tables but the thin-record one', () => {
    const builderSide = SECTIONS.flatMap(({ rows }) =>
      rows.map((row) => row.builder.variant.key),
    ).filter((key) => key !== 'noThin');
    assert.deepEqual(
      CAPTAIN_VARIANTS.map((v) => v.key).sort(),
      builderSide.sort(),
    );
  });

  it('are the two references and the ticked ones', () => {
    assert.deepEqual(
      getVariants(['noHome']).map((v) => v.key),
      [REFERENCE.key, PLAIN.key, 'noHome'],
    );
  });
});

describe('predictVariant', () => {
  it('predicts "Team builder" as the team builder does', () => {
    const data = makeRound();
    assert.deepEqual(
      predictVariant({ ...data, variant: REFERENCE }),
      getBuilderPrediction({
        players: data.players,
        fixtures: data.fixtures,
        round: data.round,
        bookMargins: { [data.matches[0]!.clubdom]: 8 },
      }),
    );
  });

  const builder = (options: Partial<BuilderOptions>) => {
    const data = makeRound();
    return getBuilderPrediction({
      players: data.players,
      fixtures: data.fixtures,
      round: data.round,
      bookMargins: { [data.matches[0]!.clubdom]: 8 },
      options: { ...DEFAULT_OPTIONS, ...options },
    })!;
  };
  const choices: [string, Partial<BuilderOptions>][] = [
    ['price8', { priceWeightOverride: 'heavy' }],
    ['fade90', { fadeOverride: 'slow' }],
    ['plateau', { fadeOverride: 'plateau' }],
  ];
  for (const [key, options] of choices) {
    it(`predicts "${key}" as the team builder's Promising choice does`, () => {
      const variant = VARIANTS.find((v) => v.key === key)!;
      assert.deepEqual(
        builder(options),
        predictVariant({ ...makeRound(), variant }),
      );
    });

    it(`moves starter scores only with "${key}"`, () => {
      const [chosen, plain] = [builder(options), builder({})];
      assert.notDeepEqual(chosen, plain);
      assert.deepEqual(
        chosen.map((p) => p.expectedSubPoints),
        plain.map((p) => p.expectedSubPoints),
      );
    });
  }

  it('ignores the price weight while the price pull is off', () => {
    assert.deepEqual(
      builder({ price: false, priceWeightOverride: 'heavy' }),
      builder({ price: false }),
    );
  });

  it('gives both "Plain" columns the same starter scores', () => {
    const data = makeRound();
    const starters = (predictions: { expectedStarterPoints: number }[]) =>
      predictions.map((p) => p.expectedStarterPoints);
    assert.deepEqual(
      starters(predictVariant({ ...data, variant: PLAIN })),
      starters(predictPlain(data)),
    );
    assert.notDeepEqual(
      starters(predictPlain(data)),
      starters(predictRound(data)),
    );
  });

  it('scores the bench the same with and without each parameter', () => {
    const data = makeRound();
    const bench = (variant: Variant) =>
      predictVariant({ ...data, variant }).map((p) => p.expectedSubPoints);
    const columns = builderSection!.rows
      .flatMap(getSides)
      .map(({ variant }) => variant);
    for (const variant of [PLAIN, ...columns]) {
      assert.deepEqual(bench(variant), bench(REFERENCE), variant.label);
    }
  });
});

describe('starter ideas', () => {
  // cards to forgive, a wet match, a high-scoring referee and some with more
  // starts than "form" looks back on
  const data = (() => {
    const round = makeRound();
    round.players.forEach((p, i) => {
      if (i % 4 === 0) {
        p.stats.detail[0]!.stats.push({ libelle: 'lib_carton_jaune', total: 1 });
      }
      if (i % 5 === 1) {
        p.stats.detail.forEach((r) => {
          r.titulaire = true;
          r.remplacant = false;
        });
      }
    });
    return {
      ...round,
      wetClubs: ['Pau'],
      refereeClubs: ['Pau'],
    };
  })();
  const scores = (variant: Variant, role: 'Starter' | 'Sub') =>
    predictVariant({ ...data, variant }).map(
      (p) => p[`expected${role}Points`],
    );

  it('leave every bench score as the team builder has it', () => {
    const bench = scores(REFERENCE, 'Sub');
    for (const variant of VARIANTS) {
      assert.deepEqual(scores(variant, 'Sub'), bench, variant.label);
    }
  });

  it('still move starter scores, those that moved the bench too', () => {
    const starters = scores(REFERENCE, 'Starter');
    for (const key of BOTH_ROLES) {
      const variant = VARIANTS.find((v) => v.key === key)!;
      assert.notDeepEqual(scores(variant, 'Starter'), starters, key);
    }
  });

});

// changing any of these loses the scores users have saved for that column:
// bump a version only with a change to what the column predicts
describe('saved solved scores', () => {
  it('are found under the same ids and versions', () => {
    const saved = [REFERENCE, PLAIN, ...VARIANTS].map((variant) => {
      const { id, version } = experimentColumn(variant);
      return `${id} v${version}`;
    });
    assert.equal(RESULTS_VERSION, 2);
    assert.equal(STARTER_FORMULA.revision, 1);
    assert.deepEqual(saved.sort(), [
      'exp:backUnits v2',
      'exp:benchGames v2',
      'exp:builder v1',
      'exp:cards v3',
      'exp:fade90 v3',
      'exp:form100 v3',
      'exp:form50 v3',
      'exp:marginCap5 v3',
      'exp:noHome v1',
      'exp:noMarginEffect v1',
      'exp:noPrice v2',
      'exp:noReferee v1',
      'exp:noSlump v1',
      'exp:noThin v1',
      'exp:noVenue v1',
      'exp:noWet v1',
      'exp:plain:backUnits v2',
      'exp:plain:benchGames v2',
      'exp:plain:cards v3',
      'exp:plain:fade90 v3',
      'exp:plain:form100 v3',
      'exp:plain:form50 v3',
      'exp:plain:home v1',
      'exp:plain:marginCap5 v3',
      'exp:plain:marginEffect v1',
      'exp:plain:plateau v3',
      'exp:plain:price8 v1',
      'exp:plain:referee v3',
      'exp:plain:rest v2',
      'exp:plain:slump v2',
      'exp:plain:slump75 v2',
      'exp:plain:teamPointsSpread v3',
      'exp:plain:thin v2',
      'exp:plain:tries v2',
      'exp:plain:wet v3',
      'exp:plateau v3',
      'exp:price8 v2',
      'exp:rest v2',
      'exp:slump v2',
      'exp:teamPointsSpread v3',
      'exp:tries v2',
    ]);
  });

  // what an earlier run saved, before the formula had the four modifiers
  const makeCache = (source: SourceKey) => {
    const suffix = source === 'book' ? '' : `@${source}`;
    return createResultsCache({
      initial: {
        version: RESULTS_VERSION,
        rounds: {
          4: Object.fromEntries(
            [
              ['exp:noVenue', 100],
              ['run:all:min0', 300],
              ['run:half:min0', 400],
              ['run:current:min0', 500],
            ].map(([id, points]) => [
              `${id}${suffix}`,
              [1, points as number, 7] as [number, number, number],
            ]),
          ),
        },
      },
      statuses: { 4: { missing: [], matches: 7, withOdds: 7 } },
      send: async () => {},
      onSaved: () => {},
    });
  };
  const noSolve = () => Promise.reject(new Error('solved again'));

  for (const source of ['book', 'price', 'halfWay'] as const) {
    it(`are reused under the new name on "${source}"`, async () => {
      const saving = makeCache(source).startRun();
      assert.equal(
        await saving.score(
          4,
          onSource(experimentColumn(PLAIN), source),
          noSolve,
        ),
        100,
      );
    });

    it(`are not taken for the new formula on "${source}"`, () => {
      const cache = makeCache(source);
      const columns = [
        experimentColumn(REFERENCE),
        ...['current', 'all', 'half'].map((method) =>
          methodColumn({ method, version: 2 }, 0),
        ),
      ];
      for (const column of columns) {
        assert.equal(cache.isSaved(4, onSource(column, source)), false);
      }
    });
  }

  it('need the weather and the referees for "Team builder"', () => {
    assert.deepEqual(experimentColumn(REFERENCE).needs, [
      'weather',
      'referees',
    ]);
    assert.deepEqual(experimentColumn(PLAIN).needs, []);
  });
});

describe('getScoreGain', () => {
  const side = { variant: REFERENCE, having: 'with', lacking: 'without' };

  it('averages with minus without and counts the rounds it did better', () => {
    const results: { scores: Record<string, number> }[] = [
      { scores: { with: 110, without: 100 } },
      { scores: { with: 90, without: 94 } },
      { scores: { with: 80 } },
    ];
    const { points, better, worse } = getScoreGain(results, side)!;
    assert.deepEqual(
      [points.difference, points.rounds, better, worse],
      [3, 2, 1, 1],
    );
  });

  it('counts a round apart by floating-point noise as neither', () => {
    const results = [
      { scores: { with: 0.1 + 0.2, without: 0.3 } },
      { scores: { with: 0.3, without: 0.1 + 0.2 } },
    ];
    const { points, better, worse } = getScoreGain(results, side)!;
    assert.deepEqual([points.difference, better, worse], [0, 0, 0]);
  });

  it('gives nothing without a round that has both', () => {
    assert.equal(getScoreGain([{ scores: { with: 1 } }], side), null);
  });
});

describe('getRemovalGain', () => {
  const side = { variant: REFERENCE, having: 'with', lacking: 'without' };

  it('counts without minus with, and the rounds better and worse without', () => {
    const results: { scores: Record<string, number> }[] = [
      { scores: { with: 110, without: 100 } },
      { scores: { with: 90, without: 94 } },
      { scores: { with: 100, without: 100 } },
    ];
    const { points, better, worse } = getRemovalGain(results, side)!;
    assert.deepEqual(
      [points.difference, points.rounds, better, worse],
      [-2, 3, 1, 1],
    );
  });

  it('turns the range round with the difference', () => {
    const results = [10, 20, 30].map((gap) => ({
      scores: { with: 100 + gap, without: 100 },
    }));
    const kept = getScoreGain(results, side)!.points;
    const removed = getRemovalGain(results, side)!.points;
    assert.deepEqual([removed.low, removed.high], [-kept.high, -kept.low]);
  });

  it('gives nothing without a round that has both', () => {
    assert.equal(getRemovalGain([], side), null);
  });
});

describe('sides shown as a removal', () => {
  it('are the "Team builder without it" ones only', () => {
    for (const { key, rows } of SECTIONS) {
      for (const { alone, builder } of rows) {
        assert.equal(!!alone?.removal, false);
        assert.equal(!!builder.removal, key === 'builder');
      }
    }
  });
});

describe('getHalfWayMargins', () => {
  it('moves each side half way to the price margin', () => {
    const result = getHalfWayMargins(
      { Pau: 10, Lyon: -10 },
      { Pau: 2, Lyon: -2 },
    );
    assert.deepEqual(result, { Pau: 6, Lyon: -6 });
  });

  it('keeps the bookmaker margin where there is no price margin', () => {
    assert.deepEqual(getHalfWayMargins({ Pau: 10 }, {}), { Pau: 10 });
  });
});

describe('the captain list\'s "Capped"', () => {
  const data = makeCappedRound();
  const { players, round, venueModel } = data;
  // the team builder's formula, its margins capped
  const variant = { ...REFERENCE, marginCap: MARGIN_CAP };
  const clubs = { wetClubs: ['Pau'], refereeClubs: ['Lyon'] };
  const column = predictVariant({ ...data, ...clubs, variant });

  // each starter's parts, put together as the team builder does
  const priceModels = getPriceModels(players, round);
  const { thin } = getRoleTypicalScores(players, round, {
    benchMaxTries: MAX_BENCH_TRIES,
  });
  const baselines = getBaselines(getPlayersBefore(players, round));
  const slumps = getSlumpModifiers(players, round, STARTER_FORMULA.slump);
  const parts = (player: (typeof players)[number]) => ({
    price: {
      prior: getPricePrior(priceModels, player, round),
      weight: PRICE_WEIGHT,
    },
    thin: {
      weight: THIN_WEIGHT,
      maxCount: THIN_MAX_COUNT,
      typical: thin[`${player.position}:starter`] ?? 0,
      typicalMinutes: baselines[player.position]!.starterMinutes,
    },
    slump: slumps.get(player.id) ?? 0,
    wet: clubs.wetClubs.includes(player.club) ? WET_POINTS : 0,
    referee: clubs.refereeClubs.includes(player.club) ? REFEREE_POINTS : 0,
  });

  it('scores a starter as the "Margins capped" column does', () => {
    const starters = column.filter((p) => p.isTeamsheetStarter);
    assert.ok(starters.length);
    for (const { id, expectedStarterPoints } of starters) {
      const player = players.find((p) => p.id === id)!;
      const isHome = data.matches[0]!.clubdom === player.club;
      const capped = getCappedStarterPoints({
        fixture: {
          player,
          isMatchHome: isHome,
          margin: data.margins[player.club as 'Pau' | 'Lyon'],
          maxRound: round - 1,
          benchTryCap: true,
        },
        venue: { model: venueModel, playerId: id, isHome },
        score: parts(player),
      });
      assert.ok(Math.abs(capped - expectedStarterPoints) < 1e-9);
    }
  });

  it('is compared on players with a price, a slump and a thin record', () => {
    assert.ok(players.some((p) => parts(p).price.prior !== undefined));
    assert.ok(slumps.size);
    assert.ok(
      column.some((p) => p.isTeamsheetStarter && p.startCount <= THIN_MAX_COUNT),
    );
  });

  it('differs from the uncapped score on a big margin', () => {
    assert.notDeepEqual(
      column.map((p) => p.expectedStarterPoints),
      predictVariant({ ...data, ...clubs, variant: REFERENCE }).map(
        (p) => p.expectedStarterPoints,
      ),
    );
  });
});

// a big margin, a home and margin effect big enough to see, and one regular
// starter in a slump among peers with as many starts
function makeCappedRound() {
  const round = makeRound();
  const slumping = round.players[1]!;
  for (const p of round.players) {
    if (p.position !== slumping.position) continue;
    p.stats.detail = p.stats.detail.map((r) => ({
      ...r,
      titulaire: true,
      remplacant: false,
    }));
  }
  slumping.stats.detail = slumping.stats.detail.map((r) => ({
    ...r,
    stats: [{ libelle: 'lib_essai', total: r.numero <= 2 ? 6 : 0 }],
  }));
  return {
    ...round,
    margins: { Pau: 18, Lyon: -18 },
    venueModel: { ...round.venueModel, home: 4, margin: 0.3 },
  };
}
