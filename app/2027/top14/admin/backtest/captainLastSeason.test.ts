import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTAIN_PAST_UNAVAILABLE,
  predictCaptainPastRound,
} from './captainLastSeason.js';
import { CAPTAIN_VARIANTS } from './experiments.js';
import { getSeasonInputs } from './lastSeason.js';

// two clubs' squads over five rounds
const makePlayers = () =>
  ['A', 'B'].flatMap((club, c) =>
    Array.from({ length: 23 }, (_, i) => ({
      id: c * 100 + i + 1,
      id_club: c,
      club,
      id_position: 10,
      position: 'lib_3emeligne',
      valeur: '10',
      stats: {
        detail: [1, 2, 3, 4, 5].map((numero) => ({
          numero,
          titulaire: i < 15,
          remplacant: i >= 15,
          minutes: i < 15 ? 60 : 20,
          points: String((i * numero) % 17),
          valeuravant: c ? 8 : 10,
          stats: [{ libelle: 'lib_placages', total: (i * numero) % 7 }],
        })),
      },
    })),
  );

// seven matches a round, so that two rounds fit the line-up margins
const makeInputs = () =>
  getSeasonInputs(
    makePlayers(),
    Object.fromEntries(
      [1, 2, 3, 4, 5].map((round) => [
        round,
        Array.from({ length: 7 }, () => ({
          clubdom: 'A',
          clubext: 'B',
          but_dom: 20,
          but_ext: 10,
          statut: 'lib_match_gagnant',
        })),
      ]),
    ),
  );

describe("last season's captain picks", () => {
  const { result } = predictCaptainPastRound(makeInputs(), 5);

  it('has a pick for every column the season can measure', () => {
    const unavailable = new Set(CAPTAIN_PAST_UNAVAILABLE.map((c) => c.key));
    const columns = CAPTAIN_VARIANTS.filter((v) => !unavailable.has(v.key));
    assert.deepEqual(
      Object.keys(result).sort(),
      ['all', 'best', 'current', ...columns.map((v) => `exp:${v.key}`)].sort(),
    );
    assert.ok(Object.values(result).every(Boolean));
  });

  it('leaves out wet and referee, which it cannot measure', () => {
    const reasons = CAPTAIN_PAST_UNAVAILABLE.map((c) => c.reason);
    assert.ok(reasons.includes('no saved weather'));
    assert.ok(reasons.includes('no saved referees'));
  });

  it('picks a starter', () => {
    assert.ok((result.all!.id - 1) % 100 < 15);
  });
});
