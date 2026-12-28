import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SWITCHES } from './builderSettings.js';
import { DEFAULT_OPTIONS } from './builderPrediction.js';
import { MAX_BENCH_TRIES, MAX_TRIES, projectPlayer } from './projectPlayer.js';
import { projectRoles, type RoleSwitches } from './projectRoles.js';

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

const fixture = { player, round: 4, isMatchHome: true, margin: 2 };

const makeSwitches = (
  overrides: Partial<RoleSwitches> = {},
): RoleSwitches => ({
  tryCap: true,
  cardRelief: false,
  winChance: false,
  ...overrides,
});

describe('builder defaults', () => {
  it('are what the team builder did before the roles had their own', () => {
    assert.deepEqual(DEFAULT_SWITCHES, {
      shirtModifier: false,
      matchModifier: 'venue',
      tryCap: true,
      benchTryCap: true,
      priceShrink: true,
      benchPrice: true,
      thinRecords: true,
      benchThinRecords: true,
      benchStarts: true,
      rest: false,
      wet: false,
      benchWet: false,
      cardRelief: false,
      benchCardRelief: false,
      slump: false,
      winChance: false,
      benchWinChance: false,
    });
  });

  it('are the same on the main page', () => {
    assert.deepEqual(DEFAULT_OPTIONS, {
      venue: true,
      tries: true,
      benchTries: true,
      thin: true,
      benchThin: true,
      price: true,
      benchPrice: true,
      starts: true,
      rest: false,
    });
  });
});

describe('projectRoles', () => {
  const capped = (maxTries: number | undefined) =>
    projectPlayer({ player, isMatchHome: true, margin: 2, maxTries });

  it('scores starters under one try and the bench under half by default', () => {
    const { projection } = projectRoles({
      ...fixture,
      starter: makeSwitches(),
      bench: makeSwitches(),
    });
    assert.deepEqual(
      [projection.starterPlayerAverage, projection.subPlayerAverage],
      [
        capped(MAX_TRIES).starterPlayerAverage,
        capped(MAX_BENCH_TRIES).subPlayerAverage,
      ],
    );
  });

  it('lifts the bench cap without touching the starter score', () => {
    const { projection } = projectRoles({
      ...fixture,
      starter: makeSwitches(),
      bench: makeSwitches({ tryCap: false }),
    });
    assert.deepEqual(
      [projection.starterPlayerAverage, projection.subPlayerAverage],
      [
        capped(MAX_TRIES).starterPlayerAverage,
        capped(undefined).subPlayerAverage,
      ],
    );
  });

  it('weighs the win bonus by its chance for one role only', () => {
    const { projection } = projectRoles({
      ...fixture,
      starter: makeSwitches(),
      bench: makeSwitches({ winChance: true }),
    });
    assert.equal(
      projection.expectedTeamPoints,
      capped(undefined).expectedTeamPoints,
    );
    assert.notEqual(
      projection.expectedBenchTeamPoints,
      projection.expectedTeamPoints,
    );
  });
});
