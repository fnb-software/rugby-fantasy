import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { withRest } from './rest';

const makePrediction = (isTeamsheetStarter: boolean) =>
  ({ id: 1, isTeamsheetStarter, expectedStarterPoints: 20 }) as any;

const score = (minutes: number | undefined, starter = true) =>
  withRest(
    [makePrediction(starter)],
    minutes === undefined ? {} : { 1: minutes },
  )[0]!.expectedStarterPoints;

describe('withRest', () => {
  it('takes points from a heavy load and gives them to a light one', () => {
    assert.deepEqual([score(280), score(40)], [18, 21]);
  });

  it('leaves substitutes alone', () => {
    assert.equal(score(280, false), 20);
  });

  it('changes nothing without a figure', () => {
    assert.equal(score(undefined), 20);
  });
});
