import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDryCheck, getStarterChecks } from './starterChecks.js';

// a try is worth 10 points to a back
const makeGame = (numero: number, tries: number, titulaire = true) => ({
  numero,
  titulaire,
  remplacant: !titulaire,
  valeuravant: 12,
  valeurapres: 12,
  stats: [{ libelle: 'lib_essai', total: tries }],
});
const makePlayer = (games: ReturnType<typeof makeGame>[], overrides = {}) => ({
  position: 'lib_34aile',
  isMatchHome: true,
  valeur: 12,
  stats: { detail: games },
  ...overrides,
});
const statusOf = (checks: ReturnType<typeof getStarterChecks>, key: string) =>
  checks.find((c) => c.key === key)?.status;

describe('getStarterChecks', () => {
  const games = [makeGame(1, 0), makeGame(2, 0), makeGame(3, 1), makeGame(4, 1)];

  it('passes home, margin and starts when they hold', () => {
    const checks = getStarterChecks({ player: makePlayer(games), margin: 12, round: 5 });
    assert.equal(statusOf(checks, 'home'), 'pass');
    assert.equal(statusOf(checks, 'margin'), 'pass');
    assert.equal(statusOf(checks, 'starts'), 'pass');
  });

  it('fails a margin under 10 and is unknown without a margin', () => {
    const player = makePlayer(games);
    assert.equal(statusOf(getStarterChecks({ player, margin: 9, round: 5 }), 'margin'), 'fail');
    assert.equal(statusOf(getStarterChecks({ player, margin: undefined, round: 5 }), 'margin'), 'unknown');
  });

  it('passes form when the latest starts beat the average', () => {
    // 0, 0, 10, 10: the last three average 6.7 against 5
    const checks = getStarterChecks({ player: makePlayer(games), margin: 0, round: 5 });
    assert.equal(statusOf(checks, 'form'), 'pass');
  });

  it('does not judge form with fewer than 4 starts', () => {
    const checks = getStarterChecks({ player: makePlayer(games.slice(0, 3)), margin: 0, round: 5 });
    assert.equal(statusOf(checks, 'form'), 'unknown');
  });

  it('counts only the rounds before the one picked', () => {
    const checks = getStarterChecks({ player: makePlayer(games), margin: 0, round: 3 });
    assert.equal(statusOf(checks, 'starts'), 'fail');
  });

  it('passes a price of 10 or more', () => {
    const checks = getStarterChecks({ player: makePlayer(games), margin: 0, round: 5 });
    assert.equal(statusOf(checks, 'price'), 'pass');
  });
});

describe('getDryCheck', () => {
  const makeWeather = (rain: number) => ({
    icon: '',
    label: '',
    temperature: 10,
    rain,
    gusts: 0,
    isForecast: true,
  });

  it('fails a wet match and passes a dry or indoor one', () => {
    assert.equal(getDryCheck(makeWeather(2)).status, 'fail');
    assert.equal(getDryCheck(makeWeather(0)).status, 'pass');
    assert.equal(getDryCheck({ indoor: true }).status, 'pass');
  });

  it('is unknown without weather', () => {
    assert.equal(getDryCheck(undefined).status, 'unknown');
  });
});
