// What to know about a club before picking its players: who usually kicks, and
// which usual starters are not in the XV. Information only, no score changes.
import { getRoundPlayerOnlyPoints, getStatPointsMultiplier } from '../statsUtil';

export type NotedPlayer = {
  id: number;
  nom: string;
  club: string;
  position: string;
  isTeamsheetStarter: boolean;
  isTeamsheetSub: boolean;
  stats: { detail: any[] };
};

// A regular starter started at least this share of his club's matches so far (a
// fixed count of starts means little early on, and everyone has it late), and at
// least MIN_REGULAR_STARTS times so one early start does not count
export const REGULAR_SHARE = 0.5;
export const MIN_REGULAR_STARTS = 2;

export const getRegularStarts = (clubMatches: number): number =>
  Math.max(MIN_REGULAR_STARTS, Math.ceil(clubMatches * REGULAR_SHARE));

export type ClubNotes = {
  club: string;
  // null when no one has kicked
  kicker: {
    name: string;
    status: 'starts' | 'bench' | 'out';
    // kick points per start (conversions, penalties, drops)
    perStart: number;
    // when he does not start: who has kicked most among the starters
    standIn?: { name: string; perStart: number };
  } | null;
  // kick points the club scores in a match on average
  clubKickPerMatch: number;
  // how many of the club's regular starters are in the XV, out of all of them: the
  // rotation of the round (null without a teamsheet)
  // `starts` of the club's `matches` make a regular
  regulars: {
    count: number;
    of: number;
    starts: number;
    matches: number;
  } | null;
  // every regular starter missing from the XV, by position, with the players of
  // that position in the XV who are not regulars
  missing: {
    position: string;
    out: {
      name: string;
      starts: number;
      average: number;
      onBench: boolean;
    }[];
    instead: { name: string; starts: number; average: number }[];
  }[];
};

export const getClubNotes = (
  players: NotedPlayer[],
  club: string,
  // without a teamsheet we cannot say who is missing
  hasTeamsheet: boolean,
): ClubNotes => {
  const own = players.filter((p) => p.club === club);
  const kickPoints = (round: any) => {
    const multiplier = getStatPointsMultiplier({ isForward: false });
    return (round.stats ?? []).reduce(
      (sum: number, stat: any) =>
        ['lib_transformation', 'lib_penalite', 'lib_drop'].includes(stat.libelle)
          ? sum + multiplier(stat) * (stat.total || 0)
          : sum,
      0,
    );
  };
  const appearances = (p: NotedPlayer) =>
    p.stats.detail.filter((r) => r.titulaire || r.remplacant);
  const starts = (p: NotedPlayer) => p.stats.detail.filter((r) => r.titulaire);
  const totalKicks = (p: NotedPlayer) =>
    appearances(p).reduce((sum, r) => sum + kickPoints(r), 0);
  const kickPerStart = (p: NotedPlayer) =>
    starts(p).length
      ? starts(p).reduce((sum, r) => sum + kickPoints(r), 0) / starts(p).length
      : 0;
  const average = (p: NotedPlayer) => {
    const points = getRoundPlayerOnlyPoints(p, { maxTries: 1 });
    return starts(p).length
      ? starts(p).reduce((sum, r) => sum + points(r), 0) / starts(p).length
      : 0;
  };
  const status = (p: NotedPlayer): 'starts' | 'bench' | 'out' =>
    p.isTeamsheetStarter ? 'starts' : p.isTeamsheetSub ? 'bench' : 'out';

  const byKicks = [...own].sort((a, b) => totalKicks(b) - totalKicks(a));
  const usual = byKicks[0] && totalKicks(byKicks[0]) > 0 ? byKicks[0] : null;
  let kicker: ClubNotes['kicker'] = null;
  if (usual) {
    kicker = {
      name: usual.nom,
      status: hasTeamsheet ? status(usual) : 'starts',
      perStart: kickPerStart(usual),
    };
    if (hasTeamsheet && !usual.isTeamsheetStarter) {
      const next = byKicks.find(
        (p) => p.isTeamsheetStarter && totalKicks(p) > 0,
      );
      if (next) {
        kicker.standIn = { name: next.nom, perStart: kickPerStart(next) };
      }
    }
  }

  // matches of the club in which anyone appeared
  const rounds = new Set(
    own.flatMap((p) => appearances(p).map((r: any) => r.numero)),
  );
  const clubKickPerMatch = rounds.size
    ? own.reduce(
        (sum, p) => sum + appearances(p).reduce((s, r) => s + kickPoints(r), 0),
        0,
      ) / rounds.size
    : 0;

  const regularStarts = getRegularStarts(rounds.size);
  const missing: ClubNotes['missing'] = [];
  if (hasTeamsheet) {
    for (const position of new Set(own.map((p) => p.position))) {
      const atPosition = own.filter((p) => p.position === position);
      const usualStarters = atPosition
        .filter((p) => starts(p).length >= regularStarts)
        .sort((a, b) => starts(b).length - starts(a).length);
      const out = usualStarters.filter((p) => !p.isTeamsheetStarter);
      if (!out.length) continue;
      missing.push({
        position,
        out: out.map((p) => ({
          name: p.nom,
          starts: starts(p).length,
          average: average(p),
          onBench: p.isTeamsheetSub,
        })),
        instead: atPosition
          .filter((p) => p.isTeamsheetStarter && starts(p).length < regularStarts)
          .map((p) => ({
            name: p.nom,
            starts: starts(p).length,
            average: average(p),
          })),
      });
    }
  }
  const xv = hasTeamsheet ? own.filter((p) => p.isTeamsheetStarter) : [];
  const regulars = hasTeamsheet
    ? {
        count: xv.filter((p) => starts(p).length >= regularStarts).length,
        of: own.filter((p) => starts(p).length >= regularStarts).length,
        starts: regularStarts,
        matches: rounds.size,
      }
    : null;
  return { club, kicker, clubKickPerMatch, regulars, missing };
};
