import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH_CHANGE_GROUPS,
  BENCH_COMPARISON_STARTS,
  getBenchFormulaFigures,
  getMissingLineupRounds,
} from './benchFormulaComparison.js';
import {
  BENCH_CANDIDATE,
  BENCH_CANDIDATE_REMOVALS,
  BENCH_COLUMNS,
  BENCH_PARAMETERS,
} from './benchExperiments.js';
import type { Match, Prediction } from './backtest.js';
import type { Lineups } from './shirtNumbers.js';

// every column ranks the bench right, but "Plain", backwards
const makeRound = (round: number) => {
  const bench = (predicted: (x: number) => number) =>
    [1, 2, 3, 4, 5, 6].map(
      (x) =>
        ({
          id: x,
          expectedSubPoints: predicted(x),
          actual: x,
          isTeamsheetSub: true,
        } as Prediction),
    );
  return {
    round,
    predictions: Object.fromEntries(
      BENCH_COLUMNS.map(({ key }) => [
        key,
        bench((x) => (key === 'plain' ? 7 - x : x)),
      ]),
    ),
  };
};

describe('bench formula comparison', () => {
  it('uses rounds 4 and the candidate review round', () => {
    assert.deepEqual(BENCH_COMPARISON_STARTS, [4, 12]);
  });

  it('changes Team builder, and takes each part out of the candidate', () => {
    const [builder, candidate] = BENCH_CHANGE_GROUPS.map(({ changes }) =>
      changes.map(({ label }) => label.split(':')[0]),
    );
    const without = (count: number) => Array(count).fill('Without');
    assert.deepEqual(builder, [
      ...without(BENCH_PARAMETERS.length),
      'With',
      'With',
      'With',
    ]);
    assert.deepEqual(candidate, without(BENCH_PARAMETERS.length + 3));
  });

  it('leaves only the named part out of each candidate column', () => {
    for (const { name, column, removed } of BENCH_CANDIDATE_REMOVALS) {
      const settings: Record<string, unknown> = { ...BENCH_CANDIDATE.settings };
      const part = BENCH_PARAMETERS.find((p) => p.name === name);
      for (const key of Object.keys(part?.settings ?? removed)) {
        delete settings[key];
      }
      assert.deepEqual(column.settings, settings, name);
      assert.equal(
        column.adjust,
        name === 'Carries' ? undefined : BENCH_CANDIDATE.adjust,
        name,
      );
    }
  });

  it('measures each comparison as its first formula minus its second', () => {
    const [period] = getBenchFormulaFigures([makeRound(4)]).periods;
    assert.ok(Math.abs(period!.builderPlain!.gain! - 2) < 1e-9);
    assert.ok(Math.abs(period!.candidateBuilder!.gain!) < 1e-9);
  });

  it('gives last season one period', () => {
    const { periods } = getBenchFormulaFigures([makeRound(4)], true);
    assert.deepEqual(
      periods.map(({ from }) => from),
      [4],
    );
  });

  it('has no last-season figure for adding or removing wet or referee', () => {
    const round = makeRound(4);
    for (const key of ['wet', 'referee', 'candidate:wet', 'candidate:referee']) {
      delete round.predictions[key];
    }
    const missing = getBenchFormulaFigures([round], true).changes.flatMap(
      ({ rows }) =>
        rows.flatMap(({ key, value, reason }) =>
          value ? [] : [[key, reason]],
        ),
    );
    assert.deepEqual(missing, [
      ['wet', 'no saved weather'],
      ['referee', 'no saved referees'],
      ['candidate:wet', 'no saved weather'],
      ['candidate:referee', 'no saved referees'],
    ]);
  });
});

describe('getMissingLineupRounds', () => {
  const match = { clubdom: 'A', clubext: 'B' } as Match;
  const lineups: Lineups = {
    4: { A: { starters: [], subs: [] }, B: { starters: [], subs: [] } },
  };

  it('names the rounds with a club without a lineup', () => {
    assert.deepEqual(
      getMissingLineupRounds([4, 5], { 4: [match], 5: [match] }, lineups),
      [5],
    );
  });
});
