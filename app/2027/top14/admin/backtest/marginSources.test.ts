import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSources,
  getPastHost,
  getSourceMargins,
  getSources,
  onSource,
  type SourceKey,
} from './marginSources';
import { REFERENCE, VARIANTS } from './experiments';
import {
  createResultsCache,
  experimentColumn,
  methodColumn,
  RESULTS_VERSION,
  type RoundStatus,
  type SavedResults,
} from './savedResults';

// enough priced players for a line-up price margin, except at D
const SQUADS: [string, number, number][] = [
  ['A', 22, 10],
  ['B', 22, 8],
  ['C', 22, 9],
  ['D', 10, 9],
];
const ROUNDS = [1, 2, 3, 4];

const players = SQUADS.flatMap(([club, size, price]) =>
  Array.from({ length: size }, () => ({
    club,
    stats: {
      detail: ROUNDS.map((numero) => ({
        numero,
        titulaire: true,
        valeuravant: price,
      })),
    },
  })),
);

const makeMatch = (
  clubdom: string,
  clubext: string,
  but_dom: number,
  but_ext: number,
) => ({ clubdom, clubext, but_dom, but_ext, statut: 'lib_match_gagnant' });

// seven A v B a round, so that two rounds fit the line-up price margins, and one
// C v D, which has none
const fixtures = Object.fromEntries(
  ROUNDS.map((round) => [
    round,
    [
      ...Array.from({ length: 7 }, () => makeMatch('A', 'B', 20, 10)),
      makeMatch('C', 'D', 12, 10),
    ],
  ]),
);

// round 4 has none
const bookMargins = {
  '1': { A: 4, C: -2 },
  '3': { A: 4, C: -2 },
};

const data = { players, fixtures, bookMargins, rounds: ROUNDS };
// what toClubMargins gives a match without a margin
const usualHomeMargin = (7 * 10 + 2) / 8;

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

describe('getSourceMargins', () => {
  const book = getSourceMargins('book', data);
  const price = getSourceMargins('price', data);
  const halfWay = getSourceMargins('halfWay', data);

  it('takes the odds by club for "Bookmakers"', () => {
    assert.deepEqual(book['3'], { A: 4, B: -4, C: -2, D: 2 });
  });

  it('takes the line-up price margins for "Line-up prices"', () => {
    near(price['3']!['A']!, 10);
    near(price['3']!['B']!, -10);
  });

  it('gives a match without one the usual home margin on "Line-up prices"', () => {
    near(price['3']!['C']!, usualHomeMargin);
    near(price['3']!['D']!, -usualHomeMargin);
  });

  it('goes half way from the odds to the line-up price margin', () => {
    near(halfWay['3']!['A']!, 7);
    near(halfWay['3']!['B']!, -7);
  });

  it('keeps the bookmaker margin half way where a match has no price one', () => {
    assert.deepEqual([halfWay['3']!['C'], halfWay['3']!['D']], [-2, 2]);
  });

  it('has no "Bookmakers" or "Half way" margins for a round without odds', () => {
    assert.deepEqual([book['4'], halfWay['4']], [undefined, undefined]);
    assert.ok(price['4']);
  });

  it('has no "Line-up prices" margins before they can be fitted', () => {
    assert.deepEqual(Object.keys(price), ['3', '4']);
  });
});

describe('getSources', () => {
  const suffixes = (ticked: SourceKey[]) =>
    getSources(ticked, data).map(({ suffix }) => suffix);

  it('leaves the titles as they are with only Bookmakers ticked', () => {
    assert.deepEqual(suffixes(['book']), ['']);
  });

  it('names the source otherwise, in one order', () => {
    assert.deepEqual(suffixes(['price']), [' (Line-up prices)']);
    assert.deepEqual(suffixes(['halfWay', 'book']), [
      ' (Bookmakers)',
      ' (Half way)',
    ]);
  });
});

describe('getPastHost', () => {
  it('is "Line-up prices" when ticked, else the first source', () => {
    assert.equal(getPastHost(getSources(['book', 'price'], data)), 'price');
    assert.equal(getPastHost(getSources(['halfWay', 'book'], data)), 'book');
  });
});

