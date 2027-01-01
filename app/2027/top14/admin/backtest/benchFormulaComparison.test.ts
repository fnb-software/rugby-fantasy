import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH_ALL,
  BENCH_CHANGES,
  BENCH_COMPARISON_COLUMNS,
  BENCH_COMPARISON_STARTS,
  BENCH_MIN_RANGE_ROUNDS,
  BENCH_RESAMPLES,
  compareBenchFormulas,
  getBenchChange,
  getBenchComparisonRound,
  getBenchMissingRounds,
  type BenchComparisonRound,
} from './benchFormulaComparison.js';
import { BENCH_PARAMETERS, BENCH_PLAIN, BENCH_REFERENCE } from './benchExperiments.js';
import type { Match, Prediction } from './backtest.js';
import type { Lineups } from './shirtNumbers.js';

const prediction = (
  id: number,
  predicted: number,
  actual: number,
  sub = true,
) =>
  ({
    id,
    expectedSubPoints: predicted,
    actual,
    isTeamsheetSub: sub,
    isTeamsheetStarter: !sub,
  }) as Prediction;

const makeRound = (round: number): BenchComparisonRound => {
  const players = [1, 2, 3, 4, 5, 6].map((id) => ({
    reference: prediction(id, id, id),
    plain: prediction(id, 7 - id, id),
    candidate: prediction(id, id, id),
  }));
  const predictions = {
    reference: players.map((player) => player.reference),
    plain: players.map((player) => player.plain),
    candidate: players.map((player) => player.candidate),
  };
  return getBenchComparisonRound(round, predictions);
};

const makeRounds = (count: number) =>
  Array.from({ length: count }, (_, index) => makeRound(index + 4));

describe('bench formula comparison definitions', () => {
  it('uses rounds 4 and the candidate review round', () => {
    assert.deepEqual(BENCH_COMPARISON_STARTS, [4, 12]);
  });

  it('uses whole-round 5000-resample ranges from five rounds', () => {
    assert.equal(BENCH_RESAMPLES, 5000);
    assert.equal(BENCH_MIN_RANGE_ROUNDS, 5);
  });

  it('has each builder removal and each candidate addition once', () => {
    assert.equal(BENCH_CHANGES.length, BENCH_PARAMETERS.length + 3);
    assert.equal(
      BENCH_CHANGES.filter(({ removal }) => removal).length,
      BENCH_PARAMETERS.length,
    );
    assert.deepEqual(
      BENCH_CHANGES.filter(({ removal }) => !removal).map(
        ({ column }) => column.key,
      ),
      ['carries', 'wet', 'referee'],
    );
  });

  it('does not invent a no-op price-pull Plain column', () => {
    assert.equal(
      BENCH_COMPARISON_COLUMNS.some(({ key }) => key === 'plain:price'),
      false,
    );
    assert.deepEqual(BENCH_PLAIN.settings, { price: true });
    assert.equal(BENCH_REFERENCE.key, 'reference');
  });
});

describe('compareBenchFormulas', () => {
  it('measures left minus right on all bench players', () => {
    const comparison = compareBenchFormulas(
      makeRounds(5),
      BENCH_REFERENCE.key,
      BENCH_PLAIN.key,
    )!;
    assert.ok(Math.abs(comparison.gain! - 2) < 1e-9);
    assert.equal(comparison.rounds.length, 5);
    assert.ok(comparison.ranges);
    assert.ok(comparison.ranges!.wide.low <= comparison.ranges!.low);
  });

  it('has no range under five rounds', () => {
    assert.equal(
      compareBenchFormulas(
        makeRounds(4),
        BENCH_REFERENCE.key,
        BENCH_PLAIN.key,
      )!.ranges,
      null,
    );
  });

  it('gives nothing without a comparable round', () => {
    assert.equal(
      compareBenchFormulas([], BENCH_REFERENCE.key, BENCH_PLAIN.key),
      null,
    );
  });

  it('does not compare a column with a different bench population', () => {
    const round = makeRound(4);
    const predictions = {
      reference: [prediction(1, 1, 1), prediction(2, 2, 2)],
      plain: [prediction(1, 1, 1)],
    };
    const compared = getBenchComparisonRound(4, predictions);
    assert.deepEqual(compared.pairs.plain, []);
    assert.equal(
      compareBenchFormulas([compared], 'reference', 'plain'),
      null,
    );
    assert.equal(round.round, 4);
  });
});

describe('getBenchChange', () => {
  it('measures a change against Team builder without resampling', () => {
    const change = getBenchChange(makeRounds(2), BENCH_PLAIN.key)!;
    assert.ok(Math.abs(change.gain! + 2) < 1e-9);
    assert.equal(change.rounds, 2);
  });

  it('is unavailable for a column absent from the season', () => {
    assert.equal(getBenchChange(makeRounds(2), 'wet'), null);
  });
});

describe('getBenchMissingRounds', () => {
  const status = (missing: ('weather' | 'referees')[]) => ({
    missing,
    matches: 1,
    withOdds: 1,
  });
  const match: Match = {
    clubdom: 'A',
    clubext: 'B',
    but_dom: 20,
    but_ext: 10,
    statut: 'lib_match_gagnant',
  };
  const fixtures: Record<number, Match[]> = { 4: [match], 5: [match] };
  const lineups: Lineups = {
    4: {
      A: { starters: [], subs: [] },
      B: { starters: [], subs: [] },
    },
  };

  it('names missing weather, referees and lineups', () => {
    assert.deepEqual(
      getBenchMissingRounds(
        [4, 5],
        { 4: status(['weather']), 5: status(['referees']) },
        fixtures,
        lineups,
      ),
      { weather: [4], referees: [5], lineups: [5] },
    );
  });

  it('uses the all-bench group without a shirt filter', () => {
    assert.deepEqual(BENCH_ALL, {
      key: 'bench',
      label: 'All bench players',
      role: 'sub',
    });
  });
});
