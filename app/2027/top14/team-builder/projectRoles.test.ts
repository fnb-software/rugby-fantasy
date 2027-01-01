import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SWITCHES } from './builderSettings.js';
import { DEFAULT_OPTIONS, describeOptions } from './builderPrediction.js';
import { MAX_BENCH_TRIES, projectPlayer } from './projectPlayer.js';
import { projectRoles } from './projectRoles.js';

const game = (numero: number, titulaire: boolean, tries: number) => ({
  numero,
  titulaire,
  remplacant: !titulaire,
  minutes: titulaire ? 70 : 20,
  points: '20',
  stats: [{ libelle: 'lib_essai', total: tries }],
});

const player = {
  position: 'lib_pilier',
  stats: { detail: [game(1, true, 3), game(2, false, 3), game(3, false, 0)] },
};

const fixture = { player, isMatchHome: true, margin: 2 };

describe('builder defaults', () => {
  it('match by home and margin, with every other setting on', () => {
    assert.deepEqual(DEFAULT_SWITCHES, {
      matchModifier: 'venue',
      slump: true,
      starterThinRecords: true,
      wet: true,
      referee: true,
      benchTryCap: true,
      priceShrink: true,
      priceWeightOverride: 'default',
      fadeOverride: 'default',
      benchPrice: true,
      benchThinRecords: true,
      benchStarts: true,
      benchStartsOverride: 'default',
    });
  });

  it('are the same on the main page', () => {
    assert.deepEqual(DEFAULT_OPTIONS, {
      venue: true,
      benchTries: true,
      benchThin: true,
      price: true,
      slump: true,
      starterThin: true,
      wet: true,
      referee: true,
      priceWeightOverride: 'default',
      fadeOverride: 'default',
      benchPrice: true,
      starts: true,
      benchStartsOverride: 'default',
    });
  });

  it('keep the default option label byte-identical', () => {
    assert.equal(
      describeOptions(DEFAULT_OPTIONS),
      'starters: home, price, slump, thin, wet, referee · bench: try cap, thin, price, starts',
    );
  });

  it('label Starts by minutes when that override is enabled', () => {
    assert.equal(
      describeOptions({ ...DEFAULT_OPTIONS, benchStartsOverride: 'minutes' }),
      'starters: home, price, slump, thin, wet, referee · bench: try cap, thin, price, starts by minutes',
    );
  });

  it('suppress the starts label while the master is off, even with minutes retained', () => {
    assert.equal(
      describeOptions({
        ...DEFAULT_OPTIONS,
        starts: false,
        benchStartsOverride: 'minutes',
      }),
      'starters: home, price, slump, thin, wet, referee · bench: try cap, thin, price',
    );
  });

  it('label the starters’ Promising choices', () => {
    assert.equal(
      describeOptions({
        ...DEFAULT_OPTIONS,
        priceWeightOverride: 'heavy',
        fadeOverride: 'slow',
      }),
      'starters: home, price weight 8, fade 0.9, slump, thin, wet, referee · bench: try cap, thin, price, starts',
    );
  });

  it('leave the weight out of the label while the price pull is off', () => {
    assert.equal(
      describeOptions({
        ...DEFAULT_OPTIONS,
        price: false,
        priceWeightOverride: 'heavy',
        fadeOverride: 'plateau',
      }),
      'starters: home, fade after last 3, slump, thin, wet, referee · bench: try cap, thin, price, starts',
    );
  });
});

describe('projectRoles', () => {
  const capped = (maxTries: number | undefined) =>
    projectPlayer({ player, isMatchHome: true, margin: 2, maxTries });
  const averages = (benchTryCap: boolean, maxRound?: number) => {
    const { projection } = projectRoles({ ...fixture, benchTryCap, maxRound });
    return [projection.starterPlayerAverage, projection.subPlayerAverage];
  };

  it('leaves starters uncapped and the bench under half a try', () => {
    assert.deepEqual(averages(true), [
      capped(undefined).starterPlayerAverage,
      capped(MAX_BENCH_TRIES).subPlayerAverage,
    ]);
  });

  it('lifts the bench cap without touching the starter score', () => {
    assert.deepEqual(averages(false), [
      capped(undefined).starterPlayerAverage,
      capped(undefined).subPlayerAverage,
    ]);
  });

  it('caps nothing for a past round', () => {
    assert.deepEqual(averages(true, 3), averages(false, 3));
  });

  // one start with three tries, then one without
  const faded = {
    ...fixture,
    player: {
      ...player,
      stats: { detail: [game(1, true, 3), game(2, true, 0), game(3, false, 1)] },
    },
    benchTryCap: true,
  };

  it('fades the starter average only', () => {
    const plain = projectRoles(faded);
    const { projection, benchProjection } = projectRoles({
      ...faded,
      starterFade: 0.5,
    });
    assert.ok(
      projection.starterPlayerAverage < plain.projection.starterPlayerAverage,
    );
    assert.equal(
      projection.plainStarterPlayerAverage,
      plain.projection.starterPlayerAverage,
    );
    assert.equal(projection.expectedSubPoints, plain.projection.expectedSubPoints);
    assert.deepEqual(benchProjection, plain.benchProjection);
  });

  it('fades nothing for a past round', () => {
    assert.deepEqual(
      projectRoles({ ...faded, maxRound: 3, starterFade: 0.5 }),
      projectRoles({ ...faded, maxRound: 3 }),
    );
  });
});
