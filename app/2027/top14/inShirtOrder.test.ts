import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inShirtOrder } from './inShirtOrder';

describe('inShirtOrder', () => {
  const positions = [5, 6, 7, 7, 6, 8, 9, 10, 10, 10, 11, 11, 12, 13, 12];
  const teamIds = [...positions.keys()].map((i) => i + 1);
  const byId = new Map(
    teamIds.map((id, i) => [id, { id, id_position: positions[i] }]),
  );

  it('lists the starters from the props to the fullback', () => {
    const ordered = inShirtOrder([...teamIds, 16, 17, 18], byId);
    assert.deepEqual(
      ordered.slice(0, 15).map((id) => byId.get(id)!.id_position),
      [12, 13, 12, 11, 11, 10, 10, 10, 9, 8, 6, 7, 7, 6, 5],
    );
  });

  it('leaves the bench where it is', () => {
    assert.deepEqual(inShirtOrder([...teamIds, 16, 17, 18], byId).slice(15), [16, 17, 18]);
  });

  it('keeps an unknown player in the team', () => {
    const ordered = inShirtOrder([0, ...teamIds.slice(1), 16, 17, 18], byId);
    assert.equal(ordered.length, 18);
    assert.equal(new Set(ordered.slice(0, 15)).size, 15);
  });
});
