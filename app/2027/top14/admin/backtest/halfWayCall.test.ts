import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getHalfWayCall } from './halfWayCall';

describe('getHalfWayCall', () => {
  it('moves the bookmaker margin half way to the line-up price margin', () => {
    assert.equal(getHalfWayCall({ book: 10, price: -4 }), 3);
  });

  it('is null without a line-up price margin', () => {
    assert.equal(getHalfWayCall({ book: 10, price: null }), null);
  });

  it('is null without a bookmaker margin', () => {
    assert.equal(getHalfWayCall({ book: null, price: -4 }), null);
  });
});
