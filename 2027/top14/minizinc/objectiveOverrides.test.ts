import { describe, it } from "node:test";
import assert from "node:assert/strict";
import getDzn from "./getDzn.js";
import getDznFromStats from "./getDznFromStats.js";
import {
  getPastRoundObjectiveOverrides,
  type ObjectiveOverride,
  type ObjectiveOverrides,
  type RawPlayer,
} from "../../../app/2027/top14/noTryObjective";

type PastPlayer = RawPlayer & {
  id_position: number;
  id_club: number;
  valeur: number;
  expectedStarterPoints: number;
  expectedSubPoints: number;
};

const GOLDEN_ADMIN = `Players = {'1','-1'};
  cost = [20,0];
  value = [1050,0];
  position = [12,12];
  sub = [0,1];
  squad = [1,-1];
  squadIds = [1,-1];
  lbound = [0,0];
  ubound = [4,15];
  budget = 1000;
  `;

const GOLDEN_ADMIN_COST = `Players = {'1','-1'};
  cost = [20,0];
  value = [1050,0];
  position = [12,12];
  sub = [0,1];
  squad = [1,-1];
  squadIds = [1,-1];
  lbound = [0,0];
  ubound = [4,15];
  budget = 1000;
    costNew = [25,0];
  `;

const GOLDEN_PAST = `Players = {'1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17','18'};
  cost = [10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10];
  value = [50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67];
  position = [5,6,6,7,7,8,9,10,10,10,11,11,12,12,13,10,11,12];
  sub_value = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
  squad = [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1];
  squadIds = [1];
  lbound = [0];
  ubound = [4];
  max_per_position = array1d(5..13, [2,4,4,2,2,6,4,4,2]);
  budget = -1;
  skip_increasing_for_positions = array1d(5..13, [0,0,0,0,0,0,0,0,0]);
  
  `;

const makeAdminPlayers = () => [
  {
    id: 1,
    id_position: 12,
    id_club: 1,
    valeur: 2,
    stats: {
      detail: [
        {
          numero: 1,
          points: "5.25",
          valeuravant: 2,
          valeurapres: 2.5,
          remplacant: false,
        },
      ],
    },
  },
  {
    id: 2,
    id_position: 13,
    id_club: 2,
    valeur: 3,
    stats: {
      detail: [
        {
          numero: 1,
          points: "0",
          valeuravant: 3,
          valeurapres: 3.5,
          remplacant: true,
        },
      ],
    },
  },
  { id: -1, id_position: 12, id_club: -1, valeur: 0 },
];

const PAST_POSITIONS = [
  5, 6, 6, 7, 7, 8, 9, 10, 10, 10, 11, 11, 12, 12, 13, 10, 11, 12,
];

const makePastPlayers = (): PastPlayer[] =>
  PAST_POSITIONS.map((id_position, i) => ({
    id: i + 1,
    id_position,
    id_club: 1,
    valeur: 1,
    expectedStarterPoints: 5 + i / 10,
    expectedSubPoints: 0,
  }));

const withoutLogs = <T>(fn: () => T): T => {
  const log = console.log;
  console.log = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
  }
};

const adminBase = (mode = "points") =>
  getDzn(makeAdminPlayers(), 0, 100, mode);
const adminWith = (overrides: ObjectiveOverrides | undefined, mode = "points") =>
  getDzn(makeAdminPlayers(), 0, 100, mode, overrides);
const pastBase = () =>
  withoutLogs(() =>
    getDznFromStats({
      players: makePastPlayers(),
      lockedPlayers: [],
      maxCost: undefined,
    }),
  );
const pastWith = (
  overrides: ObjectiveOverrides | undefined,
  players: PastPlayer[] = makePastPlayers(),
) =>
  withoutLogs(() =>
    getDznFromStats({
      players,
      lockedPlayers: [],
      maxCost: undefined,
      objectiveOverrides: overrides,
    }),
  );

const assignments = (dzn: string) =>
  Object.fromEntries(
    dzn.split("\n").flatMap((line) => {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) return [];
      const value = match[2].trim().replace(/;$/, "");
      return [[match[1], value]];
    }),
  );

