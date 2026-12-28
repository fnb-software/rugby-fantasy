import { estimatePoints, getBaselines, getDefaultMinutes, getForm } from './shortlist';

// The supersub checklist. Found on rounds 2-10: retest before trusting it more.
export const MIN_MARGIN = 10;
export const TOP_RATE = 20;
// of the four main checks: this many makes a valid choice
export const MIN_PASSES = 3;
export const MIN_TRIES_PER_80 = 0.25;
// below this, a try rate says nothing
export const MIN_TRY_MINUTES = 80;

export type CheckStatus = 'pass' | 'fail' | 'unknown';

export type SupersubCheck = {
  key: 'home' | 'margin' | 'rate' | 'tries' | 'backRow';
  status: CheckStatus;
  label: string;
  // the same without the name, for a table column
  value: string;
  // only settles close calls: failing it is no mark against a player
  tieBreak?: boolean;
};

export const getSupersubChecks = ({
  isHome,
  margin,
  rateRank,
  rateCount,
  triesPer80,
  minutesPlayed,
  position,
}: {
  isHome: boolean;
  margin: number | undefined;
  // among teamsheet bench players; undefined when there are none
  rateRank: number | undefined;
  rateCount: number;
  triesPer80: number;
  minutesPlayed: number;
  position: string;
}): SupersubCheck[] => {
  const status = (known: boolean, passes: boolean): CheckStatus =>
    !known ? 'unknown' : passes ? 'pass' : 'fail';
  const enoughMinutes = minutesPlayed >= MIN_TRY_MINUTES;
  return [
    {
      key: 'home',
      status: status(true, isHome),
      label: isHome ? 'Home' : 'Away',
      value: isHome ? 'Home' : 'Away',
    },
    {
      key: 'margin',
      status: status(margin !== undefined, (margin ?? 0) >= MIN_MARGIN),
      label:
        margin === undefined ? 'Margin not set' : `Margin ${signed(margin)}`,
      value: margin === undefined ? 'not set' : signed(margin),
    },
    {
      key: 'rate',
      status: status(rateRank !== undefined, (rateRank ?? 0) <= TOP_RATE),
      label:
        rateRank === undefined ? 'Rate ?' : `Rate ${rateRank}/${rateCount}`,
      value: rateRank === undefined ? '' : `${rateRank}/${rateCount}`,
    },
    {
      key: 'tries',
      status: status(enoughMinutes, triesPer80 >= MIN_TRIES_PER_80),
      label: enoughMinutes
        ? `Tries ${triesPer80.toFixed(2)}`
        : 'Tries: too few minutes',
      value: enoughMinutes ? triesPer80.toFixed(2) : '<80 min',
    },
    {
      key: 'backRow',
      status: status(true, position === 'lib_3emeligne'),
      label: 'Back row',
      value: position === 'lib_3emeligne' ? 'Yes' : 'No',
      tieBreak: true,
    },
  ];
};


export const countPasses = (checks: SupersubCheck[]): number =>
  checks.filter((check) => !check.tieBreak && check.status === 'pass').length;

export const isValidChoice = (checks: SupersubCheck[]): boolean =>
  countPasses(checks) >= MIN_PASSES;

export type SupersubOrder = 'current' | 'checklist';

// The first `count` in the chosen order, then anyone further down who passes
// a valid choice or must stay listed, so that none is lost from view
export const orderSupersubs = <
  Row extends { current: number; checks: SupersubCheck[] },
>(
  rows: Row[],
  order: SupersubOrder,
  count: number,
  keep: (row: Row) => boolean = () => false,
): Row[] => {
  const tieBreaks = (row: Row) =>
    row.checks.filter((c) => c.tieBreak && c.status === 'pass').length;
  return [...rows]
    .sort(
      (a, b) =>
        (order === 'checklist'
          ? countPasses(b.checks) - countPasses(a.checks) ||
            tieBreaks(b) - tieBreaks(a)
          : 0) || b.current - a.current,
    )
    .filter((row, i) => i < count || isValidChoice(row.checks) || keep(row));
};

// Checks any player against the bench players on the teamsheets
export const getSupersubChecker = ({
  players,
  margins,
  minutes,
}: {
  players: any[];
  margins: Record<string, number>;
  // expected minutes typed in the shortlist, by `sub:<id>`
  minutes: Record<string, number>;
}) => {
  const baselines = getBaselines(players);
  const rate = (p: any) =>
    estimatePoints({
      pointsPerMinute: getForm(p, baselines[p.position]).pointsPerMinute,
      teamPoints: p.expectedBenchTeamPoints,
      minutes:
        minutes[`sub:${p.id}`] ??
        getDefaultMinutes(p, 'sub', baselines[p.position]),
    });
  const bench = players
    .filter((p) => p.isTeamsheetSub)
    .map((p) => ({ id: p.id, estimate: rate(p) }));

  return (player: any): SupersubCheck[] => {
    const form = getForm(player, baselines[player.position]);
    const estimate = rate(player);
    return getSupersubChecks({
      isHome: player.isMatchHome,
      margin: margins[player.club],
      rateRank: bench.length
        ? 1 +
          bench.filter((b) => b.id !== player.id && b.estimate > estimate).length
        : undefined,
      rateCount: bench.length,
      triesPer80: form.triesPer80,
      minutesPlayed: form.minutes,
      position: player.position,
    });
  };
};

const signed = (margin: number) => `${margin > 0 ? '+' : ''}${margin}`;
