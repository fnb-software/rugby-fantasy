import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSavedTeam,
  describeSettings,
  diffSquads,
  loadSquad,
  type PickSettings,
  type SquadSnapshot,
} from './compareTeams';

// ids 1-15 starters, 16 supersub, 17-18 subs
const makeIds = (overrides: Record<number, number | null> = {}) =>
  Array.from({ length: 18 }, (_, i): number | null =>
    i in overrides ? overrides[i] : i + 1,
  );

const makeSettings = (
  overrides: Partial<PickSettings> = {},
): PickSettings => ({
  filterByTeamsheet: true,
  matchModifier: 'venue',
  benchTryCap: true,
  priceShrink: true,
  slump: true,
  starterThinRecords: true,
  wet: true,
  referee: true,
  priceWeightOverride: 'default',
  fadeOverride: 'default',
  benchPrice: true,
  benchThinRecords: true,
  benchStarts: true,
  benchStartsOverride: 'default',
  owner: '',
  maxRound: 0,
  budget: undefined,
  lockedIds: [],
  excludedStarterIds: [],
  excludedSubIds: [],
  reserveIds: [],
  typedMinutes: {},
  margins: {},
  bidWinners: {},
  ...overrides,
});

const describeChange = (
  saved: Partial<PickSettings>,
  screen: Partial<PickSettings> = {},
) =>
  describeSettings({
    saved: makeSettings(saved),
    screen: makeSettings(screen),
    nameOf: (id) => `P${id}`,
    clubs: [['UBB', 'TLS']],
  });

const differing = (saved: (number | null)[], screen: (number | null)[]) =>
  diffSquads(saved, screen).filter(
    (g) => g.savedOnly.length || g.screenOnly.length,
  );

describe('diffSquads', () => {
  it('ignores a swap between the two wings', () => {
    assert.deepEqual(differing(makeIds({ 1: 5, 4: 2 }), makeIds()), []);
  });

  it('ignores a swap between the two subs', () => {
    assert.deepEqual(differing(makeIds({ 16: 18, 17: 17 }), makeIds()), []);
  });

  it('says who is only in the saved team and who only on screen', () => {
    assert.deepEqual(differing(makeIds({ 1: 99 }), makeIds()), [
      { label: 'Wing', savedOnly: [99], screenOnly: [2] },
    ]);
  });

  it('counts a move from starter to supersub as a difference', () => {
    assert.deepEqual(differing(makeIds({ 0: 16, 15: 1 }), makeIds()), [
      { label: 'Fullback', savedOnly: [16], screenOnly: [1] },
      { label: 'Supersub', savedOnly: [1], screenOnly: [16] },
    ]);
  });

  it('shows the player of a slot left empty on screen', () => {
    assert.deepEqual(differing(makeIds(), makeIds({ 15: null })), [
      { label: 'Supersub', savedOnly: [16], screenOnly: [] },
    ]);
  });

  it('has one group for each fantasy starter position, supersub and subs', () => {
    assert.equal(diffSquads(makeIds(), makeIds()).length, 11);
  });
});

describe('loadSquad', () => {
  const screen = [...Array(18).fill(null), 40, 41, null];

  it('puts the saved players in their slots and keeps the reserves', () => {
    assert.deepEqual(loadSquad(screen, makeIds()).ids, [
      ...makeIds(),
      40,
      41,
      null,
    ]);
  });

  it('keeps a current reserve out of the saved slot', () => {
    const { ids, leftOut } = loadSquad(screen, makeIds({ 3: 40 }));
    assert.deepEqual(
      [ids[3], ids.filter((id) => id === 40).length, leftOut],
      [null, 1, [40]],
    );
  });
});

