import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMatchHints, getWetClubs } from './matchHints';
import type { Weather } from './weather';

const makeWeather = (rain: number): Weather => ({
  icon: '🌧️',
  label: 'Rain',
  temperature: 10,
  rain,
  gusts: 20,
  isForecast: true,
});

describe('getMatchHints', () => {
  it('warns from 0.5 mm of rain', () => {
    assert.equal(getMatchHints(makeWeather(0.5)).length, 1);
    assert.equal(getMatchHints(makeWeather(0.4)).length, 0);
  });

  it('says nothing about rain under a roof', () => {
    assert.deepEqual(getMatchHints({ indoor: true }), []);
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
