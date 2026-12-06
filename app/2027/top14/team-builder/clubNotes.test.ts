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
    assert.equal(missing[0].name, 'M. Main');
    assert.equal(missing[0].instead[0].name, 'S. Stand');
  });

  it('lists nothing when the usual starter plays', () => {
    const plays = { ...main, isTeamsheetStarter: true };
    assert.deepEqual(getClubNotes([plays, stand], 'Pau', true).missing, []);
  });

  it('lists nothing without a teamsheet', () => {
    assert.deepEqual(getClubNotes([main, stand], 'Pau', false).missing, []);
  });

  it('ignores a player with few starts', () => {
    const rare = { ...main, stats: { detail: starts(2) } };
    assert.deepEqual(getClubNotes([rare, stand], 'Pau', true).missing, []);
  });
});