const assertSameExcept = (
  base: string,
  experimental: string,
  allowed: string[],
) => {
  const before = assignments(base);
  const after = assignments(experimental);
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  for (const key of Object.keys(before)) {
    if (!allowed.includes(key)) {
      assert.equal(after[key], before[key], `${key} must not change`);
    }
  }
};

const array = (dzn: string, key: string): number[] => {
  const match = dzn.match(new RegExp(`^\\s*${key}\\s*=\\s*\\[([^\\]]*)\\]`, "m"));
  assert.ok(match, `missing ${key} array`);
  return match[1]
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map(Number);
};

const ids = (dzn: string): string[] =>
  dzn
    .match(/Players = \{([^}]+)\}/)![1]
    .split(",")
    .map((id) => id.trim().replace(/'/g, ""));

const fullPastOverrides = (
  players: PastPlayer[],
): Map<number, ObjectiveOverride> =>
  new Map(
    players.map((player) => [
      player.id,
      {
        value: player.expectedStarterPoints || 0,
        subValue: player.expectedSubPoints || 0,
      },
    ]),
  );

describe("objective-only DZN overrides", () => {
  it("keeps omitted and explicit undefined admin DZN byte-identical", () => {
    assert.equal(adminBase(), GOLDEN_ADMIN);
    assert.equal(adminWith(undefined), GOLDEN_ADMIN);
    assert.equal(adminBase("costProgression"), GOLDEN_ADMIN_COST);
    assert.equal(adminWith(undefined, "costProgression"), GOLDEN_ADMIN_COST);
  });

  it("keeps omitted and explicit undefined past DZN byte-identical", () => {
    assert.equal(pastBase(), GOLDEN_PAST);
    assert.equal(pastWith(undefined), GOLDEN_PAST);
  });

  it("changes only admin value in points and costProgression modes", () => {
    for (const mode of ["points", "costProgression"]) {
      const base = adminBase(mode);
      const experimental = adminWith(
        new Map([
          [1, { value: 4.26 }],
          [-1, { value: 999 }],
        ]),
        mode,
      );
      assertSameExcept(base, experimental, ["value"]);
      assert.deepEqual(array(experimental, "value"), [852, 0]);
      assert.ok(array(experimental, "value").every(Number.isInteger));
      if (mode === "costProgression") {
        assert.deepEqual(array(experimental, "costNew"), [25, 0]);
      }
    }
  });

  it("supports negative admin objectives without changing eligibility", () => {
    const dzn = adminWith(
      new Map([
        [1, -1.25],
        [2, 100],
      ]),
    );
    assert.deepEqual(ids(dzn), ["1", "-1"]);
    assert.deepEqual(array(dzn, "value"), [-250, 0]);
  });

  it("keeps a normally positive player eligible at zero experimental objective", () => {
    const dzn = adminWith(
      new Map([
        [1, 0],
        [2, 100],
      ]),
    );
    assert.deepEqual(ids(dzn), ["1", "-1"]);
    assert.deepEqual(array(dzn, "value"), [0, 0]);
  });

  it("changes only past value and sub_value, with builder rounding", () => {
    const players = makePastPlayers();
    const overrides = fullPastOverrides(players);
    overrides.set(1, { value: 4.26, subValue: 2.25 });
    overrides.set(2, { value: -2.25, subValue: -1.25 });
    const base = pastBase();
    const experimental = pastWith(overrides, players);
    assertSameExcept(base, experimental, ["value", "sub_value"]);
    assert.equal(array(experimental, "value")[0], 43);
    assert.equal(array(experimental, "value")[1], -23);
    assert.equal(array(experimental, "sub_value")[0], 23);
    assert.equal(array(experimental, "sub_value")[1], -13);
  });

  it("keeps locks, reserves, real zero-candidates, fillers, caps and budget unchanged", () => {
    const required = [5, 6, 6, 7, 7, 8, 9, 10, 10, 10, 11, 11, 12, 12, 13];
    const starters = required.map((id_position, i) => ({
      id: i + 1,
      id_position,
      id_club: 10 + i,
      valeur: 1,
      expectedStarterPoints: i === 0 ? 0 : 5,
      expectedSubPoints: 0,
    }));
    const zeroCandidates = [
      {
        id: 100,
        id_position: 10,
        id_club: 100,
        valeur: 1,
        expectedStarterPoints: 0,
        expectedSubPoints: 0,
      },
      {
        id: 101,
        id_position: 6,
        id_club: 101,
        valeur: 1,
        expectedStarterPoints: 0,
        expectedSubPoints: 0,
      },
    ];
    const reserve = {
      id: 900,
      id_position: 12,
      id_club: 900,
      valeur: 1,
      expectedStarterPoints: 5,
      expectedSubPoints: 0,
    };
    const players = [...starters, ...zeroCandidates, reserve];
    const lockedPlayers = [{ player: starters[0], index: 12 }];
    const makeDzn = (objectiveOverrides?: ObjectiveOverrides) =>
      withoutLogs(() =>
        getDznFromStats({
          players,
          lockedPlayers,
          reservePlayers: [reserve],
          maxCost: 0,
          objectiveOverrides,
        }),
      );
    const base = makeDzn();
    assert.equal(makeDzn(undefined), base);
    const overrides = fullPastOverrides(players);
    overrides.set(100, { value: -2.25, subValue: 3.25 });
    overrides.set(-1, { value: 99, subValue: 99 });
    const experimental = makeDzn(overrides);
    assertSameExcept(base, experimental, ["value", "sub_value"]);
    assert.ok(ids(base).includes("100"), "real zero-candidate must be inserted");
    assert.ok(ids(base).some((id) => id.startsWith("-")), "filler must be present");
    assert.ok(!ids(base).includes("900"), "reserve must stay excluded");
    assert.equal(array(experimental, "value")[ids(experimental).indexOf("100")], -23);
    assert.equal(array(experimental, "sub_value")[ids(experimental).indexOf("100")], 33);
    const fillerIndex = ids(experimental).findIndex((id) => id.startsWith("-"));
    assert.equal(array(experimental, "value")[fillerIndex], 0);
    assert.equal(array(experimental, "sub_value")[fillerIndex], 0);
    const missingZeroCandidate = fullPastOverrides(players);
    missingZeroCandidate.delete(100);
    assert.throws(
      () => makeDzn(missingZeroCandidate),
      /No-try objective experiment: missing objective override for real player 100/,
    );
    assert.match(experimental, /budget = 0;/);
    assert.equal(assignments(experimental).team, assignments(base).team);
  });

  it("does not let a positive override make a normally nonpositive player eligible", () => {
    const players = [
      ...makePastPlayers(),
      {
        id: 19,
        id_position: 10,
        id_club: 1,
        valeur: 1,
        expectedStarterPoints: 0,
        expectedSubPoints: 0,
      },
    ];
    const overrides = fullPastOverrides(players);
    overrides.set(1, { value: -4, subValue: 0 });
    overrides.set(19, { value: 100, subValue: 100 });
    const dzn = pastWith(overrides, players);
    assert.ok(ids(dzn).includes("1"), "normally positive player must remain eligible");
    assert.ok(!ids(dzn).includes("19"), "normally nonpositive player must stay excluded");
    assert.equal(array(dzn, "value")[ids(dzn).indexOf("1")], -40);
  });

  it("throws for a missing real override and for missing sub_value", () => {
    assert.throws(
      () => adminWith(new Map()),
      /No-try objective experiment: missing objective override for real player 1/,
    );
    assert.throws(
      () => pastWith(new Map()),
      /No-try objective experiment: missing objective override for real player 1/,
    );
    const overrides = fullPastOverrides(makePastPlayers());
    overrides.set(1, { value: 2 });
    assert.throws(
      () => pastWith(overrides),
      /No-try objective experiment: missing sub_value override for real player 1/,
    );
  });

  it("reports missing raw experiment data clearly", () => {
    const player = {
      id: 1,
      position: "lib_pilier",
      stats: { detail: [{ numero: 2, points: "4" }] },
    };
    assert.throws(
      () =>
        getPastRoundObjectiveOverrides({
          players: [player],
          predictions: [
            {
              id: 1,
              isTeamsheetStarter: true,
              isTeamsheetSub: false,
              hasTeamsheet: true,
            },
          ],
          round: 2,
        }),
      /No-try objective experiment: missing raw stat details for player 1 in round 2/,
    );
  });
});
