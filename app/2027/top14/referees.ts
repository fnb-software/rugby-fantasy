// Players in these referees' matches beat the projection in 2025/26 and to round
// 11 of 2026/27 (more carries and tackles, fewer penalties). Part of the
// starters' formula (STARTER_FORMULA); the backtest also tries it on the bench.
export const HIGH_SCORING_REFEREES = ['Benoit Rousselet'];
// added to everyone in such a match
export const REFEREE_POINTS = 1.5;

// The clubs playing under one of them. Referees are keyed by home club.
export const getHighScoringClubs = (
  matches: { clubdom: string; clubext: string }[],
  referees: Record<string, string>,
): string[] =>
  matches
    .filter((m) => HIGH_SCORING_REFEREES.includes(referees[m.clubdom] ?? ''))
    .flatMap((m) => [m.clubdom, m.clubext]);

// What the admin button reads again: a round's referees are announced before it
// and can change until it is played, so the last two rounds are always read
export const getMatchesToRead = <M extends { clubdom: string }>(
  matches: M[],
  saved: Record<string, string>,
  round: number,
  currentRound: number,
): M[] =>
  round >= currentRound - 1
    ? matches
    : matches.filter((m) => !saved[m.clubdom]);
