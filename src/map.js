import { TERRAIN, CAPTURE_POINTS, DEFAULT_SIZE, FIELD_KEYS, hqPositions } from './data.js';
import { mulberry32 } from './rng.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * What each field is made of: the shapes its maps take (a shape listed twice
 * is twice as likely) and how much forest, mountain and water it grows next to
 * a grassland. A desert has no open water but one oasis.
 */
const RECIPES = {
  summer: { shapes: ['classic', 'river', 'lake', 'woods', 'open'], forest: 1, mountain: 1, water: 1 },
  autumn: { shapes: ['woods', 'woods', 'river', 'classic', 'lake'], forest: 1.5, mountain: 0.8, water: 1 },
  winter: { shapes: ['pass', 'pass', 'lake', 'classic', 'woods'], forest: 1, mountain: 1.5, water: 0.8 },
  desert: { shapes: ['open', 'pass', 'classic'], forest: 0.25, mountain: 1.5, water: 0, oasis: true },
  tropical: { shapes: ['islands', 'islands', 'river', 'lake'], forest: 1.2, mountain: 0.5, water: 1.6 },
};

/**
 * The scattered obstacles of each shape on a medium board, as [blobs, tiles
 * per blob]. What makes the shape (a river, a ridge, a lake, the sea) is laid
 * on top by buildTiles.
 *   classic  obstacles scattered either side of the road
 *   river    a river from edge to edge, crossed at the bridge and at two cities
 *   lake     a lake in the middle, the road over it
 *   pass     a mountain ridge from edge to edge, open at the road and at two cities
 *   woods    forest nearly everywhere
 *   open     little cover, roads to the cities
 *   islands  sea, with every building joined by road and bridge
 */
const MIX = {
  classic: { forest: [4, 3], mountain: [3, 2], water: [2, 4] },
  river: { forest: [3, 3], mountain: [2, 2], water: [0, 0] },
  lake: { forest: [3, 3], mountain: [2, 2], water: [0, 0] },
  pass: { forest: [3, 3], mountain: [1, 2], water: [1, 3] },
  woods: { forest: [7, 4], mountain: [1, 2], water: [1, 3] },
  open: { forest: [2, 2], mountain: [2, 2], water: [1, 2] },
  islands: { forest: [4, 3], mountain: [2, 2], water: [0, 0] },
};
export const SHAPES = Object.keys(MIX);

/** How much of an island map is sea before its roads are laid: at least, at most. */
const SEA_SHARE = [0.36, 0.58];

/**
 * One of `list`, chosen by the seed. Seeds that follow each other (1, 2, 3...)
 * are scrambled first, so that they do not all make the same choice.
 */
const pick = (list, seed, salt) => list[Math.floor(mulberry32(Math.imul(seed, 0x9e3779b1) ^ salt)() * list.length)];

/** The field a seed plays on when the player does not choose one. */
const fieldOfSeed = (seed) => pick(FIELD_KEYS, seed, 0x5f1e1d);

/**
 * Builds a square map from a seed. Every write is mirrored through the centre,
 * so the result is symmetric under a 180-degree rotation. `size` must be even.
 * `field` is a key of FIELDS; anything else lets the seed pick the field.
 */
export function generateMap(seed, size = DEFAULT_SIZE, field = null) {
  const key = Object.hasOwn(RECIPES, field ?? '') ? field : fieldOfSeed(seed);
  const recipe = RECIPES[key];
  const rnd = mulberry32(seed);
  const shape = pick(recipe.shapes, seed, 0x5a4e);
  for (let attempt = 0; attempt < 50; attempt++) {
    const tiles = buildTiles(rnd, size, shape, recipe);
    if (tiles && allBuildingsReachable(tiles, size)) return { tiles, buildings: listBuildings(tiles, size), field: key, shape };
  }
  // Practically unreachable: plain map with the fixed buildings only.
  const plain = buildTiles(mulberry32(seed), size, null, recipe);
  return { tiles: plain, buildings: listBuildings(plain, size), field: key, shape: 'classic' };
}

