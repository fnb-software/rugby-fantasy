import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { withBenchSplit } from './benchSplitColumn';

const makePlayer = (id: number, club: string, position: string) => ({
  id,
  club,
  position,
  nom: `P. Joueur${id}`,
  nomcomplet: `Paul Joueur${id}`,
});

// a bench of eight at `club`, the first `forwards` of them forwards
const makeBench = (club: string, first: number, forwards: number) =>
  Array.from({ length: 8 }, (_, i) =>
    makePlayer(
      first + i,
      club,
      i < forwards ? 'lib_pilier' : 'lib_34centre',
    ),
  );

const makeSheet = (bench: { nomcomplet: string }[]) => ({
  starters: [],
  subs: bench.map((p) => p.nomcomplet),
});

const usual = makeBench('Pau', 100, 5);
const heavy = makeBench('Lyon', 200, 6);
const players = [...usual, ...heavy];
const lineups = { '2': { Pau: makeSheet(usual), Lyon: makeSheet(heavy) } };

const score = (id: number, round = 2, isTeamsheetStarter = false) =>
  withBenchSplit(
    [{ id, isTeamsheetStarter, expectedSubPoints: 10 } as any],
    players,
    lineups,
    round,
  )[0]!.expectedSubPoints;

describe('withBenchSplit', () => {
  it('adds to a forward on a bench of five forwards', () => {
    assert.equal(score(100), 10.5);
  });

  it('takes from a forward on a bench of six', () => {
    assert.equal(score(200), 9.5);
  });

  it('leaves backs alone', () => {
    assert.equal(score(107), 10);
  });

  it('leaves starters alone', () => {
    assert.equal(score(100, 2, true), 10);
  });

  it('changes nothing without the lineup', () => {
    assert.equal(score(100, 3), 10);
  });
});
