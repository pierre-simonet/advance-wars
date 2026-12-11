import test from 'node:test';
import assert from 'node:assert/strict';
import { attackReach, idx } from '../src/logic.js';
import { unit, stateWith } from './helpers.js';

test('infantry: reach is move range plus one', () => {
  const u = unit(1, 'infantry', 0, 5, 5);
  const r = attackReach(stateWith({ units: [u] }), u);
  assert.ok(r.has(idx(5, 1)));
  assert.ok(!r.has(idx(5, 0)));
  assert.ok(r.has(idx(5, 5)), 'own tile is hittable from a neighbour stop');
});

test('artillery: only the 2-3 ring around where it stands', () => {
  const u = unit(1, 'artillery', 0, 5, 5);
  const r = attackReach(stateWith({ units: [u] }), u);
  for (const [x, y] of [[5, 3], [5, 2], [7, 5], [6, 6]]) assert.ok(r.has(idx(x, y)), `${x},${y}`);
  for (const [x, y] of [[5, 4], [5, 1], [5, 5]]) assert.ok(!r.has(idx(x, y)), `${x},${y}`);
});

test('moved unit: range from its tile only', () => {
  const u = unit(1, 'tank', 0, 5, 5, { moved: true });
  const r = attackReach(stateWith({ units: [u] }), u);
  assert.deepEqual([...r].sort((a, b) => a - b), [idx(5, 4), idx(4, 5), idx(6, 5), idx(5, 6)].sort((a, b) => a - b));
});

test('done unit: empty', () => {
  const u = unit(1, 'tank', 0, 5, 5, { done: true });
  assert.equal(attackReach(stateWith({ units: [u] }), u).size, 0);
});

test('boxed in by enemies: exactly the four neighbours', () => {
  const u = unit(1, 'infantry', 0, 5, 5);
  const foes = [[5, 4], [4, 5], [6, 5], [5, 6]].map(([x, y], i) => unit(10 + i, 'tank', 1, x, y));
  const r = attackReach(stateWith({ units: [u, ...foes] }), u);
  assert.equal(r.size, 4);
  for (const f of foes) assert.ok(r.has(idx(f.x, f.y)));
});

test('terrain limits reach: tank cannot hit behind a mountain wall', () => {
  const terrain = {};
  for (let y = 0; y < 12; y++) terrain[`3,${y}`] = 'mountain';
  const u = unit(1, 'tank', 0, 1, 5);
  const r = attackReach(stateWith({ units: [u], terrain }), u);
  assert.ok(r.has(idx(3, 5)), 'the wall itself is adjacent to a stop');
  assert.ok(!r.has(idx(4, 5)));
});

test('corner: every index is on the map', () => {
  for (const type of ['infantry', 'artillery']) {
    const u = unit(1, type, 0, 0, 0);
    for (const i of attackReach(stateWith({ units: [u] }), u)) assert.ok(Number.isInteger(i) && i >= 0 && i < 144);
  }
});

test('artillery that has moved cannot hit anything this turn', () => {
  const u = unit(1, 'artillery', 0, 5, 5, { moved: true });
  assert.equal(attackReach(stateWith({ units: [u] }), u).size, 0);
});
