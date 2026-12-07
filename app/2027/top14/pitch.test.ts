import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPitch } from './pitch';

describe('getPitch', () => {
  it("is the home club's ground without a stadium name", () => {
    assert.equal(getPitch('Lyon'), 'synthetic');
    assert.equal(getPitch('Toulouse'), 'grass');
  });

  it('follows the stadium when a team plays elsewhere', () => {
    assert.equal(getPitch('Racing 92', 'Stade Jean-Bouin'), 'grass');
    assert.equal(getPitch('Toulouse', 'Matmut Stadium de Gerland'), 'synthetic');
  });

  it('does not guess for a stadium it has not checked', () => {
    assert.equal(getPitch('Lyon', 'Groupama Stadium'), 'unknown');
  });
});
