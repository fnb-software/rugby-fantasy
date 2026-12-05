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

export type ShirtStart = {
  playerId: number;
  position: string;
  round: number;
  number: number;
  points: number;
  minutes: number;
};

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
