import { matchesLineupName } from '../../../../lib/allrugby';
import { getRoundPlayerOnlyPoints } from '../../statsUtil';
import { entryName, entryNumber, type Teamsheet } from '../../teamsheets';

// round -> club -> lineup
export type Lineups = Record<string, Record<string, Teamsheet>>;

// Teamsheets saved in the app, added to the downloaded history for the clubs and
// rounds it lacks. History wins: it was read after the match.
export const mergeLineups = (history: Lineups, saved: Lineups): Lineups => {
  const merged: Lineups = { ...history };
  for (const [round, clubs] of Object.entries(saved)) {
    for (const [club, sheet] of Object.entries(clubs)) {
      // probable sheets have no numbers, so say nothing about shirts
      if (!sheet.starters.some((e) => entryNumber(e))) continue;
      if (merged[round]?.[club]) continue;
      merged[round] = { ...merged[round], [club]: sheet };
    }
  }
  return merged;
};

export type ShirtRow = {
  position: string;
  number: number;
  starts: number;
  players: number;
  // individual points per 80 minutes
  per80: number;
  // per 80 at this number minus the same players' per 80 under other numbers,
  // over players who started under more than one; null when there are none
  versusOwn: number | null;
  versusOwnStarts: number;
};

export type ShirtStart = {
  playerId: number;
  position: string;
  round: number;
  number: number;
  points: number;
  minutes: number;
};

export const getShirtNumberStats = (
  players: any[],
  lineups: Lineups,
): { rows: ShirtRow[]; unmatched: number } => {
  const { starts, unmatched } = getShirtStarts(players, lineups);
  const byPlayer = groupBy(starts, (s) => String(s.playerId));
  const startsById = new Map(byPlayer.map((list) => [list[0]!.playerId, list]));
  const elsewhere = (s: ShirtStart) =>
    startsById.get(s.playerId)!.filter((o) => o.number !== s.number);

  const rows = groupBy(starts, (s) => `${s.position}:${s.number}`).map(
    (group): ShirtRow => {
      const movers = group.filter((s) => elsewhere(s).length > 0);
      const moverMinutes = movers.reduce((sum, s) => sum + s.minutes, 0);
      return {
        position: group[0]!.position,
        number: group[0]!.number,
        starts: group.length,
        players: new Set(group.map((s) => s.playerId)).size,
        per80: per80(group),
        versusOwn: moverMinutes
          ? movers.reduce(
              (sum, s) =>
                sum + (s.points * 80 - per80(elsewhere(s)) * s.minutes),
              0,
            ) / moverMinutes
          : null,
        versusOwnStarts: movers.length,
      };
    },
  );
  rows.sort(
    (a, b) => a.position.localeCompare(b.position) || a.number - b.number,
  );
  return { rows, unmatched };
};

// --- helpers ---

// Every start whose shirt number is known from the lineups
export const getShirtStarts = (players: any[], lineups: Lineups) => {
  const starts: ShirtStart[] = [];
  let unmatched = 0;
  for (const p of players) {
    const getPoints = getRoundPlayerOnlyPoints(p);
    for (const r of p.stats?.detail ?? []) {
      const lineup = lineups[String(r.numero)]?.[p.club];
      if (!lineup || !r.titulaire || !r.minutes) continue;
      const entry = lineup.starters.find((e) =>
        matchesLineupName(p, entryName(e)),
      );
      const number = entry && entryNumber(entry);
      if (!number) {
        unmatched += 1;
        continue;
      }
      starts.push({
        playerId: p.id,
        position: p.position,
        round: r.numero,
        number,
        points: getPoints(r),
        minutes: r.minutes,
      });
    }
  }
  return { starts, unmatched };
};

const per80 = (starts: ShirtStart[]) =>
  (starts.reduce((sum, s) => sum + s.points, 0) /
    starts.reduce((sum, s) => sum + s.minutes, 0)) *
  80;

const groupBy = <T>(items: T[], key: (item: T) => string): T[][] => {
  const groups: Record<string, T[]> = {};
  for (const item of items) (groups[key(item)] ??= []).push(item);
  return Object.values(groups);
};