describe('describeSettings', () => {
  it('says nothing when the settings are the same', () => {
    assert.deepEqual(describeChange({}), []);
  });

  it("gives the saved team's value of a switch", () => {
    assert.deepEqual(describeChange({}, { benchStarts: false }), [
      'Bench starts on',
    ]);
  });

  it('describes a saved Starts by minutes choice', () => {
    assert.deepEqual(describeChange({ benchStartsOverride: 'minutes' }), [
      'Bench starts scale (bench): Starts by minutes',
    ]);
  });

  it('describes a saved Use default choice', () => {
    assert.deepEqual(describeChange({}, { benchStartsOverride: 'minutes' }), [
      'Bench starts scale (bench): Use default',
    ]);
  });

  it('keeps the Bench starts master comparison beside the scale', () => {
    assert.deepEqual(
      describeChange({ benchStarts: false, benchStartsOverride: 'minutes' }),
      ['Bench starts off', 'Bench starts scale (bench): Starts by minutes'],
    );
  });

  it("describes the saved starters' Promising choices", () => {
    assert.deepEqual(
      describeChange({ priceWeightOverride: 'heavy', fadeOverride: 'plateau' }),
      [
        'Price pull weight (starters): Weight 8',
        'Fade (starters): Last 3 flat, then halving',
      ],
    );
  });

  it('counts a team saved without the Promising settings as on default', () => {
    const older = {
      priceWeightOverride: undefined,
      fadeOverride: undefined,
      benchStartsOverride: undefined,
    } as unknown as Partial<PickSettings>;
    assert.deepEqual(describeChange(older), []);
    assert.deepEqual(describeChange(older, { fadeOverride: 'slow' }), [
      'Fade (starters): Use default',
    ]);
  });

  it('tells a bench switch from the starters one', () => {
    assert.deepEqual(describeChange({}, { benchPrice: false }), [
      'Price pull (bench) on',
    ]);
  });

  it('names a margin by the home club, once a match', () => {
    assert.deepEqual(describeChange({ margins: { UBB: 3, TLS: -3 } }), [
      'UBB margin +3',
    ]);
  });

  it('counts a missing margin as a draw', () => {
    assert.deepEqual(describeChange({ margins: { UBB: 0, TLS: 0 } }), []);
  });

  it('names players listed on one side only', () => {
    assert.deepEqual(
      describeChange({ lockedIds: [1, 2] }, { lockedIds: [2, 3] }),
      ['Locked: P1', 'Not locked: P3'],
    );
  });

  it('ignores the order of a list', () => {
    assert.deepEqual(
      describeChange({ reserveIds: [1, 2] }, { reserveIds: [2, 1] }),
      [],
    );
  });

  it('ignores a player excluded twice', () => {
    assert.deepEqual(
      describeChange(
        { excludedStarterIds: [1], excludedSubIds: [2, 2] },
        { excludedStarterIds: [1, 1], excludedSubIds: [2] },
      ),
      [],
    );
  });

  it('describes typed minutes by player and role', () => {
    assert.deepEqual(
      describeChange(
        { typedMinutes: { 'sub:4': 30 } },
        { typedMinutes: { 'starter:5': 60 } },
      ),
      ["P4 bench: 30'", 'P5 start: usual minutes'],
    );
  });

  it('describes the remaining settings', () => {
    assert.deepEqual(
      describeChange({
        matchModifier: 'off',
        owner: 'free__Bob',
        maxRound: 4,
        budget: 120,
        excludedStarterIds: [8],
        excludedSubIds: [9],
        bidWinners: { 6: '__free__' },
      }),
      [
        'Match modifier (starters): Off',
        'Owner: Bob + free',
        'Count stats until: Round 4',
        'Budget 120',
        'Starter excluded: P8',
        'Sub excluded: P9',
        'P6: bid set to free',
      ],
    );
  });
});

describe('a team saved with a removed match modifier', () => {
  it('is described by name', () => {
    // as read from the browser, whatever today's type says
    const matchModifier = 'lineup' as PickSettings['matchModifier'];
    assert.deepEqual(describeChange({ matchModifier }), [
      'Match modifier (starters): Line-up price (no longer offered)',
    ]);
  });
});

describe('addSavedTeam', () => {
  const snapshot: SquadSnapshot = {
    ids: makeIds(),
    points: 600,
    price: 120,
    settings: makeSettings(),
  };

  it('numbers teams within their round', () => {
    const teams = [3, 3, 4].reduce(
      (all, round) => addSavedTeam(all, round, snapshot),
      [] as ReturnType<typeof addSavedTeam>,
    );
    assert.deepEqual(
      teams.map((t) => [t.round, t.number]),
      [
        [3, 1],
        [3, 2],
        [4, 1],
      ],
    );
  });
});
