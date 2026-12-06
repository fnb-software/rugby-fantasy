// The slots of the starters, by position, as the best team above lists them. The
// solver, the game and the best teams each order their 15 differently.
const STARTER_POSITIONS = [12, 13, 12, 11, 11, 10, 10, 10, 9, 8, 7, 7, 6, 6, 5];

export const inShirtOrder = (teamIds: number[], byId: Map<number, any>): number[] => {
  const starters = teamIds.slice(0, 15);
  const used = new Set<number>();
  const ordered = STARTER_POSITIONS.map((position) => {
    const found = starters.findIndex(
      (id, i) => !used.has(i) && byId.get(id)?.id_position === position,
    );
    if (found === -1) return 0;
    used.add(found);
    return starters[found];
  });
  // anyone of an unexpected position (or an empty slot) takes a free place
  const rest = starters.filter((_, i) => !used.has(i));
  return [...ordered.map((id) => id || rest.shift() || 0), ...teamIds.slice(15)];
};
