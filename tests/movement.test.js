import test from 'node:test';
import assert from 'node:assert/strict';
import { movementRange, pathTo, idx, applyAction, legalActions } from '../src/logic.js';
import { unit, stateWith } from './helpers.js';

const stops = (s, u) => movementRange(s, u).stops;

test('infantry on open plains reaches every tile within 3 steps', () => {
  const u = unit(1, 'infantry', 0, 5, 5);
  const s = stateWith({ units: [u] });
  const r = stops(s, u);
  assert.equal(r.size, 25); // diamond of radius 3
  assert.ok(r.has(idx(5, 2)));
  assert.ok(r.has(idx(7, 6)));
  assert.ok(!r.has(idx(5, 1)));
  assert.ok(!r.has(idx(7, 7)));
});

test('the map edge is respected', () => {
  const u = unit(1, 'infantry', 0, 0, 0);
  const s = stateWith({ units: [u] });
  const r = stops(s, u);
  assert.equal(r.size, 10); // tiles with x + y <= 3
  for (const i of r) assert.ok(i >= 0 && i < 144);
  const far = unit(2, 'scout', 0, 11, 11);
  for (const i of stops(stateWith({ units: [far] }), far)) {
    assert.ok(i % 12 <= 11 && Math.floor(i / 12) <= 11);
  }
});

test('terrain cost: forest costs infantry 2, mountain 3', () => {
  const u = unit(1, 'infantry', 0, 5, 5);
  const s = stateWith({ units: [u], terrain: { '6,5': 'forest', '5,6': 'mountain' } });
  const r = movementRange(s, u);
  assert.equal(r.dist.get(idx(6, 5)), 2);
  assert.equal(r.dist.get(idx(7, 5)), 3);
  assert.ok(!r.stops.has(idx(8, 5))); // 2 + 1 + 1 = 4 through forest, 5 around
  assert.equal(r.dist.get(idx(5, 6)), 3);
  assert.ok(!r.stops.has(idx(5, 8)));
});

test('Dijkstra takes the cheaper detour', () => {
  // Tank (6 points): straight through two forests costs 3 + 3 + 2 = 8,
  // but a road detour is cheaper.
  const u = unit(1, 'tank', 0, 0, 0);
  const s = stateWith({
    units: [u],
    terrain: {
      '1,0': 'forest', '2,0': 'forest',
      '0,1': 'road', '1,1': 'road', '2,1': 'road', '3,1': 'road',
    },
  });
  const r = movementRange(s, u);
  assert.equal(r.dist.get(idx(3, 1)), 4);
  assert.equal(r.dist.get(idx(3, 0)), 6);
  const path = pathTo(r, idx(0, 0), idx(3, 0));
  assert.deepEqual(path, [idx(0, 0), idx(0, 1), idx(1, 1), idx(2, 1), idx(3, 1), idx(3, 0)]);
});

test('water is impassable; mountains stop wheeled units only', () => {
  const tank = unit(1, 'tank', 0, 5, 5);
  const inf = unit(2, 'infantry', 0, 5, 5);
  const terrain = { '6,5': 'water', '5,6': 'mountain' };
  const rt = stops(stateWith({ units: [tank], terrain }), tank);
  const ri = stops(stateWith({ units: [inf], terrain }), inf);
  assert.ok(!rt.has(idx(6, 5)));
  assert.ok(!rt.has(idx(5, 6)));
  assert.ok(!ri.has(idx(6, 5)));
  assert.ok(ri.has(idx(5, 6)));
});

test('roads let wheeled units go further than plains', () => {
  const terrain = {};
  for (let x = 0; x < 12; x++) terrain[`${x},0`] = 'road';
  const scout = unit(1, 'scout', 0, 0, 0);
  const r = stops(stateWith({ units: [scout], terrain }), scout);
  assert.ok(r.has(idx(8, 0)));
  assert.ok(!r.has(idx(9, 0)));
  assert.ok(r.has(idx(0, 4)));
  assert.ok(!r.has(idx(0, 5)));
});

test('allies can be passed through but not stopped on', () => {
  // Corridor along y = 0, walled by water on y = 1.
  const terrain = {};
  for (let x = 0; x < 12; x++) terrain[`${x},1`] = 'water';
  const me = unit(1, 'infantry', 0, 0, 0);
  const ally = unit(2, 'infantry', 0, 1, 0);
  const s = stateWith({ units: [me, ally], terrain });
  const r = stops(s, me);
  assert.ok(!r.has(idx(1, 0)));
  assert.ok(r.has(idx(2, 0)));
  assert.ok(r.has(idx(3, 0)));
  assert.throws(() => applyAction(s, { type: 'move', unitId: 1, x: 1, y: 0 }));
});

test('enemies block movement', () => {
  const terrain = {};
  for (let x = 0; x < 12; x++) terrain[`${x},1`] = 'water';
  const me = unit(1, 'infantry', 0, 0, 0);
  const foe = unit(2, 'infantry', 1, 1, 0);
  const s = stateWith({ units: [me, foe], terrain });
  const r = stops(s, me);
  assert.deepEqual([...r], [idx(0, 0)]);
  assert.ok(!legalActions(s).some((a) => a.type === 'move'));
});

test('enemies in the open are walked around, never through or onto', () => {
  const me = unit(1, 'infantry', 0, 5, 5);
  const foe = unit(2, 'tank', 1, 6, 5);
  const r = movementRange(stateWith({ units: [me, foe] }), me);
  assert.ok(!r.stops.has(idx(6, 5)));
  assert.equal(r.dist.get(idx(7, 5)), undefined); // would need 4 steps around
  assert.equal(r.dist.get(idx(6, 4)), 2);
});

test('a move action relocates the unit and can only be done once', () => {
  const me = unit(1, 'infantry', 0, 5, 5);
  const s = stateWith({ units: [me] });
  const s2 = applyAction(s, { type: 'move', unitId: 1, x: 6, y: 6 });
  assert.deepEqual([s2.units[0].x, s2.units[0].y, s2.units[0].moved], [6, 6, true]);
  assert.deepEqual([s.units[0].x, s.units[0].y, s.units[0].moved], [5, 5, false]); // input untouched
  assert.throws(() => applyAction(s2, { type: 'move', unitId: 1, x: 6, y: 7 }));
  assert.throws(() => applyAction(s, { type: 'move', unitId: 1, x: 9, y: 9 }));
  assert.throws(() => applyAction(s, { type: 'move', unitId: 1, x: 5, y: -1 }));
});
