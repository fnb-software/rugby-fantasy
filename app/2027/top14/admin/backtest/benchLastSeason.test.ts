import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBenchUnavailable,
  isBenchPastColumn,
  predictBenchSeason,
} from './benchLastSeason.js';
import {
  BENCH_CANDIDATE,
  BENCH_CANDIDATE_REMOVALS,
  BENCH_COLUMNS,
  predictBench,
} from './benchExperiments.js';
import { getSeasonInputs } from './lastSeason.js';

// two clubs' squads over five rounds, the home side dearer
const makePlayers = () =>
  ['A', 'B'].flatMap((club, c) =>
    Array.from({ length: 23 }, (_, i) => ({
      id: c * 100 + i + 1,
      id_club: c,
      club,
      nom: `P${c}-${i}`,
      nomcomplet: `P${c}-${i}`,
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
const fixtures = Object.fromEntries(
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
);

const inputs = getSeasonInputs(makePlayers(), fixtures);
const season = predictBenchSeason(inputs);
const UNSUPPORTED = ['wet', 'referee'].flatMap((key) => [
  key,
  `plain:${key}`,
]);

describe('predictBenchSeason', () => {
  it('replays the season\'s own rounds only', () => {
    assert.deepEqual(
      season.map((r) => r.round),
      inputs.rounds,
    );
  });

  it('leaves out, picks included, what the season cannot measure', () => {
    for (const { predictions, picks } of season) {
      for (const key of UNSUPPORTED) {
        assert.ok(getBenchUnavailable(key), key);
        assert.equal(key in predictions, false, key);
        assert.equal(key in picks, false, key);
      }
    }
  });

  it('predicts every column the season can replay', () => {
    assert.deepEqual(
      Object.keys(season[0]!.predictions).sort(),
      BENCH_COLUMNS.map(({ key }) => key)
        .filter(isBenchPastColumn)
        .sort(),
    );
  });

  it('replays the overall candidate with wet and referee explicitly absent', () => {
    assert.ok(getBenchUnavailable(BENCH_CANDIDATE.key));
    assert.equal(isBenchPastColumn(BENCH_CANDIDATE.key), true);
    for (const round of season) {
      assert.deepEqual(
        round.predictions[BENCH_CANDIDATE.key],
        round.predictions.carries,
      );
    }
  });

  it('replays the candidate without a part, but not without wet or referee', () => {
    for (const key of ['price', 'tries', 'thin', 'starts', 'carries']) {
      assert.equal(isBenchPastColumn(`candidate:${key}`), true, key);
    }
    assert.equal(isBenchPastColumn('candidate:wet'), false);
    assert.equal(isBenchPastColumn('candidate:referee'), false);
  });

  it('retains candidate-removal predictions but not their unused picks', () => {
    for (const round of season) {
      for (const { column } of BENCH_CANDIDATE_REMOVALS) {
        const key = column.key;
        if (!isBenchPastColumn(key)) continue;
        assert.ok(round.predictions[key], key);
        assert.equal(key in round.picks, false, key);
      }
      for (const key of Object.keys(round.predictions)) {
        assert.equal(key in round.picks, !key.startsWith('candidate:'), key);
      }
    }
  });

  it('uses the line-up price margins', () => {
    const [first] = season;
    assert.deepEqual(
      first!.predictions.reference,
      predictBench({
        players: inputs.players,
        fixtures,
        round: first!.round,
        margins: inputs.clubMargins[String(first!.round)]!,
        lineups: {},
      }).reference,
    );
  });
});
