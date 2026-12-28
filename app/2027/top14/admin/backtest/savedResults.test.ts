import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BEST_COLUMN,
  type Column,
  createResultsCache,
  experimentColumn,
  getRoundStatuses,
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

const makeSquad = (club: string, rounds: number[], size = 23) =>
  Array.from({ length: size }, () => makePlayer(club, rounds));

const bothClubs = (rounds: number[]) => [
  ...makeSquad('Pau', rounds),
  ...makeSquad('Lyon', rounds),
];

const teamsheet = { starters: ['A'], subs: [] };

const makeStatuses = (
  overrides: Partial<Parameters<typeof getRoundStatuses>[0]> = {},
) =>
  getRoundStatuses({
    players: bothClubs([1, 2]),
    fixtures: { 1: [makeMatch()], 2: [makeMatch()] },
    teamsheets: {},
    bookMargins: { '1': { Pau: 3 } },
    weather: { 1: { Pau: { indoor: true } } },
    referees: { 1: { Pau: 'A Referee' } },
    ...overrides,
  });

const settled = (overrides?: Parameters<typeof makeStatuses>[0]) =>
  Object.entries(makeStatuses(overrides))
    .filter(([, status]) => !status.unsettled)
    .map(([round]) => Number(round));

describe('getRoundStatuses', () => {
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

  it('leaves out a round where a club is short of players', () => {
    const players = [
      ...makeSquad('Pau', [1, 2, 3]),
      ...makeSquad('Lyon', [2, 3]),
      ...makeSquad('Lyon', [1], 19),
    ];
    const fixtures = {
      1: [makeMatch()],
      2: [makeMatch()],
      3: [makeMatch()],
    };
    assert.equal(makeStatuses({ players, fixtures })[1].unsettled, 'players');
  });

  it('misses nothing of a round with all its inputs', () => {
    assert.deepEqual(makeStatuses()[1].missing, []);
  });

  it('misses every input a match lacks', () => {
    assert.deepEqual(makeStatuses()[2].missing, ['weather', 'referees']);
  });

  it('counts the matches with bookmaker odds', () => {
    const fixtures = {
      1: [makeMatch(), makeMatch({ clubdom: 'Lyon', clubext: 'Pau' })],
    };
    const status = makeStatuses({ fixtures })[1];
    assert.deepEqual([status.withOdds, status.matches], [1, 2]);
  });

  it('does not count a forecast as weather', () => {
    const forecast = {
      icon: '',
      label: '',
      temperature: 10,
      rain: 0,
      gusts: 0,
      isForecast: true,
    };
    const statuses = makeStatuses({ weather: { 1: { Pau: forecast } } });
    assert.deepEqual(statuses[1].missing, ['weather']);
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
    assert.equal(column.version, 2);
  });

  it('needs the weather for the wet column', () => {
    const column = experimentColumn({ key: 'wet', label: 'Wet', wet: true });
    assert.deepEqual(column.needs, ['weather']);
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

  it('keeps the score solved with more odds', () => {
    const stored = makeSaved({ rounds: { '2': { best: [1, 100, 7] } } });
    const incoming = makeSaved({ rounds: { '2': { best: [1, 50, 6] } } });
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

const makeColumn = (overrides: Partial<Column> = {}): Column => ({
  id: 'exp:new',
  version: 1,
  needs: [],
  usesOdds: false,
  ...overrides,
});

describe('createResultsCache', () => {
  const setup = (
    overrides: Partial<Parameters<typeof createResultsCache>[0]> = {},
  ) => {
    const sent: SavedResults[] = [];
    let solves = 0;
    const cache = createResultsCache({
      initial: makeSaved(),
      statuses: {
        2: { missing: [], matches: 7, withOdds: 7 },
        3: { missing: ['weather'], matches: 7, withOdds: 6 },
        4: { unsettled: 'unplayed', missing: [], matches: 7, withOdds: 7 },
      },
      send: async (results) => {
        sent.push(results);
      },
      onSaved: () => {},
      ...overrides,
    });
    const solve = async () => ({ points: ++solves, optimal: true });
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
    await run.score(2, makeColumn(), solve);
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

  it('solves a column every time while the round lacks its input', async () => {
    const { cache, sent, solve, solves } = setup();
    const run = cache.startRun();
    const wet = experimentColumn({ key: 'wet', label: 'Wet', wet: true });
    await run.score(3, wet, solve);
    await run.score(3, wet, solve);
    await run.save();
    assert.equal(solves(), 2);
    assert.equal(sent.length, 0);
  });

  it('does not save a team not proven the best', async () => {
    const { cache, sent } = setup();
    const run = cache.startRun();
    const cutOff = async () => ({ points: 7, optimal: false });
    assert.equal(await run.score(3, BEST_COLUMN, cutOff), 7);
    await run.save();
    assert.equal(sent.length, 0);
  });

  const withOdds = (count: number) =>
    makeSaved({ rounds: { '3': { 'exp:new': [1, 50, count] } } });

  it('reuses a score solved with as many odds as there are', async () => {
    const { cache, solve } = setup({ initial: withOdds(6) });
    const column = makeColumn({ usesOdds: true });
    assert.equal(await cache.startRun().score(3, column, solve), 50);
  });

  it('solves again once more matches have odds, and records how many', async () => {
    const { cache, sent, solve } = setup({ initial: withOdds(5) });
    const run = cache.startRun();
    assert.equal(await run.score(3, makeColumn({ usesOdds: true }), solve), 1);
    await run.save();
    assert.deepEqual(sent[0].rounds['3']['exp:new'], [1, 1, 6]);
  });

  it('reuses a saved score of a round it could not save now', async () => {
    const initial = makeSaved({ rounds: { '4': { best: [1, 70] } } });
    const { cache, solve } = setup({ initial });
    assert.equal(await cache.startRun().score(4, BEST_COLUMN, solve), 70);
  });

  it('writes once for a round, keeping what was saved', async () => {
    const { cache, sent, solve } = setup();
    const run = cache.startRun();
    await run.score(3, BEST_COLUMN, solve);
    await run.score(3, makeColumn(), solve);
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
