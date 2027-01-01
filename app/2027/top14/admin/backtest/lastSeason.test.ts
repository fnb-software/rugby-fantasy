import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSavedScores,
  getSeasonInputs,
  getColumnUnavailable,
  hasTranslatedStats,
  toLastSeasonFixtures,
  trimSnapshot,
} from './lastSeason';
import { REFERENCE, VARIANTS } from './experiments';
import { experimentColumn, RESULTS_VERSION } from './savedResults';

const variant = (key: string) => VARIANTS.find((v) => v.key === key)!;

const makeRound = (statut: string) => [
  {
    journee: {
      numero: '1',
      matchs: [
        {
          clubdom: 'A',
          clubext: 'B',
          but_dom: '20',
          but_ext: '10',
          statut,
        },
      ],
    },
  },
];

const makePlayer = (libelle: string, total = 1) => ({
  id: 1,
  id_club: 1,
  club: 'A',
  id_position: 10,
  position: 'lib_3emeligne',
  valeur: '10',
  nom: 'X. Y',
  stats: {
    detail: [
      {
        numero: 1,
        titulaire: true,
        points: '10',
        stats: [
          { libelle, total },
          { libelle: 'lib_placages', total: 2 },
          { libelle: 'lib_drop', total: 0 },
        ],
      },
    ],
  },
});

describe('toLastSeasonFixtures', () => {
  it("reads last season's results as this season's finished matches", () => {
    assert.equal(
      toLastSeasonFixtures(makeRound('Win'))[1]![0]!.statut,
      'lib_match_gagnant',
    );
  });

  it('takes any other status as still to play', () => {
    assert.equal(
      toLastSeasonFixtures(makeRound('Next match'))[1]![0]!.statut,
      'lib_match_a_venir',
    );
  });
});

describe('hasTranslatedStats', () => {
  it('accepts lib_ stat names', () => {
    assert.equal(hasTranslatedStats([makePlayer('lib_essai')]), true);
  });

  it('refuses the English names the game gave last season', () => {
    assert.equal(hasTranslatedStats([makePlayer('Try')]), false);
  });
});

describe('trimSnapshot', () => {
  it('leaves out unused fields', () => {
    const [trimmed] = trimSnapshot([
      Object.assign(makePlayer('lib_essai'), { offres_encours: [] }),
    ]);
    assert.equal('offres_encours' in trimmed!, false);
  });

  it('keeps the names the lineups are matched by', () => {
    assert.equal(trimSnapshot([makePlayer('lib_essai')])[0]!.nom, 'X. Y');
  });

  it('keeps every stat that was made', () => {
    assert.deepEqual(
      trimSnapshot([makePlayer('lib_essai')])[0]!.stats!.detail![0]!.stats,
      [
        { libelle: 'lib_essai', total: 1 },
        { libelle: 'lib_placages', total: 2 },
      ],
    );
  });
});

describe('getUnavailable', () => {
  for (const key of ['wet', 'referee', 'rest'] as const) {
    it(`has nothing to measure "${key}" with, on either side`, () => {
      // the builder's parameters are tested by their "without" column
      const names = {
        wet: 'noWet',
        referee: 'noReferee',
        rest: 'rest',
      } as const;
      assert.ok(getColumnUnavailable(variant(names[key])));
      assert.ok(getColumnUnavailable(variant(`plain:${key}`)));
    });
  }

  it('measures the team builder', () => {
    assert.equal(getColumnUnavailable(REFERENCE), undefined);
  });
});

describe('getSavedScores', () => {
  const makeSaved = (key: string, version = RESULTS_VERSION) => ({
    version,
    rounds: { 4: { [`exp:${key}`]: [1, 500, 0] as [number, number, number] } },
  });

  it('reads a saved column of a round', () => {
    assert.deepEqual(
      getSavedScores(makeSaved(REFERENCE.key), [4], [REFERENCE]),
      [{ round: 4, scores: { [REFERENCE.key]: 500 } }],
    );
  });

  it('drops scores saved by an older formula', () => {
    const saved = makeSaved(REFERENCE.key, RESULTS_VERSION - 1);
    assert.deepEqual(getSavedScores(saved, [4], [REFERENCE])[0]!.scores, {});
  });

  it('never shows a column the season cannot measure', () => {
    const wet = variant('noWet');
    const saved = makeSaved('noWet');
    saved.rounds[4][experimentColumn(wet).id] = [wet.version ?? 1, 500, 0];
    assert.deepEqual(getSavedScores(saved, [4], [wet])[0]!.scores, {});
  });
});

describe('getSeasonInputs', () => {
  // two clubs' squads over five rounds, the home side dearer
  const clubs = ['A', 'B'];
  const rounds = [1, 2, 3, 4, 5];
  const players = clubs.flatMap((club, c) =>
    Array.from({ length: 22 }, (_, i) => ({
      ...makePlayer('lib_essai'),
      id: c * 100 + i,
      club,
      stats: {
        detail: rounds.map((numero) => ({
          numero,
          titulaire: i < 15,
          remplacant: i >= 15,
          points: '10',
          valeuravant: c ? 8 : 10,
          stats: [],
        })),
      },
    })),
  );
  // seven matches a round, so that two rounds fit the line-up margins
  const fixtures = Object.fromEntries(
    rounds.map((round) => [
      round,
      Array.from({ length: 7 }, () => ({
        clubdom: 'A',
        clubext: 'B',
        but_dom: 20,
        but_ext: 10,
        statut: 'lib_match_gagnant',
      })),
    ]),
  );
  const inputs = getSeasonInputs(players, fixtures);

  it('replays from round 4', () => {
    assert.deepEqual(inputs.rounds, [4, 5]);
  });

  it('takes the margins from the line-up prices', () => {
    assert.ok(Math.abs(inputs.clubMargins['4']!['A']! - 10) < 1e-9);
  });

  it('saves the last round too, no teamsheets being to come', () => {
    assert.equal(inputs.statuses[5]!.unsettled, undefined);
  });
});
