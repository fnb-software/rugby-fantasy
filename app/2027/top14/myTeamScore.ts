// What the real teams scored: the saved picks (myTeam.ts) on the points the
// players made in the user's snapshot, with the solver's weights.
import { scoreTeam } from './admin/backtest/backtest';
import { getActualAppearance } from './team-builder/actualAppearance';
import {
  getEachLeader,
  getGroups,
  isSameTeam,
  LEADER_COUNT,
  readMyTeams,
  type MyTeam,
  type MyTeams,
  type TeamSheets,
  type TopPicks,
} from './myTeam';

// A player of the snapshot, as far as scoring reads him
export type SnapshotPlayer = { id: number } & Parameters<
  typeof getActualAppearance
>[0];

type ScoreOptions = {
  withoutSupersub?: boolean;
  withoutCaptainBonus?: boolean;
};

// What the backtest's team scores compare with: neither the supersub nor the
// captain's bonus, which are judged on their own
export const COMPARABLE: ScoreOptions = {
  withoutSupersub: true,
  withoutCaptainBonus: true,
};

// Scores a team in a round: undefined when nobody in the snapshot appeared in it
export const getTeamScorer = (players: SnapshotPlayer[]) => {
  const rounds = new Map<number, ReturnType<typeof getRoundActuals>>();
  return (
    { teamIds, captainId }: MyTeam,
    round: number,
    options: ScoreOptions = {},
  ): number | undefined => {
    if (!rounds.has(round)) {
      rounds.set(round, getRoundActuals(players, round));
    }
    const predictions = rounds.get(round)!;
    if (!predictions.length) return undefined;
    const score = scoreTeam({ teamIds, captainId, predictions, ...options });
    return Math.round(score * 100) / 100;
  };
};

// The score of one person's team in each round that has stats
export const getTeamScores = (
  teams: MyTeams,
  players: SnapshotPlayer[],
  options?: ScoreOptions,
): Record<string, number> => {
  const scoreOf = getTeamScorer(players);
  return Object.fromEntries(
    Object.entries(teams).flatMap(([round, team]) => {
      const score = scoreOf(team, Number(round), options);
      return score === undefined ? [] : [[round, score]];
    }),
  );
};

// Average score, supersub and captain bonus left out, of the top LEADER_COUNT of
// the leaders' group per round
export const getLeaderPoints = (
  top: TopPicks[],
  players: SnapshotPlayer[],
  mine?: TeamSheets,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(
      getGroupScores(top, players, getGroups(top).leaders, LEADER_COUNT, mine),
    ).map(([round, points]) => [
      round,
      points.reduce((sum, p) => sum + p, 0) / points.length,
    ]),
  );

// The best team of each round among the top LEADER_COUNT of the leaders' group,
// by full score (a round without stats has none); yours is left out like in
// getLeaderPoints
export const getLeaderTeams = (
  top: TopPicks[],
  players: SnapshotPlayer[],
  mine?: TeamSheets,
): MyTeams => {
  const scoreOf = getTeamScorer(players);
  const best: Record<string, { team: MyTeam; score: number }> = {};
  for (const leader of getEachLeader(top, mine)) {
    for (const [round, team] of Object.entries(leader.teams)) {
      const score = scoreOf(team, Number(round));
      if (score !== undefined && (!best[round] || score > best[round].score)) {
        best[round] = { team, score };
      }
    }
  }
  return Object.fromEntries(
    Object.entries(best).map(([round, { team }]) => [round, team]),
  );
};

// Best score, supersub and captain bonus left out, per round among the saved top
// players of the league. Only the top of its general ranking is saved (10), so a
// better round may exist outside it. Your own team is left out (`mine`): the best
// of the others is what you compare with.
export const getLeagueBestPoints = (
  top: TopPicks[],
  players: SnapshotPlayer[],
  mine?: TeamSheets,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(
      getGroupScores(top, players, getGroups(top).league, Infinity, mine),
    ).map(([round, points]) => [round, Math.max(...points)]),
  );

// --- helpers ---

// Everyone who appeared in a round, as scoreTeam reads them
const getRoundActuals = (players: SnapshotPlayer[], round: number) =>
  players.flatMap((p) => {
    const actual = getActualAppearance(p, round);
    return actual
      ? [{ id: p.id, actual: actual.points, isTeamsheetSub: !actual.started }]
      : [];
  });

// The comparable score of each saved top player of a group, by round: the teams
// that are readable in it
const getGroupScores = (
  top: TopPicks[],
  players: SnapshotPlayer[],
  groupId: number | undefined,
  maxRank: number,
  mine?: TeamSheets,
) => {
  const scoreOf = getTeamScorer(players);
  const scores: Record<string, number[]> = {};
  for (const leader of top.filter(
    (t) =>
      t.groupId === groupId &&
      t.rank <= maxRank &&
      !(mine && isSameTeam(t.sheets, mine)),
  )) {
    for (const [round, team] of Object.entries(
      readMyTeams(leader.sheets).teams,
    )) {
      const score = scoreOf(team, Number(round), COMPARABLE);
      if (score !== undefined) (scores[round] ??= []).push(score);
    }
  }
  return scores;
};
