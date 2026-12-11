// Marks on the supersub shortlist, information only. "Steady" is the builder's
// own first pick: it scored under 10 points in 4 of 27 rounds (2025/26 and to
// round 11 of 2026/27), fewer than the picks that chase a high floor. A "gamble"
// is a player from the builder's top GAMBLE_COUNT on a hooker's shirt (#16) or
// the second wave of forwards (#18 to #20), where the round's best bench scorers
// turned up more often. Without #16 the top 8 held one of the round's top 3
// scorers in 5 of 10 and 5 of 17 rounds, with it 6 of 10 and 8 of 17 (about 6
// players marked a round). #17, the loosehead, was the weakest shirt. Chosen after
// seeing the numbers: judge from round 12.
export const GAMBLE_NUMBERS = [16, 18, 19, 20];
export const GAMBLE_COUNT = 8;

export type SupersubMark = 'steady' | 'gamble';

// Marks by player id, from the whole teamsheet bench with the score "current"
// orders the list by. A gamble needs the shirt number, which official lineups give.
export const getSupersubMarks = (
  bench: { id: number; current: number; shirtNumber?: number | string }[],
): Map<number, SupersubMark> => {
  const ranked = [...bench].sort((a, b) => b.current - a.current);
  const marks = new Map<number, SupersubMark>();
  ranked.slice(0, GAMBLE_COUNT).forEach((p, i) => {
    const number = Number(p.shirtNumber);
    if (i === 0) marks.set(p.id, 'steady');
    else if (GAMBLE_NUMBERS.includes(number)) marks.set(p.id, 'gamble');
  });
  return marks;
};
