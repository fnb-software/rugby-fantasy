import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getHintClubs, getMatchHints } from './matchHints';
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
    assert.deepEqual(getMatchHints({ indoor: true }, 'grass'), []);
  });

  it('hints at visitors on a synthetic pitch, indoors too', () => {
    const [hint] = getMatchHints({ indoor: true }, 'synthetic');
    assert.match(hint!.text, /visitors/);
  });
});

describe('getHintClubs', () => {
  const matches = [{ clubdom: 'Lyon', clubext: 'Pau' }];

  it('takes both sides of a wet match', () => {
    const clubs = getHintClubs(matches, { Lyon: makeWeather(2) }, {});
    assert.deepEqual(clubs.wet, ['Lyon', 'Pau']);
  });

  it('takes only the visitors on a synthetic pitch', () => {
    const clubs = getHintClubs(matches, {}, { Lyon: 'synthetic' });
    assert.deepEqual(clubs.syntheticVisitor, ['Pau']);
  });
});
