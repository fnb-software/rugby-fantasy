// Saved teams compared with the squad on screen (SavedTeamsPanel.tsx).

import { POSITIONS } from '../slots';
import { POSITION_LABELS } from '../statsUtil';
import {
  BENCH_STARTS_LABEL,
  BENCH_STARTS_SCALE_LABELS,
  FADE_LABELS,
  PRICE_WEIGHT_LABELS,
  type BuilderSwitches,
} from './builderSettings';

// everything that shapes a pick
export type PickSettings = BuilderSwitches & {
  filterByTeamsheet: boolean;
  owner: string;
  // "Count stats until"; 0 = all
  maxRound: number;
  budget: number | undefined;
  lockedIds: number[];
  excludedStarterIds: number[];
  excludedSubIds: number[];
  reserveIds: number[];
  // by `starter:<id>` / `sub:<id>`
  typedMinutes: Record<string, number>;
  // predicted margin by club
  margins: Record<string, number>;
  // by player id, only where it changes his owner: "__free__" or a manager
  bidWinners: Record<number, string>;
};

export type SquadSnapshot = {
  // slots 0-17: the reserves are not compared
  ids: (number | null)[];
  points: number;
  price: number;
  settings: PickSettings;
};

export type SavedTeam = SquadSnapshot & { round: number; number: number };

const GROUPS = [
  ...[...new Set(POSITIONS)].map((position) => ({
    label: POSITION_LABELS[position] ?? position,
    slots: POSITIONS.flatMap((p, i) => (p === position ? [i] : [])),
  })),
  { label: 'Supersub', slots: [15] },
  { label: 'Subs', slots: [16, 17] },
];

export const addSavedTeam = (
  teams: SavedTeam[],
  round: number,
  snapshot: SquadSnapshot,
): SavedTeam[] => {
  const numbers = teams.filter((t) => t.round === round).map((t) => t.number);
  return [
    ...teams,
    { ...snapshot, round, number: Math.max(0, ...numbers) + 1 },
  ];
};

// every group, in squad order, with who is in one squad's group and not the other's
export const diffSquads = (
  saved: (number | null)[],
  screen: (number | null)[],
) =>
  GROUPS.map(({ label, slots }) => {
    const inGroup = (ids: (number | null)[]) =>
      slots.flatMap((i) => (ids[i] == null ? [] : [ids[i] as number]));
    return {
      label,
      savedOnly: without(inGroup(saved), inGroup(screen)),
      screenOnly: without(inGroup(screen), inGroup(saved)),
    };
  });

// The saved players in their slots; the 21 slots' reserves stay, so a saved
// player who is now a reserve leaves his saved slot empty.
export const loadSquad = (
  screen: (number | null)[],
  saved: (number | null)[],
) => {
  const reserves = screen.slice(18);
  const leftOut = saved.filter(
    (id): id is number => id != null && reserves.includes(id),
  );
  return {
    ids: [
      ...saved.map((id) => (id != null && leftOut.includes(id) ? null : id)),
      ...reserves,
    ],
    leftOut,
  };
};

