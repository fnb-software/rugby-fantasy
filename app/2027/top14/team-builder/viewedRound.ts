// The round the team builder works on: the one asked for in the URL when it has
// fixtures, else the admin's current round. The override is never stored.
export const getViewedRound = (
  requested: string | string[] | undefined,
  currentRound: number,
  roundNumbers: number[],
): number => {
  const round = Number(requested);
  return roundNumbers.includes(round) ? round : currentRound;
};
