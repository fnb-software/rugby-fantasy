import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDisciplineRates } from './disciplineRates';

const makeMatch = (numero: number, penalties: number) => ({
  numero,
  minutes: 40,
  stats: [{ libelle: 'lib_penaliteconcedee', total: penalties }],
});

describe('getDisciplineRates', () => {
  it('gives the rate per 80 minutes', () => {
    const rates = getDisciplineRates([makeMatch(1, 1), makeMatch(2, 2)], 3);
    assert.equal(rates.avgPenalties, 3);
  });

  it('leaves out the round shown and later ones', () => {
    const rates = getDisciplineRates([makeMatch(1, 1), makeMatch(2, 5)], 2);
    assert.equal(rates.avgPenalties, 2);
  });

  it('is zero without minutes', () => {
    assert.equal(getDisciplineRates([], 3).avgPenalties, 0);
  });
});
