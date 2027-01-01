import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMarginCalls, type MarginCall } from './margins';
import { getHalfWayCall } from './halfWayCall';
import { getMarginCoverage, type MarginSource } from './marginCoverage';

type TestCall = MarginCall & { id: number };
const match = (home: string, away: string, score: [number, number]) => ({
  clubdom: home,
  clubext: away,
  but_dom: score[0],
  but_ext: score[1],
  statut: 'lib_match_gagnant',
});

// One played fixture per round makes the round the fixture's test id.
const calls: TestCall[] = getMarginCalls(
  {
    1: [match('A', 'B', [20, 0])],
    2: [match('C', 'D', [10, 0])],
    3: [match('E', 'F', [5, 0])],
    4: [match('G', 'H', [0, 10])],
  },
  { 1: { A: 4 }, 4: { G: 2 } },
  { 1: { A: 6 }, 2: { C: -2 }, 3: { E: 4 } },
  { 1: { A: 2 }, 3: { E: -4 } },
).map((call) => ({ ...call, id: call.round }));

const you: MarginSource = { label: 'You', margin: (call) => call.yours, manual: true };
const book: MarginSource = { label: 'Bookmakers', margin: (call) => call.book };
const price: MarginSource = { label: 'Line-up prices', margin: (call) => call.price };
const halfWay: MarginSource = { label: 'Half way', margin: getHalfWayCall };
const usual: MarginSource = {
  label: 'Usual home margin',
  margin: (call) => call.homeAverage,
};
// Half way constrains Big margins too, although it has no Big margins row.
const sources = [you, book, price, halfWay, usual];
const ticked = getMarginCoverage(calls, sources, true);
const unticked = getMarginCoverage(calls, sources, false);
const ids = (calls: TestCall[]) => calls.map((call) => call.id);

describe('getMarginCoverage', () => {
  it('uses B intersect P for Bookmakers, prices and Half way, including yours=null', () => {
    assert.equal(calls.find((call) => call.id === 3)?.yours, null);
    assert.deepEqual(
      [book, price, halfWay].map((source) => ids(ticked.covered(source))),
      [[1, 3], [1, 3], [1, 3]],
    );
  });

  it('keeps You on its own coverage in both tables and Every home side on the automatic shared set', () => {
    assert.deepEqual(ids(ticked.covered(you)), [1, 4]);
    assert.deepEqual(ids(ticked.covered(book)), ids(ticked.shared));
    assert.deepEqual(ids(ticked.shared), [1, 3]);
  });

  it('leaves every row and Every home side unchanged when unticked', () => {
    assert.deepEqual(
      [book, price, halfWay, you].map((source) => ids(unticked.covered(source))),
      [[1, 2, 3], [1, 3], [1, 3], [1, 4]],
    );
    assert.deepEqual(ids(unticked.shared), [1, 2, 3, 4]);
  });

  it('does not constrain the shared set for absent sources', () => {
    const noPrice = calls.map((call) => ({ ...call, yours: null, price: null }));
    // You, Line-up prices and Half way are not listed without their margins.
    const result = getMarginCoverage(noPrice, [book, usual], true);
    assert.deepEqual(ids(result.covered(book)), [1, 2, 3]);
    assert.deepEqual(ids(result.shared), [1, 2, 3]);
  });

  it('handles an empty automatic intersection without filtering You', () => {
    const disjoint = calls.map((call) => ({
      ...call,
      book: call.round === 2 ? 1 : null,
      price: call.round === 3 ? 1 : null,
    }));
    // Half way is absent because no fixture has both automatic margins.
    const result = getMarginCoverage(disjoint, [you, book, price, usual], true);
    assert.deepEqual(ids(result.shared), []);
    assert.deepEqual(ids(result.covered(book)), []);
    assert.deepEqual(ids(result.covered(you)), [1, 4]);
  });
});
