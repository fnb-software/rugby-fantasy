import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  describeCode,
  getKickOff,
  getMatchesToSave,
  getVenue,
  readMatchWeather,
  VENUES,
} from './weather';

const makeHourly = (overrides = {}) => ({
  time: [14, 15, 16, 17, 18, 19].map((h) => `2026-12-19T${h}:00`),
  temperature_2m: [9, 10, 11, 12, 13, 14],
  precipitation: [5, 5, 5, 1, 2, 5],
  weather_code: [95, 0, 0, 61, 0, 95],
  wind_gusts_10m: [90, 20, 30, 50, 40, 90],
  is_day: [1, 1, 1, 0, 0, 0],
  ...overrides,
});
const kickOff = new Date('2026-12-19T15:35:00.000Z');

describe('readMatchWeather', () => {
  it('takes the temperature of the hour nearest to kick-off', () => {
    assert.equal(readMatchWeather(makeHourly(), kickOff)?.temperature, 11);
  });

  it('adds the rain of the two hours of the match only', () => {
    assert.equal(readMatchWeather(makeHourly(), kickOff)?.rain, 3);
  });

  it('shows the worst weather and gusts during the match', () => {
    const weather = readMatchWeather(makeHourly(), kickOff);
    assert.deepEqual([weather?.label, weather?.gusts], ['Rain', 50]);
  });

  it('gives nothing without data for the hour', () => {
    const empty = makeHourly({ temperature_2m: [] });
    assert.equal(readMatchWeather(empty, kickOff), null);
  });
});

describe('getKickOff', () => {
  it('is unknown while the file holds midnight', () => {
    assert.equal(getKickOff('2027-01-02T00:00:00.000Z'), null);
  });
});

describe('getVenue', () => {
  it('follows a match moved to a known stadium', () => {
    const { venue } = getVenue('Racing 92', 'Stade Jean-Bouin')!;
    assert.equal(venue, VENUES['Stade français']);
  });

  it('falls back to the home ground and says so for an unknown one', () => {
    assert.deepEqual(getVenue('Pau', 'Stade Inconnu'), {
      venue: VENUES.Pau,
      unknownStadium: true,
    });
  });

  it('uses the home ground without a stadium name', () => {
    assert.equal(getVenue('Pau')?.unknownStadium, false);
  });
});

describe('getMatchesToSave', () => {
  const matches = [{ clubdom: 'Pau' }];
  const makeSaved = (isForecast: boolean) => ({
    Pau: {
      icon: '☀️',
      label: 'Clear',
      temperature: 10,
      rain: 0,
      gusts: 5,
      isForecast,
    },
  });

  it('leaves a past match that has its weather', () => {
    assert.deepEqual(getMatchesToSave(matches, makeSaved(false), false), []);
  });

  it('replaces the forecast saved before a past match', () => {
    assert.deepEqual(
      getMatchesToSave(matches, makeSaved(true), false),
      matches,
    );
  });

  it('asks for the whole current round again', () => {
    assert.deepEqual(
      getMatchesToSave(matches, makeSaved(false), true),
      matches,
    );
  });
});

describe('describeCode', () => {
  it('tells snow from rain showers', () => {
    assert.equal(describeCode(73).label, 'Snow');
    assert.equal(describeCode(80).label, 'Rain');
  });
});