/** One attempt at a map of the given shape (null: bare ground). Null when it cannot place its cities. */
function buildTiles(rnd, size, shape, recipe) {
  const at = (x, y) => y * size + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const tiles = new Array(size * size).fill(shape === 'islands' ? 'water' : 'plains');
  const int = (n) => Math.floor(rnd() * n);
  const is = (x, y, ...types) => types.includes(tiles[at(x, y)]);
  const set = (x, y, type) => {
    tiles[at(x, y)] = type;
    tiles[at(size - 1 - x, size - 1 - y)] = type;
  };
  const hq = hqPositions(size)[0];
  const mid = size / 2;
  const scale = (size * size) / (DEFAULT_SIZE * DEFAULT_SIZE);

  /** `count` random walks of `length` tiles. On an island map they stay on the land. */
  const blobs = (type, [count, length], weight) => {
    for (let b = Math.round(count * scale * weight); b > 0; b--) {
      let x = int(size);
      let y = int(size);
      for (let i = 0; i < length; i++) {
        if (shape !== 'islands' || !is(x, y, 'water')) set(x, y, type);
        const [dx, dy] = DIRS[int(4)];
        if (inside(x + dx, y + dy)) {
          x += dx;
          y += dy;
        }
      }
    }
  };
  /** A rough disc of `type` around a point. */
  const disc = (cx, cy, r, type) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.hypot(x - cx, y - cy) + (rnd() - 0.5) * 0.9 < r) set(x, y, type);
      }
    }
  };

  // A river or a ridge leaves the centre for the left edge in straight runs of
  // two or three tiles; its mirror image leaves for the right edge. Together
  // they cut the board in two between the HQs.
  const arm = [];
  // On an island map the contested cities get an island of their own, out on
  // the centre line: these are its tiles (x of each, y follows).
  let outposts = null;
  if (shape) {
    if (shape === 'islands') {
      disc(hq.x, hq.y, size * 0.24, 'plains');
      disc(mid - 0.5, mid - 0.5, size * 0.16, 'plains');
      const px = 1 + int(mid - 3);
      outposts = size > DEFAULT_SIZE ? [px, px >= 4 ? px - 3 : px + 3] : [px];
      for (const ox of outposts) disc(ox, size - 1 - ox, 1.7, 'plains');
      for (let i = Math.round(1.5 * scale); i > 0; i--) disc(int(size), int(size), 1.1 + rnd() * 0.9, 'plains');
      const sea = tiles.filter((t) => t === 'water').length / tiles.length;
      if (sea < SEA_SHARE[0] || sea > SEA_SHARE[1]) return null;
    }
    const mix = MIX[shape];
    blobs('forest', mix.forest, recipe.forest);
    blobs('mountain', mix.mountain, recipe.mountain);
    blobs('water', mix.water, recipe.water);
    if (recipe.oasis) {
      // A pond with a few trees round it, away from the HQs when it can be.
      let x = int(size);
      let y = int(size);
      for (let tries = 0; tries < 8 && Math.min(Math.abs(x - hq.x) + Math.abs(y - hq.y), x + y - 2) < 5; tries++) {
        x = int(size);
        y = int(size);
      }
      const pond = [];
      for (let i = 0; i < 3; i++) {
        set(x, y, 'water');
        pond.push([x, y]);
        const [dx, dy] = DIRS[int(4)];
        if (inside(x + dx, y + dy)) {
          x += dx;
          y += dy;
        }
      }
      for (const [px, py] of pond) {
        for (const [dx, dy] of DIRS) {
          if (inside(px + dx, py + dy) && is(px + dx, py + dy, 'plains') && rnd() < 0.5) set(px + dx, py + dy, 'forest');
        }
      }
    }
    if (shape === 'lake') disc(mid - 0.5, mid - 0.5, size * (0.2 + rnd() * 0.06), 'water');
    if (shape === 'river' || shape === 'pass') {
      const type = shape === 'river' ? 'water' : 'mountain';
      let x = mid - 1;
      let y = mid;
      let down = rnd() < 0.5;
      while (inside(x, y)) {
        for (let run = 2 + int(2); run > 0 && inside(x, y); run--) {
          arm.push([x, y]);
          set(x, y, type);
          if (down) y++;
          else x--;
        }
        down = !down;
      }
    }
  }

  // Clear ground around each HQ.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) set(hq.x + dx, hq.y + dy, 'plains');
  }

  // Roads never replace a building. Over water a road is a bridge.
  const pave = (x, y) => {
    if (is(x, y, 'road', 'bridge', 'city', 'hq')) return;
    set(x, y, is(x, y, 'water') ? 'bridge' : 'road');
  };
  /** A random staircase of road from one tile to another. The first tile is left as it is. */
  const link = (x, y, tx, ty) => {
    while (x !== tx || y !== ty) {
      if (x !== tx && (y === ty || rnd() < 0.5)) x += Math.sign(tx - x);
      else y += Math.sign(ty - y);
      pave(x, y);
    }
  };

  // Main road: from the Blue HQ to the centre, mirrored for Red. The two
  // halves meet in a 2x2 square at the centre.
  link(hq.x, hq.y, mid, mid);
  pave(mid, mid - 1);
  set(hq.x, hq.y, 'hq');
  if (!shape) return tiles;

  // Two cities near the HQ, on dry ground when there is enough of it.
  const paved = (x, y) => is(x, y, 'road', 'bridge');
  const reach = [];
  for (let cy = 0; cy < size; cy++) {
    for (let cx = 0; cx < size; cx++) {
      const d = Math.abs(cx - hq.x) + Math.abs(cy - hq.y);
      if (d >= 3 && d <= 4 && !paved(cx, cy)) reach.push([cx, cy]);
    }
  }
  const dry = reach.filter(([cx, cy]) => !is(cx, cy, 'water'));
  const near = dry.length >= 6 ? dry : reach;
  const first = near[int(near.length)];
  const rest = near.filter(([cx, cy]) => Math.abs(cx - first[0]) + Math.abs(cy - first[1]) >= 3);
  if (rest.length === 0) return null;
  const second = rest[int(rest.length)];
  set(first[0], first[1], 'city');
  set(second[0], second[1], 'city');

  // Contested cities, at the same distance from both sides. Large maps get a
  // second pair.
  const pairs = size > DEFAULT_SIZE ? 2 : 1;
  const contested = [];
  if (arm.length) {
    // In the river or the ridge itself, where it runs straight: each one is a
    // crossing, with open ground on both banks.
    const flowsAlongX = (i) => arm[i - 1][1] === arm[i + 1][1];
    const straight = [];
    for (let i = 2; i < arm.length - 1; i++) {
      const [x, y] = arm[i];
      if (!is(x, y, 'water', 'mountain')) continue;
      if (flowsAlongX(i) || arm[i - 1][0] === arm[i + 1][0]) straight.push(i);
    }
    if (straight.length === 0) return null;
    const picks = [straight[int(straight.length)]];
    const others = straight.filter((i) => Math.abs(i - picks[0]) >= 3);
    if (pairs > 1 && others.length) picks.push(others[int(others.length)]);
    for (const i of picks) {
      const [x, y] = arm[i];
      set(x, y, 'city');
      const banks = flowsAlongX(i) ? [[x, y - 1], [x, y + 1]] : [[x - 1, y], [x + 1, y]];
      for (const [bx, by] of banks) {
        if (inside(bx, by) && is(bx, by, 'forest', 'mountain', 'water')) set(bx, by, 'plains');
      }
      contested.push([x, y]);
    }
  } else {
    // On the centre line (x + y = size - 1), never on the road.
    const line = [];
    for (let px = 1; px <= mid - 2; px++) {
      if (!paved(px, size - 1 - px)) line.push(px);
    }
    const dryLine = line.filter((px) => !is(px, size - 1 - px, 'water'));
    const pool = dryLine.length ? dryLine : line;
    if (pool.length === 0) return null;
    const picks = outposts ?? [pool[int(pool.length)]];
    const others = pool.filter((px) => Math.abs(px - picks[0]) >= 2);
    if (!outposts && pairs > 1 && others.length) picks.push(others[int(others.length)]);
    for (const px of picks) {
      set(px, size - 1 - px, 'city');
      contested.push([px, size - 1 - px]);
    }
  }

  // Side roads: across the sea to every building, or to a few of them on open ground.
  if (shape === 'islands' || shape === 'open') {
    link(first[0], first[1], hq.x, hq.y);
    if (shape === 'islands') link(second[0], second[1], hq.x, hq.y);
    for (const [x, y] of contested) link(x, y, mid - 1, mid);
  }
  // Islands that turn out to be one landmass are not islands.
  if (shape === 'islands' && tiles.filter((t) => t === 'bridge').length < 2) return null;
  return tiles;
}

function listBuildings(tiles, size) {
  const [blue] = hqPositions(size);
  const buildings = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const type = tiles[y * size + x];
      if (type !== 'hq' && type !== 'city') continue;
      let owner = null;
      if (type === 'hq') owner = x === blue.x && y === blue.y ? 0 : 1;
      buildings.push({ type, owner, x, y, capture: CAPTURE_POINTS });
    }
  }
  return buildings;
}

/** True if every city and HQ can be walked to from the Blue HQ. Exported for scenario checks. */
export function allBuildingsReachable(tiles, size) {
  const start = tiles.indexOf('hq');
  if (start < 0) return false;
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.pop();
    const cx = cur % size;
    const cy = Math.floor(cur / size);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = ny * size + nx;
      if (seen.has(n) || !Number.isFinite(TERRAIN[tiles[n]].foot)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return tiles.every((t, i) => (t !== 'city' && t !== 'hq') || seen.has(i));
}
