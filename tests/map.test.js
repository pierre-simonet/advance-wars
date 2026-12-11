import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/map.js';
import { mulberry32 } from '../src/rng.js';
import { TERRAIN } from '../src/data.js';

const SEEDS = [1, 2, 3, 42, 1234, 99999];

test('the RNG is deterministic and stays in [0, 1)', () => {
  const a = mulberry32(5);
  const b = mulberry32(5);
  for (let i = 0; i < 100; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
  assert.notEqual(mulberry32(5)(), mulberry32(6)());
});

test('the same seed gives the same map, different seeds differ', () => {
  assert.deepEqual(generateMap(42), generateMap(42));
  assert.notDeepEqual(generateMap(42).tiles, generateMap(43).tiles);
});

test('maps are 12x12, use known terrain and are rotationally symmetric', () => {
  for (const seed of SEEDS) {
    const { tiles } = generateMap(seed);
    assert.equal(tiles.length, 144);
    for (let i = 0; i < 144; i++) {
      assert.ok(TERRAIN[tiles[i]], tiles[i]);
      assert.equal(tiles[i], tiles[143 - i]);
    }
  }
});

test('each map has two HQs in opposite corners and six neutral cities', () => {
  for (const seed of SEEDS) {
    const { tiles, buildings } = generateMap(seed);
    const hqs = buildings.filter((b) => b.type === 'hq');
    const cities = buildings.filter((b) => b.type === 'city');
    assert.deepEqual(hqs.map((b) => [b.owner, b.x, b.y]).sort(), [[0, 10, 10], [1, 1, 1]]);
    assert.equal(cities.length, 6, `seed ${seed}`);
    for (const c of cities) assert.equal(c.owner, null);
    for (const b of buildings) {
      assert.equal(tiles[b.y * 12 + b.x], b.type);
      assert.equal(b.capture, 20);
    }
    assert.equal(tiles.filter((t) => t === 'hq' || t === 'city').length, 8);
  }
});

test('every building is reachable on foot, and the HQs are linked for vehicles', () => {
  const flood = (tiles, cls) => {
    const seen = new Set([10 * 12 + 10]);
    const queue = [[10, 10]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > 11 || ny > 11) continue;
        const i = ny * 12 + nx;
        if (seen.has(i) || !Number.isFinite(TERRAIN[tiles[i]][cls])) continue;
        seen.add(i);
        queue.push([nx, ny]);
      }
    }
    return seen;
  };
  for (const seed of SEEDS) {
    const { tiles, buildings } = generateMap(seed);
    const foot = flood(tiles, 'foot');
    for (const b of buildings) assert.ok(foot.has(b.y * 12 + b.x), `seed ${seed} building ${b.x},${b.y}`);
    assert.ok(flood(tiles, 'wheeled').has(1 * 12 + 1), `seed ${seed}`);
  }
});
