// Forwards and backs on a club's teamsheet bench, from the players' positions
import { matchesName } from '../statsUtil';
import { entryName, entryNumber, type Teamsheet } from '../teamsheets';

export const BENCH_SIZE = 8;
export const USUAL_BENCH_FORWARDS = 5;

const FORWARD_POSITIONS = new Set([
  'lib_pilier',
  'lib_talonneur',
  'lib_2emeligne',
  'lib_3emeligne',
]);

// For a player missing from the stats: what each number nearly always is on past
// lineups (true: forward). 20 goes either way, so it is never guessed.
const USUAL_FORWARD: Record<number, boolean> = {
  16: true,
  17: true,
  18: true,
  19: true,
  21: false,
  22: false,
  23: true,
};

export type BenchSplit = {
  forwards: number;
  backs: number;
  // shirt numbers whose kind was assumed from the number alone
  guessed: number[];
};

type BenchPlayer = {
  nom: string;
  nomcomplet: string;
  position: string;
};

// undefined unless all eight places are known: a partial count would look like
// an unusual split. "ou" alternatives count once when they share a number.
export const getBenchSplit = (
  teamsheet: Teamsheet | undefined,
  clubPlayers: BenchPlayer[],
): BenchSplit | undefined => {
  const places = new Map<string | number, Set<boolean>>();
  const guessed: number[] = [];
  for (const entry of teamsheet?.subs ?? []) {
    const name = entryName(entry);
    const found = clubPlayers.filter((p) => matchesName(p, name));
    const number = entryNumber(entry);
    const place = number ?? name;
    const kinds = places.get(place) ?? new Set<boolean>();
    if (found.length) {
      found.forEach((p) => kinds.add(FORWARD_POSITIONS.has(p.position)));
    } else {
      const usual = number === undefined ? undefined : USUAL_FORWARD[number];
      if (usual === undefined) return undefined;
      kinds.add(usual);
      guessed.push(number!);
    }
    places.set(place, kinds);
  }
  if (places.size !== BENCH_SIZE) return undefined;
  // two players who could be meant, one forward and one back
  if ([...places.values()].some((kinds) => kinds.size > 1)) return undefined;
  const forwards = [...places.values()].filter((kinds) => kinds.has(true)).length;
  return { forwards, backs: BENCH_SIZE - forwards, guessed };
};
