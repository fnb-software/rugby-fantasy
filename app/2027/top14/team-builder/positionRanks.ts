// Where each starter stands among the others of his position on the teamsheets,
// by expected starter points. The bench is not ranked: it only matters for the
// supersub, which has its own checklist.
import { POSITIONS } from '../slots';

type Ranked = {
  id: number;
  position: string;
  isTeamsheetStarter: boolean;
  expectedStarterPoints: number;
};

export type PositionRank = { rank: number; of: number };

// Slots of each position in the 15, so how many of them a team needs
export const getSlotCount = (position: string): number =>
  POSITIONS.filter((p) => p === position).length;

// 5 for one slot, 8 for two, 10 for three
export const getShortlistSize = (slots: number): number =>
  slots <= 1 ? 5 : slots === 2 ? 8 : 10;

// The positions in the order of the formation, once each
export const POSITION_ORDER = [...new Set(POSITIONS)];

// Ties share the lower rank number, so equal scores don't pretend to be ordered
export const getPositionRanks = (
  players: Ranked[],
): Map<number, PositionRank> => {
  const ranks = new Map<number, PositionRank>();
  for (const position of POSITION_ORDER) {
    const starters = players.filter(
      (p) => p.position === position && p.isTeamsheetStarter,
    );
    for (const p of starters) {
      ranks.set(p.id, {
        rank:
          starters.filter(
            (q) => q.expectedStarterPoints > p.expectedStarterPoints,
          ).length + 1,
        of: starters.length,
      });
    }
  }
  return ranks;
};

// The best starters of a position: the shortlist for its slots
export const getPositionShortlist = <T extends Ranked>(
  players: T[],
  position: string,
): T[] =>
  players
    .filter((p) => p.position === position && p.isTeamsheetStarter)
    .sort((a, b) => b.expectedStarterPoints - a.expectedStarterPoints)
    .slice(0, getShortlistSize(getSlotCount(position)));
