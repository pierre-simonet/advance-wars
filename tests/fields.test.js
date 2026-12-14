import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, allBuildingsReachable, SHAPES } from '../src/map.js';
import { BOARD_SIZES, FIELDS, FIELD_KEYS, TERRAIN } from '../src/data.js';
import { createGame } from '../src/logic.js';

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Tiles reachable from the Blue HQ over ground `open` accepts. */
function flood(tiles, size, open) {
  const start = (size - 2) * size + (size - 2);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.pop();
    const x = cur % size;
    const y = Math.floor(cur / size);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = ny * size + nx;
      if (seen.has(n) || !open(tiles[n])) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

const share = (field, type, seeds = range(40)) => {
  let n = 0;
  for (const seed of seeds) n += generateMap(seed, 12, field).tiles.filter((t) => t === type).length;
  return n / (seeds.length * 144);
};

test('there are five fields, each with a name', () => {
  assert.deepEqual(FIELD_KEYS, ['summer', 'autumn', 'winter', 'desert', 'tropical']);
  assert.deepEqual(FIELD_KEYS.map((k) => FIELDS[k].name), ['Grassland', 'Autumn', 'Snow', 'Desert', 'Islands']);
});

test('without a field the seed picks one, and every field turns up', () => {
  const seen = new Set();
  for (const seed of range(60)) {
    const map = generateMap(seed);
    assert.ok(FIELD_KEYS.includes(map.field), map.field);
    assert.ok(SHAPES.includes(map.shape), map.shape);
    seen.add(map.field);
    // Asking for that field by name gives the very same map.
    assert.deepEqual(generateMap(seed, 12, map.field), map);
  }
  assert.deepEqual([...seen].sort(), [...FIELD_KEYS].sort());
});

test('an unknown field is read as "let the seed pick"', () => {
  assert.deepEqual(generateMap(7, 12, 'moon'), generateMap(7));
  assert.deepEqual(generateMap(7, 12, 'random'), generateMap(7));
});

test('every field gives a fair, playable map on every size', () => {
  for (const field of FIELD_KEYS) {
    for (const size of Object.values(BOARD_SIZES)) {
      for (const seed of range(40)) {
        const where = `${field} size ${size} seed ${seed}`;
        const { tiles, buildings, shape } = generateMap(seed, size, field);
        assert.equal(tiles.length, size * size, where);
        for (let i = 0; i < tiles.length; i++) {
          assert.ok(TERRAIN[tiles[i]], `${where}: ${tiles[i]}`);
          assert.equal(tiles[i], tiles[tiles.length - 1 - i], `${where}: not symmetric`);
        }
        const hqs = buildings.filter((b) => b.type === 'hq');
        assert.deepEqual(hqs.map((b) => [b.owner, b.x, b.y]).sort(), [[0, size - 2, size - 2], [1, 1, 1]], where);
        const cities = buildings.filter((b) => b.type === 'city').length;
        // Six cities, or the map fell back to the bare one (which has none).
        assert.ok(size === 16 ? cities >= 6 && cities <= 8 : cities === 6, `${where} (${shape}): ${cities} cities`);
        assert.ok(allBuildingsReachable(tiles, size), `${where} (${shape}): a building is cut off`);
        const wheels = flood(tiles, size, (t) => Number.isFinite(TERRAIN[t].wheeled));
        assert.ok(wheels.has(size + 1), `${where} (${shape}): vehicles cannot reach the enemy HQ`);
        // The ground around each HQ is free to recruit and move on.
        for (const [dx, dy] of DIRS) assert.ok(Number.isFinite(TERRAIN[tiles[(size - 2 + dy) * size + size - 2 + dx]].wheeled), where);
      }
    }
  }
});

test('each field has its own terrain recipe', () => {
  const water = Object.fromEntries(FIELD_KEYS.map((f) => [f, share(f, 'water')]));
  const forest = Object.fromEntries(FIELD_KEYS.map((f) => [f, share(f, 'forest')]));
  const mountain = Object.fromEntries(FIELD_KEYS.map((f) => [f, share(f, 'mountain')]));
  for (const f of FIELD_KEYS) {
    if (f !== 'tropical') assert.ok(water.tropical > water[f] * 1.5, `islands are the wettest (${f}: ${water[f]} vs ${water.tropical})`);
    if (f !== 'desert') assert.ok(water.desert < water[f], `the desert is the driest (${f})`);
    if (f !== 'desert') assert.ok(forest.desert < forest[f], `the desert has the fewest trees (${f})`);
    if (f !== 'autumn') assert.ok(forest.autumn > forest[f], `autumn is the most wooded (${f})`);
  }
  assert.ok(mountain.winter > mountain.summer * 1.2, 'snow maps are more mountainous than grassland');
  assert.ok(mountain.desert > mountain.summer * 1.2, 'the desert is rockier than grassland');
  assert.ok(water.desert > 0, 'the desert still has an oasis now and then');
});

test('a field comes in several shapes, and every shape is used', () => {
  const all = new Set();
  for (const field of FIELD_KEYS) {
    const shapes = new Set(range(60).map((seed) => generateMap(seed, 12, field).shape));
    assert.ok(shapes.size >= 3, `${field}: ${[...shapes]}`);
    for (const s of shapes) all.add(s);
  }
  assert.deepEqual([...all].sort(), [...SHAPES].sort());
});

test('a river cuts the map in two: the only ways over are bridges and cities', () => {
  let rivers = 0;
  for (const seed of range(80)) {
    for (const size of [10, 12, 16]) {
      const { tiles, shape } = generateMap(seed, size, 'summer');
      if (shape !== 'river') continue;
      rivers++;
      const dry = flood(tiles, size, (t) => t !== 'water' && t !== 'bridge' && t !== 'city');
      assert.ok(!dry.has(size + 1), `seed ${seed} size ${size}: the river can be walked around`);
      assert.ok(tiles.includes('bridge'), `seed ${seed} size ${size}: no bridge`);
    }
  }
  assert.ok(rivers > 5, `only ${rivers} river maps`);
});

test('a mountain pass stops vehicles everywhere but the road and the cities', () => {
  let passes = 0;
  for (const seed of range(80)) {
    const { tiles, shape } = generateMap(seed, 12, 'winter');
    if (shape !== 'pass') continue;
    passes++;
    const open = flood(tiles, 12, (t) => t === 'plains' || t === 'forest' || t === 'hq');
    assert.ok(!open.has(13), `seed ${seed}: vehicles can drive round the ridge`);
  }
  assert.ok(passes > 5, `only ${passes} pass maps`);
});

test('island maps are mostly sea, crossed by bridges', () => {
  let islands = 0;
  for (const seed of range(60)) {
    const { tiles, shape } = generateMap(seed, 12, 'tropical');
    if (shape !== 'islands') continue;
    islands++;
    const sea = tiles.filter((t) => t === 'water' || t === 'bridge').length / tiles.length;
    assert.ok(sea >= 0.3 && sea <= 0.6, `seed ${seed}: ${Math.round(sea * 100)}% sea`);
    assert.ok(tiles.filter((t) => t === 'bridge').length >= 2, `seed ${seed}: no bridges`);
  }
  assert.ok(islands > 5, `only ${islands} island maps`);
});

test('a skirmish is played on the field asked for, or on the one its seed picks', () => {
  for (const field of FIELD_KEYS) {
    const s = createGame({ seed: 11, field });
    assert.equal(s.theme, field);
    assert.deepEqual(s.tiles, generateMap(11, 12, field).tiles);
  }
  for (const seed of range(10)) {
    assert.equal(createGame({ seed }).theme, generateMap(seed).field);
    assert.equal(createGame({ seed, field: 'random' }).theme, generateMap(seed).field);
  }
});
