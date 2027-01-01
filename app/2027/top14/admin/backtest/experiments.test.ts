import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDER_PARAMETERS,
  CAPTAIN_VARIANTS,
  clipMargins,
  DEFAULT_CHOICE,
  getHalfWayMargins,
  getRemovalGain,
  getScoreGain,
  getVariants,
  PLAIN,
  predictVariant,
  REFERENCE,
  SECTIONS,
  VARIANTS,
  type Variant,
} from './experiments.js';
import { experimentColumn, RESULTS_VERSION } from './savedResults.js';
import { predictRound } from './backtest.js';
import {
  DEFAULT_OPTIONS,
  getBuilderPrediction,
  type BuilderOptions,
} from '../../team-builder/builderPrediction.js';
import { getVenueModel } from '../../team-builder/venueModifier.js';

// the ideas that would move a bench score too if nothing held them to starters
const BOTH_ROLES = [
  'teamPointsSpread', 'wet', 'halfToPrice', 'cards', 'referee', 'marginCap5',
  'fade90', 'plateau', 'form50', 'form100',
];

// a variant without what only names it
const settingsOf = (variant: Variant) =>
  Object.fromEntries(
    Object.entries(variant).filter(
      ([field]) => !['key', 'label', 'version'].includes(field),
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

  it('are on one at a time in the "Plain + it" columns', () => {
    builderSection!.rows.forEach(({ alone }, i) => {
      assert.deepEqual(
        settingsOf(alone.variant),
        BUILDER_PARAMETERS[i]!.settings,
      );
    });
  });

  it('are compared as with minus without', () => {
    for (const { alone, builder } of builderSection!.rows) {
      assert.deepEqual(
        [alone.having, alone.lacking, builder.having, builder.lacking],
        [alone.variant.key, PLAIN.key, REFERENCE.key, builder.variant.key],
      );
    }
  });
});

describe('parameters the team builder has off for starters', () => {
  const data = makeRound();
  const starters = (variant: Variant) =>
    predictVariant({ ...data, variant }).map((p) => p.expectedStarterPoints);

  for (const key of ['tries', 'thin']) {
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
        ...settingsOf(alone.variant),
      });
    }
  });

  it('are compared as with minus without', () => {
    for (const { alone, builder } of rows) {
      assert.deepEqual(
        [alone.having, alone.lacking, builder.having, builder.lacking],
        [alone.variant.key, PLAIN.key, builder.variant.key, REFERENCE.key],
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
    ).filter((key) => key !== 'thin');
    assert.deepEqual(
      CAPTAIN_VARIANTS.map((v) => v.key).sort(),
      builderSide.sort(),
    );
  });

  it('solve Plain only when it is compared with', () => {
    assert.deepEqual(
      getVariants(['noPrice']).map((v) => v.key),
      ['reference', 'noPrice'],
    );
    assert.deepEqual(
      getVariants(['plain:price']).map((v) => v.key),
      ['reference', 'plain', 'plain:price'],
    );
  });

  it('start with both sides of the team builder parameters ticked', () => {
    for (const { alone, builder } of builderSection!.rows) {
      assert.ok(DEFAULT_CHOICE.includes(alone.variant.key));
      assert.ok(DEFAULT_CHOICE.includes(builder.variant.key));
    }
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

  it('gives Plain the starter scores of the basic formula', () => {
    const data = makeRound();
    assert.deepEqual(
      predictVariant({ ...data, variant: PLAIN }).map(
        (p) => p.expectedStarterPoints,
      ),
      predictRound(data).map((p) => p.expectedStarterPoints),
    );
  });

  it('scores the bench the same with and without each parameter', () => {
    const data = makeRound();
    const bench = (variant: Variant) =>
      predictVariant({ ...data, variant }).map((p) => p.expectedSubPoints);
    const columns = builderSection!.rows.flatMap(({ alone, builder }) => [
      alone.variant,
      builder.variant,
    ]);
    for (const variant of [PLAIN, ...columns]) {
      assert.deepEqual(bench(variant), bench(REFERENCE), variant.label);
    }
  });
});

describe('starter ideas', () => {
  // cards to forgive, a wet match, a high-scoring referee, line-up price
  // margins and some with more starts than "form" looks back on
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
      priceMargins: { Pau: -3, Lyon: 3 },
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

  it('are solved again where they used to move bench scores', () => {
    const bumped = VARIANTS.filter((v) => v.version === 2).map((v) => v.key);
    assert.deepEqual(
      bumped.sort(),
      BOTH_ROLES.flatMap((key) => [key, `plain:${key}`]).sort(),
    );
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
    assert.deepEqual(saved.sort(), [
      'exp:backUnits v1',
      'exp:benchGames v1',
      'exp:cards v2',
      'exp:fade90 v2',
      'exp:form100 v2',
      'exp:form50 v2',
      'exp:halfToPrice v2',
      'exp:marginCap5 v2',
      'exp:noPrice v1',
      'exp:noVenue v1',
      'exp:plain v1',
      'exp:plain:backUnits v1',
      'exp:plain:benchGames v1',
      'exp:plain:cards v2',
      'exp:plain:fade90 v2',
      'exp:plain:form100 v2',
      'exp:plain:form50 v2',
      'exp:plain:halfToPrice v2',
      'exp:plain:marginCap5 v2',
      'exp:plain:plateau v2',
      'exp:plain:price v1',
      'exp:plain:price8 v1',
      'exp:plain:referee v2',
      'exp:plain:rest v1',
      'exp:plain:slump v1',
      'exp:plain:slump75 v1',
      'exp:plain:teamPointsSpread v2',
      'exp:plain:thin v1',
      'exp:plain:tries v1',
      'exp:plain:venue v1',
      'exp:plain:wet v2',
      'exp:plateau v2',
      'exp:price8 v1',
      'exp:referee v2',
      'exp:reference v1',
      'exp:rest v1',
      'exp:slump v1',
      'exp:slump75 v1',
      'exp:teamPointsSpread v2',
      'exp:thin v1',
      'exp:tries v1',
      'exp:wet v2',
    ]);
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
        assert.equal(!!alone.removal, false);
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

describe('clipMargins', () => {
  it('holds big margins to the cap on both sides', () => {
    assert.deepEqual(clipMargins({ Pau: 14.5, Lyon: -14.5 }, 5), {
      Pau: 5,
      Lyon: -5,
    });
  });

  it('leaves margins within the cap as they are', () => {
    assert.deepEqual(clipMargins({ Pau: 3.5, Lyon: -3.5 }, 5), {
      Pau: 3.5,
      Lyon: -3.5,
    });
  });
});
