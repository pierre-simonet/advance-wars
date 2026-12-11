import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE_W, TILE_H, gridToScreen, screenToGrid, worldToView, viewToWorld, zoomAt } from '../src/iso.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const EPS = 0.01;

test('tile centres round-trip for the whole 12x12 grid', () => {
  for (let x = 0; x < 12; x++) {
    for (let y = 0; y < 12; y++) {
      const p = gridToScreen(x, y);
      assert.deepEqual(screenToGrid(p.x, p.y), { x, y });
    }
  }
});

test('points just inside the four corners pick the tile', () => {
  for (const [x, y] of [[0, 0], [5, 7], [11, 11], [3, 0]]) {
    const c = gridToScreen(x, y);
    const inside = [
      [c.x, c.y - HH + EPS],
      [c.x + HW - EPS, c.y],
      [c.x, c.y + HH - EPS],
      [c.x - HW + EPS, c.y],
    ];
    for (const [sx, sy] of inside) assert.deepEqual(screenToGrid(sx, sy), { x, y });
  }
});

test('points just outside the corners pick the diagonal neighbour', () => {
  const [x, y] = [5, 7];
  const c = gridToScreen(x, y);
  assert.deepEqual(screenToGrid(c.x, c.y - HH - EPS), { x: x - 1, y: y - 1 });
  assert.deepEqual(screenToGrid(c.x + HW + EPS, c.y), { x: x + 1, y: y - 1 });
  assert.deepEqual(screenToGrid(c.x, c.y + HH + EPS), { x: x + 1, y: y + 1 });
  assert.deepEqual(screenToGrid(c.x - HW - EPS, c.y), { x: x - 1, y: y + 1 });
});

test('edge midpoints: inside picks the tile, outside picks the edge neighbour', () => {
  const [x, y] = [4, 6];
  const c = gridToScreen(x, y);
  // [edge midpoint offset, neighbour across that edge]
  const edges = [
    [[HW / 2, -HH / 2], { x, y: y - 1 }],
    [[HW / 2, HH / 2], { x: x + 1, y }],
    [[-HW / 2, HH / 2], { x, y: y + 1 }],
    [[-HW / 2, -HH / 2], { x: x - 1, y }],
  ];
  for (const [[ox, oy], neighbour] of edges) {
    const inX = c.x + ox * 0.98;
    const inY = c.y + oy * 0.98;
    const outX = c.x + ox * 1.02;
    const outY = c.y + oy * 1.02;
    assert.deepEqual(screenToGrid(inX, inY), { x, y });
    assert.deepEqual(screenToGrid(outX, outY), neighbour);
  }
});

test('the bounding-box corner of a tile is not that tile', () => {
  // The classic diamond-picking bug: treating the tile as a rectangle.
  const c = gridToScreen(5, 5);
  assert.notDeepEqual(screenToGrid(c.x + HW - 2, c.y - HH + 2), { x: 5, y: 5 });
  assert.deepEqual(screenToGrid(c.x + HW - 2, c.y - HH + 2), { x: 5, y: 4 });
});

test('view <-> world round-trips through a panned, zoomed camera', () => {
  const cam = { zoom: 1.7, x: 123.5, y: -40 };
  for (let x = 0; x < 12; x += 3) {
    for (let y = 0; y < 12; y += 3) {
      const w = gridToScreen(x, y);
      const v = worldToView(cam, w.x, w.y);
      const back = viewToWorld(cam, v.x, v.y);
      assert.deepEqual(screenToGrid(back.x, back.y), { x, y });
    }
  }
});

test('zoomAt keeps the world point under the pointer fixed', () => {
  const cam = { zoom: 0.8, x: 50, y: 20 };
  const before = viewToWorld(cam, 200, 300);
  const next = zoomAt(cam, 200, 300, 2.1);
  const after = viewToWorld(next, 200, 300);
  assert.equal(next.zoom, 2.1);
  assert.ok(Math.abs(before.x - after.x) < 1e-9);
  assert.ok(Math.abs(before.y - after.y) < 1e-9);
});
