// Expected minutes typed in the shortlists, by `starter:<id>` or `sub:<id>`
export type TypedMinutes = Record<string, number>;

export const getMinutesStorageKey = (round: number): string =>
  `top14-2027:minutes:round-${round}`;

// What a score is multiplied by: individual and team points both follow the
// minutes. Untouched players are left exactly as they were.
export const getMinutesFactor = (
  typed: number | undefined,
  usual: number,
): number => (typed === undefined || usual <= 0 ? 1 : typed / usual);

// Reads what the browser kept, dropping anything that is not a match's minutes
export const parseStoredMinutes = (text: string | null): TypedMinutes => {
  try {
    const stored = JSON.parse(text ?? '{}');
    return Object.fromEntries(
      Object.entries(stored ?? {}).filter(
        (entry): entry is [string, number] =>
          /^(starter|sub):\d+$/.test(entry[0]) &&
          typeof entry[1] === 'number' &&
          entry[1] >= 0 &&
          entry[1] <= 80,
      ),
    );
  } catch {
    return {};
  }
};
