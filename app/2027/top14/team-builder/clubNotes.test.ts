import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getClubNotes, type NotedPlayer } from './clubNotes';

const round = (numero: number, titulaire: boolean, kicks = 0, tries = 0) => ({
  numero,
  titulaire,
  remplacant: !titulaire,
  stats: [
    { libelle: 'lib_transformation', total: kicks },
    { libelle: 'lib_essai', total: tries },
  ],
});

const makePlayer = (overrides: Partial<NotedPlayer> = {}): NotedPlayer => ({
  id: 1,
  nom: 'A. Martin',
  club: 'Pau',
  position: 'lib_talonneur',
  isTeamsheetStarter: false,
  isTeamsheetSub: false,
  stats: { detail: [] },
  ...overrides,
});

const starts = (n: number, kicks = 0) =>
  Array.from({ length: n }, (_, i) => round(i + 1, true, kicks));

describe('getClubNotes: kicker', () => {
  it('names the player with most kick points, with his status', () => {
    const kicker = makePlayer({
      nom: 'K. Kicker',
      isTeamsheetStarter: true,
      stats: { detail: starts(4, 2) },
    });
    const notes = getClubNotes([kicker, makePlayer({ id: 2 })], 'Pau', true);
    assert.equal(notes.kicker?.name, 'K. Kicker');
    assert.equal(notes.kicker?.status, 'starts');
    // two conversions a match, 2 points each
    assert.equal(notes.kicker?.perStart, 4);
  });

  it('names the starter who has kicked most when the usual kicker is out', () => {
    const usual = makePlayer({ id: 1, nom: 'K. Kicker', stats: { detail: starts(4, 2) } });
    const backup = makePlayer({
      id: 2,
      nom: 'B. Backup',
      isTeamsheetStarter: true,
      stats: { detail: starts(2, 1) },
    });
    const kicker = getClubNotes([usual, backup], 'Pau', true).kicker;
    assert.equal(kicker?.status, 'out');
    assert.equal(kicker?.standIn?.name, 'B. Backup');
  });

  it('is empty when no one has kicked', () => {
    assert.equal(getClubNotes([makePlayer()], 'Pau', true).kicker, null);
  });
});

describe('getClubNotes: missing usual starters', () => {
  const main = makePlayer({ id: 1, nom: 'M. Main', stats: { detail: starts(5) } });
  const stand = makePlayer({
    id: 2,
    nom: 'S. Stand',
    isTeamsheetStarter: true,
    stats: { detail: starts(1) },
  });

  it('lists the usual starter absent from the XV with who plays instead', () => {
    const { missing } = getClubNotes([main, stand], 'Pau', true);
    assert.equal(missing.length, 1);
    assert.equal(missing[0].out[0].name, 'M. Main');
    assert.equal(missing[0].instead[0].name, 'S. Stand');
  });

  it('lists a second regular at a position when the most used one plays', () => {
    const plays = { ...main, isTeamsheetStarter: true };
    const second = { ...main, id: 4, nom: 'T. Two', isTeamsheetSub: true };
    const { missing } = getClubNotes([plays, second], 'Pau', true);
    assert.deepEqual(
      missing[0].out.map((o) => [o.name, o.onBench]),
      [['T. Two', true]],
    );
  });

  it('does not give a regular starter as a replacement', () => {
    const other = { ...main, id: 4, isTeamsheetStarter: true };
    const { missing } = getClubNotes([main, other, stand], 'Pau', true);
    assert.deepEqual(
      missing[0].instead.map((i) => i.name),
      ['S. Stand'],
    );
  });

  it('lists nothing when the usual starter plays', () => {
    const plays = { ...main, isTeamsheetStarter: true };
    assert.deepEqual(getClubNotes([plays, stand], 'Pau', true).missing, []);
  });

  it('lists nothing without a teamsheet', () => {
    assert.deepEqual(getClubNotes([main, stand], 'Pau', false).missing, []);
  });

  it('ignores a player with few starts', () => {
    // the club has played 8 matches: 2 starts is not a regular
    const rare = { ...main, stats: { detail: starts(2) } };
    const busy = makePlayer({
      id: 3,
      position: 'lib_pilier',
      isTeamsheetStarter: true,
      stats: { detail: starts(8) },
    });
    assert.deepEqual(getClubNotes([rare, stand, busy], 'Pau', true).missing, []);
  });
});

describe('getClubNotes: regular starters', () => {
  const inXv = (id: number, nStarts: number) =>
    makePlayer({
      id,
      isTeamsheetStarter: true,
      stats: { detail: starts(nStarts) },
    });
  // the club's matches are the rounds anyone appeared in
  const longest = (matches: number) => inXv(99, matches);

  it('counts the regulars in the XV out of all the club regulars', () => {
    // 6 matches: 3 starts make a regular; the one on the bench is not in the XV
    const benched = makePlayer({ id: 5, stats: { detail: starts(5) } });
    const players = [longest(6), inXv(2, 4), inXv(3, 3), inXv(4, 2), benched];
    assert.deepEqual(getClubNotes(players, 'Pau', true).regulars, {
      count: 3,
      of: 4,
      starts: 3,
      matches: 6,
    });
  });

  it('asks for more starts as the season goes on', () => {
    const players = [longest(20), inXv(2, 10), inXv(3, 9)];
    assert.equal(getClubNotes(players, 'Pau', true).regulars?.count, 2);
  });

  it('needs at least 2 starts early in the season', () => {
    const players = [longest(2), inXv(2, 1)];
    assert.equal(getClubNotes(players, 'Pau', true).regulars?.count, 1);
  });

  it('leaves out players who are not in the XV', () => {
    const bench = makePlayer({ id: 9, stats: { detail: starts(8) } });
    const { regulars } = getClubNotes([inXv(1, 8), bench], 'Pau', true);
    assert.equal(regulars?.count, 1);
  });

  it('says nothing without a teamsheet', () => {
    assert.equal(getClubNotes([inXv(1, 5)], 'Pau', false).regulars, null);
  });
});
