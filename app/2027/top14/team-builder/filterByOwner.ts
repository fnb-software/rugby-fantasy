// `owner` is the value of the owner dropdown: '' (all), '__free__', a manager
// name, or 'free__<name>' (that manager's players plus free ones).
export const filterByOwner = <
  P extends { proprietaire: { id: string | number; nom?: string } },
>(
  players: P[],
  owner: string,
): P[] => {
  if (!owner) return players;
  if (owner === '__free__') {
    return players.filter((p) => p.proprietaire.id === '');
  }
  if (owner.startsWith('free__')) {
    const name = owner.slice('free__'.length);
    return players.filter(
      (p) => p.proprietaire.id === '' || p.proprietaire.nom === name,
    );
  }
  return players.filter((p) => p.proprietaire.nom === owner);
};
