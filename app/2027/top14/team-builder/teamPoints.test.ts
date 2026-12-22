import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getExpectedTeamPoints } from './teamPoints.js';
import { getTeamPoints } from '../statsUtil.js';

describe('getExpectedTeamPoints', () => {
  it('is the game points at the forecast margin without a spread', () => {
    assert.equal(
      getExpectedTeamPoints({ isMatchHome: true, margin: 7 }),
      getTeamPoints({ isMatchHome: true, result: 7 }),
    );
  });

  it('is close to a certain win for a huge favourite', () => {
    const certain = getTeamPoints({ isMatchHome: false, result: 60 });
    const expected = getExpectedTeamPoints({ isMatchHome: false, margin: 60, sd: 14 });
    assert.ok(Math.abs(expected - certain) < 0.01);
  });

  it('gives an even match the middle of the win and loss steps, plus the draw', () => {
    // home: win 6, loss -2, draw 2; a margin of 0 is a coin flip with a small draw
    const expected = getExpectedTeamPoints({ isMatchHome: true, margin: 0, sd: 14 });
    assert.ok(expected > 1.5 && expected < 2.5, String(expected));
  });

  it('values a small favourite far below a sure win', () => {
    const smooth = getExpectedTeamPoints({ isMatchHome: true, margin: 3, sd: 14 });
    const sharp = getTeamPoints({ isMatchHome: true, result: 3 });
    assert.ok(smooth < sharp - 2, `${smooth} vs ${sharp}`);
  });

  it('keeps the order of the margins', () => {
    const at = (margin: number) =>
      getExpectedTeamPoints({ isMatchHome: true, margin, sd: 14 });
    assert.ok(at(-10) < at(0) && at(0) < at(10));
  });
});