describe('onSource', () => {
  const columns = [
    experimentColumn(REFERENCE),
    ...VARIANTS.map(experimentColumn),
    methodColumn({ method: 'current' }, 0),
    methodColumn({ method: 'all' }, 3),
  ];

  it('keeps the saved ids and versions of "Bookmakers"', () => {
    for (const column of columns) {
      assert.deepEqual(onSource(column, 'book'), column);
    }
    assert.deepEqual(
      ['current', 'all', 'half'].map(
        (method) => onSource(methodColumn({ method }, 2), 'book').id,
      ),
      ['run:current:min2', 'run:all:min2', 'run:half:min2'],
    );
  });

  it('gives each source ids of its own', () => {
    const ids = (['book', 'price', 'halfWay'] as const).flatMap((source) =>
      columns.map((column) => onSource(column, source).id),
    );
    assert.equal(new Set(ids).size, ids.length);
  });

  it('uses the odds for all but "Line-up prices"', () => {
    const column = experimentColumn(REFERENCE);
    assert.deepEqual(
      (['book', 'price', 'halfWay'] as const).map(
        (source) => onSource(column, source).usesOdds,
      ),
      [true, false, true],
    );
  });
});

describe('saved scores', () => {
  const statuses: Record<number, RoundStatus> = {
    3: { missing: [], matches: 2, withOdds: 2 },
  };
  const saved: SavedResults = {
    version: RESULTS_VERSION,
    rounds: {
      3: { 'exp:reference': [1, 500, 2], 'run:all:min0': [1, 400, 2] },
    },
  };
  const solve = (points: number) => async () => ({ points, optimal: true });
  const never = async () => assert.fail('solved again');

  it('are found for "Bookmakers" without solving', async () => {
    const saving = createResultsCache({
      initial: saved,
      statuses,
      send: async () => {},
      onSaved: () => {},
    }).startRun();
    const score = (column: ReturnType<typeof experimentColumn>) =>
      saving.score(3, onSource(column, 'book'), never);
    assert.equal(await score(experimentColumn(REFERENCE)), 500);
    assert.equal(await score(methodColumn({ method: 'all' }, 0)), 400);
  });

  it('are kept apart by source, and saved once a round', async () => {
    const sent: SavedResults[] = [];
    const cache = createResultsCache({
      initial: saved,
      statuses,
      send: async (results) => void sent.push(results),
      onSaved: () => {},
    });
    const column = experimentColumn(REFERENCE);
    const saving = cache.startRun();
    await saving.score(3, onSource(column, 'price'), solve(600));
    await saving.score(3, onSource(column, 'halfWay'), solve(700));
    await saving.save();
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0]!.rounds['3'], {
      ...saved.rounds['3'],
      'exp:reference@price': [1, 600],
      'exp:reference@halfWay': [1, 700, 2],
    });

    const again = cache.startRun();
    for (const [source, points] of [
      ['book', 500],
      ['price', 600],
      ['halfWay', 700],
    ] as const) {
      assert.equal(
        await again.score(3, onSource(column, source), never),
        points,
      );
    }
    await again.save();
    assert.equal(sent.length, 1);
  });
});

describe('compareSources', () => {
  const pair = { predicted: 10, actual: 14 };
  const measured = {
    book: {
      rounds: [3, 4],
      pairs: {
        3: { 'starters:reference': [pair] },
        4: { 'starters:reference': [{ predicted: 0, actual: 100 }] },
      },
    },
    price: { rounds: [3], pairs: { 3: { 'starters:reference': [pair] } } },
  };
  const solved = [
    { round: 3, scores: { book: { reference: 400 }, price: { reference: 440 } } },
    { round: 4, scores: { book: { reference: 900 } } },
  ];
  const compared = compareSources({
    keys: ['book', 'price'],
    solved,
    measured,
    group: 'starters',
  });

  it('averages only the rounds every source has solved', () => {
    assert.deepEqual(compared.solvedRounds, [3]);
    assert.deepEqual(
      compared.figures.map(({ points }) => points),
      [400, 440],
    );
  });

  it('measures accuracy only on the rounds every source has', () => {
    assert.deepEqual(compared.measuredRounds, [3]);
    assert.deepEqual(
      compared.figures.map(({ accuracy }) => accuracy!.meanAbsError),
      [4, 4],
    );
  });

  it('has no figure while a source has no rounds', () => {
    const { figures } = compareSources({
      keys: ['book', 'halfWay'],
      solved,
      measured,
      group: 'starters',
    });
    assert.deepEqual(
      figures.map(({ points, accuracy }) => [points, accuracy]),
      [
        [null, null],
        [null, null],
      ],
    );
  });
});
