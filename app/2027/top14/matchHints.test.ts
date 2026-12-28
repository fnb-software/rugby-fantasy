import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getWetClubs, isWet } from './matchHints';
import type { Weather } from './weather';

const makeWeather = (rain: number): Weather => ({
  icon: '🌧️',
  label: 'Rain',
  temperature: 10,
  rain,
  gusts: 20,
  isForecast: true,
});

describe('isWet', () => {
  it('starts at 0.5 mm of rain', () => {
    assert.equal(isWet(makeWeather(0.5)), true);
    assert.equal(isWet(makeWeather(0.4)), false);
  });

  it('is never true under a roof', () => {
    assert.equal(isWet({ indoor: true }), false);
  });
});

describe('getWetClubs', () => {
  it('takes both sides of a wet match', () => {
    const matches = [
      { clubdom: 'Lyon', clubext: 'Pau' },
      { clubdom: 'Toulon', clubext: 'Vannes' },
    ];
    const weather = { Lyon: makeWeather(2), Toulon: makeWeather(0) };
    assert.deepEqual(getWetClubs(matches, weather), ['Lyon', 'Pau']);
  });
});
