import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BEST_COLUMN,
  createResultsCache,
  experimentColumn,
  getSettledRounds,
  mergeSavedResults,
  methodColumn,
  parseSavedResults,
  RESULTS_VERSION,
  type SavedResults,
} from './savedResults';

const makeSaved = (overrides: Partial<SavedResults> = {}): SavedResults => ({
  version: RESULTS_VERSION,
  rounds: { '2': { best: [1, 100] } },
  ...overrides,
});

const makeMatch = (overrides: object = {}) => ({
  clubdom: 'Pau',
  clubext: 'Lyon',
  but_dom: 20,
  but_ext: 10,
  statut: 'lib_match_gagnant',
  ...overrides,
});

const makePlayer = (club: string, rounds: number[]) => ({
  club,
  stats: { detail: rounds.map((numero) => ({ numero, titulaire: true })) },
});

const bothClubs = (rounds: number[]) => [
  makePlayer('Pau', rounds),
  makePlayer('Lyon', rounds),
];

const teamsheet = { starters: ['A'], subs: [] };

describe('getSettledRounds', () => {
  const settled = (
    overrides: Partial<Parameters<typeof getSettledRounds>[0]> = {},
  ) =>
    getSettledRounds({
      players: bothClubs([1, 2]),
      fixtures: { 1: [makeMatch()], 2: [makeMatch()] },
      teamsheets: {},
      ...overrides,
    });

  it('leaves out the last played round without next teamsheets', () => {
    assert.deepEqual(settled(), [1]);
  });

  it('keeps it once the next round has teamsheets', () => {
    assert.deepEqual(settled({ teamsheets: { '3': { Pau: teamsheet } } }), [
      1, 2,
    ]);
  });

  it('does not count an empty teamsheet', () => {
    const teamsheets = { '3': { Pau: { starters: [], subs: [] } } };
    assert.deepEqual(settled({ teamsheets }), [1]);
  });

  it('leaves out a round with a match still to play', () => {
    const unplayed = makeMatch({ statut: 'lib_match_a_venir' });
    const fixtures = { 1: [makeMatch(), unplayed], 2: [makeMatch()] };
    assert.deepEqual(settled({ fixtures }), []);
  });

  it('leaves out a round the player snapshot lacks a club of', () => {
    const players = [makePlayer('Pau', [1, 2, 3]), makePlayer('Lyon', [2, 3])];
    const fixtures = {
      1: [makeMatch()],
      2: [makeMatch()],
      3: [makeMatch()],
    };
    assert.deepEqual(settled({ players, fixtures }), [2]);
  });
});

describe('methodColumn', () => {
  it('saves each min appearances value on its own', () => {
    const all = { method: 'all' };
    assert.notEqual(methodColumn(all, 0).id, methodColumn(all, 3).id);
  });
});

describe('experimentColumn', () => {
  it("takes the experiment's own version", () => {
    const column = experimentColumn({ key: 'wet', label: 'Wet', version: 2 });
    assert.deepEqual(column, { id: 'exp:wet', version: 2 });
  });
});

describe('mergeSavedResults', () => {
  it('keeps the rounds and columns of both', () => {
    const incoming = makeSaved({
      rounds: { '2': { 'exp:wet': [1, 90] }, '3': { best: [1, 80] } },
    });
    assert.deepEqual(mergeSavedResults(makeSaved(), incoming)?.rounds, {
      '2': { best: [1, 100], 'exp:wet': [1, 90] },
      '3': { best: [1, 80] },
    });
  });

  it('keeps the newer version of a column', () => {
    const stored = makeSaved({ rounds: { '2': { best: [2, 100] } } });
    const incoming = makeSaved({ rounds: { '2': { best: [1, 50] } } });
    assert.deepEqual(mergeSavedResults(stored, incoming), stored);
  });

  it('drops stored results of an older version', () => {
    const incoming = makeSaved({ version: 2, rounds: {} });
    assert.deepEqual(
      mergeSavedResults(makeSaved({ version: 1 }), incoming),
      incoming,
    );
  });

  it('writes nothing over results of a newer version', () => {
    const stored = makeSaved({ version: 2 });
    assert.equal(mergeSavedResults(stored, makeSaved({ version: 1 })), null);
  });
});

describe('parseSavedResults', () => {
  it('accepts saved results', () => {
    assert.deepEqual(parseSavedResults(makeSaved()), makeSaved());
  });

  it('refuses a score that is not a number', () => {
    const bad = makeSaved({ rounds: { '2': { best: [1, null as unknown as number] } } });
    assert.equal(parseSavedResults(bad), null);
  });
});

describe('createResultsCache', () => {
  const setup = (
    overrides: Partial<Parameters<typeof createResultsCache>[0]> = {},
  ) => {
    const sent: SavedResults[] = [];
    let solves = 0;
    const cache = createResultsCache({
      initial: makeSaved(),
      settledRounds: [2, 3],
      send: async (results) => {
        sent.push(results);
      },
      onSaved: () => {},
      ...overrides,
    });
    const solve = async () => ++solves;
    return { cache, sent, solve, solves: () => solves };
  };

  it('reuses a saved score', async () => {
    const { cache, solve, solves } = setup();
    assert.equal(await cache.startRun().score(2, BEST_COLUMN, solve), 100);
    assert.equal(solves(), 0);
  });

  it('solves only the missing column', async () => {
    const { cache, solve, solves } = setup();
    const run = cache.startRun();
    await run.score(2, BEST_COLUMN, solve);
    await run.score(2, { id: 'exp:new', version: 1 }, solve);
    assert.equal(solves(), 1);
  });

  it('solves a column whose version was bumped', async () => {
    const { cache, solve } = setup();
    const bumped = { ...BEST_COLUMN, version: 2 };
    assert.equal(await cache.startRun().score(2, bumped, solve), 1);
  });

  it('ignores results of another version', async () => {
    const initial = makeSaved({ version: RESULTS_VERSION - 1 });
    const { cache, solve } = setup({ initial });
    assert.equal(await cache.startRun().score(2, BEST_COLUMN, solve), 1);
  });

  it('solves an unsettled round every time and saves nothing', async () => {
    const { cache, sent, solve, solves } = setup();
    const run = cache.startRun();
    await run.score(4, BEST_COLUMN, solve);
    await run.score(4, BEST_COLUMN, solve);
    await run.save();
    assert.equal(solves(), 2);
    assert.equal(sent.length, 0);
  });

  it('writes once for a round, keeping what was saved', async () => {
    const { cache, sent, solve } = setup();
    const run = cache.startRun();
    await run.score(3, BEST_COLUMN, solve);
    await run.score(3, { id: 'exp:wet', version: 1 }, solve);
    await run.save();
    await run.save();
    assert.equal(sent.length, 1);
    assert.deepEqual(Object.keys(sent[0].rounds), ['2', '3']);
  });

  it('tries no more in a run whose save failed, and again in the next', async () => {
    let tries = 0;
    const { cache, solve } = setup({
      send: async () => {
        tries++;
        throw new Error('blocked');
      },
    });
    const run = cache.startRun();
    await run.score(3, BEST_COLUMN, solve);
    await run.save();
    await run.save();
    assert.equal(tries, 1);
    await cache.startRun().save();
    assert.equal(tries, 2);
  });
});
