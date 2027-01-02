import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH_CANDIDATE,
  BENCH_COLUMNS,
  BENCH_PARAMETERS,
  BENCH_PLAIN,
  BENCH_REFERENCE,
  BENCH_SECTIONS,
  getBenchPicks,
  predictBench,
} from './benchExperiments.js';
import { predictRound } from './backtest.js';
import {
  DEFAULT_OPTIONS,
  getBuilderPrediction,
  type BuilderOptions,
} from '../../team-builder/builderPrediction.js';
import { getPriceModels, PRICE_WEIGHT } from '../../team-builder/priceShrink.js';
import { WET_POINTS } from '../../matchHints.js';
import { REFEREE_POINTS } from '../../referees.js';

// two clubs over five rounds, everyone changing between starting and the bench
const makePlayers = () =>
  ['Pau', 'Lyon'].flatMap((club, c) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: c * 100 + i + 1,
      id_club: c,
      club,
      nom: `P${c}-${i}`,
      position: ['lib_arriere', 'lib_34aile', 'lib_12melee'][i % 3]!,
      id_position: 5 + (i % 3),
      valeur: 5 + (i % 10),
      stats: {
        detail: [1, 2, 3, 4, 5]
          // one has a thin record, and is on the bench in round 5
          .filter((numero) => (i === 7 ? numero >= 4 : true))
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

const makeRound = () => {
  const players = makePlayers();
  const fixtures = Object.fromEntries(
    [1, 2, 3, 4, 5].map((numero) => [
      numero,
      [
        {
          clubdom: 'Pau',
          clubext: 'Lyon',
          but_dom: 20,
          but_ext: 10,
          statut: 'lib_match_gagnant',
        },
      ],
    ]),
  );
  return {
    players,
    fixtures,
    matches: fixtures[5]!,
    round: 5,
    margins: { Pau: 8, Lyon: -8 },
    lineups: {},
  };
};

const benchOf = (predictions: { expectedSubPoints: number }[]) =>
  predictions.map((p) => p.expectedSubPoints);

const builderPredictions = (options: Partial<BuilderOptions> = {}) => {
  const { players, fixtures, round } = makeRound();
  return getBuilderPrediction({
    players,
    fixtures,
    round,
    bookMargins: { Pau: 8 },
    options: { ...DEFAULT_OPTIONS, ...options },
  })!;
};

const builderBench = (options: Partial<BuilderOptions> = {}) =>
  benchOf(builderPredictions(options));

const columns = predictBench(makeRound());
const [builderSection] = BENCH_SECTIONS;

describe('bench columns', () => {
  it('have a key each', () => {
    const keys = BENCH_COLUMNS.map(({ key }) => key);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('keep DEFAULT_OPTIONS equal to BENCH_REFERENCE on the bench', () => {
    assert.deepEqual(builderBench(), benchOf(columns[BENCH_REFERENCE.key]!));
  });

  it('match the existing minutes column when enabled with minutes', () => {
    const predicted = builderPredictions({ benchStartsOverride: 'minutes' });
    assert.deepEqual(benchOf(predicted), benchOf(columns.minutes!));
    for (const p of predicted) {
      assert.ok(Number.isFinite(p.expectedStarterPoints));
      assert.ok(Number.isFinite(p.expectedSubPoints));
    }
  });

  it('ignore a retained minutes override while starts are disabled', () => {
    assert.deepEqual(
      builderPredictions({ starts: false, benchStartsOverride: 'minutes' }),
      builderPredictions({ starts: false }),
    );
  });

  it('leave starter scores identical for either scale', () => {
    const position = builderPredictions();
    const minutes = builderPredictions({ benchStartsOverride: 'minutes' });
    assert.deepEqual(
      minutes.map((p) => p.expectedStarterPoints),
      position.map((p) => p.expectedStarterPoints),
    );
  });

  it('give "Plain" the bench price pull alone', () => {
    const round = makeRound();
    const plain = predictRound({
      players: round.players,
      matches: round.matches,
      round: round.round,
      margins: round.margins,
      subPrice: {
        models: getPriceModels(round.players, round.round, {
          maxTries: undefined,
          role: 'sub',
        }),
        weight: PRICE_WEIGHT,
      },
    });
    assert.deepEqual(benchOf(columns[BENCH_PLAIN.key]!), benchOf(plain));
    assert.deepEqual(BENCH_PLAIN.settings, { price: true });
    assert.equal(
      BENCH_COLUMNS.some(({ key }) => key === 'plain:price'),
      false,
    );
  });

  it('leave one builder switch off in each "without" column', () => {
    const switches: Record<string, Partial<BuilderOptions>> = {
      noPrice: { benchPrice: false },
      uncapped: { benchTries: false },
      noThin: { benchThin: false },
      noStarts: { starts: false },
    };
    for (const { without } of BENCH_PARAMETERS) {
      const bench = benchOf(columns[without.key]!);
      assert.deepEqual(bench, builderBench(switches[without.key]), without.key);
      assert.notDeepEqual(bench, builderBench(), without.key);
    }
  });

  it('are compared as with minus without in the first section', () => {
    for (const { alone, builder } of builderSection!.rows) {
      if (alone) {
        assert.equal(alone.lacking, BENCH_PLAIN.key);
      }
      assert.deepEqual(
        [builder.having, !!builder.removal],
        [BENCH_REFERENCE.key, true],
      );
    }
  });

  it('add each parameter to the price pull in "Plain + it"', () => {
    for (const { alone } of builderSection!.rows) {
      if (!alone) continue;
      const column = BENCH_COLUMNS.find(({ key }) => key === alone.variant.key)!;
      assert.equal(column.settings.price, true, alone.variant.key);
    }
  });

  it('add wet and referee together exactly once in the candidate', () => {
    const round = makeRound();
    const predicted = predictBench({
      ...round,
      wetClubs: ['Pau'],
      refereeClubs: ['Pau'],
    });
    const carries = new Map(
      predicted.carries!.map((p) => [p.id, p.expectedSubPoints]),
    );
    for (const player of round.players) {
      const candidate = predicted[BENCH_CANDIDATE.key]!.find(
        (p) => p.id === player.id,
      )!;
      const expected =
        carries.get(player.id)! +
        (player.club === 'Pau' ? WET_POINTS + REFEREE_POINTS : 0);
      assert.ok(
        Math.abs(candidate.expectedSubPoints - expected) < 1e-9,
        player.nom,
      );
    }
  });

  it('leave every starter score as it is', () => {
    // cards to forgive, a wet match, a high-scoring referee and some with more
    // bench games than "form" looks back on
    const round = makeRound();
    round.players.forEach((p, i) => {
      // on the bench in round 1
      if (i % 4 === 3) {
        p.stats.detail[0]!.stats.push({ libelle: 'lib_carton_jaune', total: 1 });
      }
      if (i % 5 === 1) {
        p.stats.detail.forEach((r) => {
          r.titulaire = false;
          r.remplacant = true;
        });
      }
    });
    const predicted = predictBench({
      ...round,
      wetClubs: ['Pau'],
      refereeClubs: ['Pau'],
    });
    const plain = new Map(
      predicted[BENCH_PLAIN.key]!.map((p) => [p.id, p.expectedStarterPoints]),
    );
    // the checklist's columns hold bench players only
    for (const { key } of BENCH_COLUMNS) {
      for (const p of predicted[key]!) {
        assert.equal(p.expectedStarterPoints, plain.get(p.id), key);
      }
    }
    for (const key of ['wet', 'referee', 'cards', 'fade90', 'form100']) {
      assert.notDeepEqual(
        benchOf(predicted[key]!),
        benchOf(predicted[BENCH_REFERENCE.key]!),
        key,
      );
    }
  });

  it('omits candidate-removal picks without dropping their predictions', () => {
    const picks = getBenchPicks(columns);
    const expected = BENCH_COLUMNS.map(({ key }) => key).filter(
      (key) => !key.startsWith('candidate:'),
    );
    assert.deepEqual(Object.keys(picks).sort(), expected.sort());
    for (const { key } of BENCH_COLUMNS) {
      assert.ok(columns[key], key);
      assert.equal(key in picks, !key.startsWith('candidate:'), key);
    }
  });

  it('are all predicted', () => {
    assert.deepEqual(
      Object.keys(columns).sort(),
      BENCH_COLUMNS.map(({ key }) => key).sort(),
    );
  });
});