// the saved team's settings that differ from those on screen, in words
export const describeSettings = ({
  saved,
  screen,
  nameOf,
  clubs,
}: {
  saved: PickSettings;
  screen: PickSettings;
  nameOf: (id: number) => string;
  // the clubs to report margins for, each match's home side first
  clubs: [string, string][];
}): string[] => {
  const lines: string[] = [];
  for (const [key, label] of TOGGLES) {
    if (saved[key] !== screen[key]) {
      lines.push(`${label} ${saved[key] ? 'on' : 'off'}`);
    }
  }
  for (const [key, label, labels] of OVERRIDES) {
    const value = saved[key] ?? 'default';
    if (value !== (screen[key] ?? 'default')) {
      lines.push(`${label}: ${(labels as Record<string, string>)[value]}`);
    }
  }
  if (saved.matchModifier !== screen.matchModifier) {
    lines.push(
      `Match modifier (starters): ${MATCH_MODIFIERS[saved.matchModifier]}`,
    );
  }
  if (saved.owner !== screen.owner) {
    lines.push(`Owner: ${describeOwner(saved.owner)}`);
  }
  if (saved.maxRound !== screen.maxRound) {
    lines.push(
      `Count stats until: ${
        saved.maxRound ? `Round ${saved.maxRound}` : 'All'
      }`,
    );
  }
  if (saved.budget !== screen.budget) {
    lines.push(
      saved.budget === undefined ? 'No budget' : `Budget ${saved.budget}`,
    );
  }
  for (const [home, away] of clubs) {
    // no margin counts as a draw
    const club = [home, away].find(
      (c) => (saved.margins[c] ?? 0) !== (screen.margins[c] ?? 0),
    );
    if (!club) continue;
    const margin = saved.margins[club] ?? 0;
    lines.push(`${club} margin ${margin > 0 ? '+' : ''}${margin}`);
  }
  // players the saved team had in a list and the screen has not, and the reverse
  const list = (
    key: 'lockedIds' | 'excludedStarterIds' | 'excludedSubIds' | 'reserveIds',
    had: string,
    hadNot: string,
  ) => {
    const add = (label: string, ids: number[]) => {
      if (ids.length) {
        lines.push(`${label}: ${[...new Set(ids)].map(nameOf).join(', ')}`);
      }
    };
    // as sets: a player excluded twice is still just excluded
    add(
      had,
      saved[key].filter((id) => !screen[key].includes(id)),
    );
    add(
      hadNot,
      screen[key].filter((id) => !saved[key].includes(id)),
    );
  };
  list('lockedIds', 'Locked', 'Not locked');
  list('excludedStarterIds', 'Starter excluded', 'Starter not excluded');
  list('excludedSubIds', 'Sub excluded', 'Sub not excluded');
  list('reserveIds', 'Reserve', 'Not a reserve');
  for (const key of union(saved.typedMinutes, screen.typedMinutes)) {
    const minutes = saved.typedMinutes[key];
    if (minutes === screen.typedMinutes[key]) continue;
    const [role, id] = key.split(':');
    lines.push(
      `${nameOf(Number(id))} ${role === 'sub' ? 'bench' : 'start'}: ${
        minutes === undefined ? 'usual minutes' : `${minutes}'`
      }`,
    );
  }
  for (const key of union(saved.bidWinners, screen.bidWinners)) {
    const id = Number(key);
    const winner = saved.bidWinners[id];
    if (winner === screen.bidWinners[id]) continue;
    lines.push(
      `${nameOf(id)}: ${
        winner === undefined
          ? 'no bid winner'
          : winner === '__free__'
          ? 'bid set to free'
          : `bid won by ${winner}`
      }`,
    );
  }
  return lines;
};

// named as the team builder's controls are, with their group where the name
// is not enough
const TOGGLES = [
  ['filterByTeamsheet', 'Filter by teamsheet'],
  ['benchTryCap', 'Try cap (bench)'],
  ['priceShrink', 'Price pull (starters)'],
  ['slump', 'Slump (starters)'],
  ['starterThinRecords', 'Blending for thin records (starters)'],
  ['wet', 'Wet (starters)'],
  ['referee', 'Referee (starters)'],
  ['benchPrice', 'Price pull (bench)'],
  ['benchThinRecords', 'Blending for thin records (bench)'],
  ['benchStarts', BENCH_STARTS_LABEL],
] as const;

// the Promising selects; a team saved without one counts as on its default
const OVERRIDES = [
  ['priceWeightOverride', 'Price pull weight (starters)', PRICE_WEIGHT_LABELS],
  ['fadeOverride', 'Fade (starters)', FADE_LABELS],
  [
    'benchStartsOverride',
    'Bench starts scale (bench)',
    BENCH_STARTS_SCALE_LABELS,
  ],
] as const;

// a team kept in the browser may hold a modifier since removed
const MATCH_MODIFIERS: Record<string, string> = {
  off: 'Off',
  venue: 'Home and margin',
  lineup: 'Line-up price (no longer offered)',
};

const describeOwner = (owner: string) =>
  owner === ''
    ? 'All'
    : owner === '__free__'
    ? 'Free'
    : owner.startsWith('free__')
    ? `${owner.slice('free__'.length)} + free`
    : owner;

// what `from` has beyond `other`, a repeated id counted as often as it repeats
const without = (from: number[], other: number[]) => {
  const rest = [...other];
  return from.filter((id) => {
    const i = rest.indexOf(id);
    if (i === -1) return true;
    rest.splice(i, 1);
    return false;
  });
};

const union = (a: object, b: object) => [
  ...new Set([...Object.keys(a), ...Object.keys(b)]),
];
