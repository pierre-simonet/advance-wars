import { TERRAIN, CAPTURE_POINTS, DEFAULT_SIZE, hqPositions } from './data.js';
import { mulberry32 } from './rng.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Builds a square map from a seed. Every write is mirrored through the centre,
 * so the result is symmetric under a 180-degree rotation. `size` must be even.
 */
export function generateMap(seed, size = DEFAULT_SIZE) {
  const rnd = mulberry32(seed);
  for (let attempt = 0; attempt < 50; attempt++) {
    const tiles = buildTiles(rnd, size);
    if (tiles && allBuildingsReachable(tiles, size)) return { tiles, buildings: listBuildings(tiles, size) };
  }
  // Practically unreachable: plain map with the fixed buildings only.
  const plain = buildTiles(mulberry32(seed), size, true);
  return { tiles: plain, buildings: listBuildings(plain, size) };
}

function buildTiles(rnd, size, plain = false) {
  const at = (x, y) => y * size + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const tiles = new Array(size * size).fill('plains');
  const int = (n) => Math.floor(rnd() * n);
  const set = (x, y, type) => {
    tiles[at(x, y)] = type;
    tiles[at(size - 1 - x, size - 1 - y)] = type;
  };
  const blobs = (type, count, length) => {
    for (let b = 0; b < count; b++) {
      let x = int(size);
      let y = int(size);
      for (let i = 0; i < length; i++) {
        set(x, y, type);
        const [dx, dy] = DIRS[int(4)];
        if (inside(x + dx, y + dy)) {
          x += dx;
          y += dy;
        }
      }
    }
  };

  const hq = hqPositions(size)[0];
  const scale = (size * size) / (DEFAULT_SIZE * DEFAULT_SIZE);
  if (!plain) {
    blobs('forest', Math.round(4 * scale), 3);
    blobs('mountain', Math.round(3 * scale), 2);
    blobs('water', Math.max(1, Math.round(2 * scale)), 4);
  }

  // Clear ground around each HQ.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) set(hq.x + dx, hq.y + dy, 'plains');
  }

  // Road: a random staircase from the Blue HQ to the centre, mirrored for Red.
  // The two halves meet in a 2x2 square at the centre. Over water it is a bridge.
  const pave = (x, y) => set(x, y, tiles[at(x, y)] === 'water' ? 'bridge' : 'road');
  const mid = size / 2;
  let x = hq.x;
  let y = hq.y;
  while (x > mid || y > mid) {
    if (x > mid && (y <= mid || rnd() < 0.5)) x--;
    else y--;
    pave(x, y);
  }
  pave(mid, mid - 1);

  if (!plain) {
    // Two cities near the HQ.
    const near = [];
    for (let cy = 0; cy < size; cy++) {
      for (let cx = 0; cx < size; cx++) {
        const d = Math.abs(cx - hq.x) + Math.abs(cy - hq.y);
        const t = tiles[at(cx, cy)];
        if (d >= 3 && d <= 4 && t !== 'road' && t !== 'bridge') near.push([cx, cy]);
      }
    }
    const first = near[int(near.length)];
    const rest = near.filter(([cx, cy]) => Math.abs(cx - first[0]) + Math.abs(cy - first[1]) >= 3);
    if (rest.length === 0) return null;
    const second = rest[int(rest.length)];
    set(first[0], first[1], 'city');
    set(second[0], second[1], 'city');

    // One contested city on the centre line (x + y = size - 1), mirrored to a second.
    const paved = (px) => tiles[at(px, size - 1 - px)] === 'road' || tiles[at(px, size - 1 - px)] === 'bridge';
    let cx = 1 + int(size / 3);
    while (cx > 1 && paved(cx)) cx--; // never on the road (cannot happen at the default size)
    set(cx, size - 1 - cx, 'city');
    // Large maps get a second contested pair, closer to the middle.
    if (size > DEFAULT_SIZE) {
      let cx2 = cx + 2 + int(2);
      while (cx2 > cx && paved(cx2)) cx2--;
      if (cx2 > cx) set(cx2, size - 1 - cx2, 'city');
    }
  }

  set(hq.x, hq.y, 'hq');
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
