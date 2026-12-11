import { SIZE, TERRAIN, HQ_POS, CAPTURE_POINTS } from './data.js';
import { mulberry32 } from './rng.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const at = (x, y) => y * SIZE + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

/**
 * Builds a 12x12 map from a seed. Every write is mirrored through the centre,
 * so the result is symmetric under a 180-degree rotation.
 */
export function generateMap(seed) {
  const rnd = mulberry32(seed);
  for (let attempt = 0; attempt < 50; attempt++) {
    const tiles = buildTiles(rnd);
    if (tiles && allBuildingsReachable(tiles)) return { tiles, buildings: listBuildings(tiles) };
  }
  // Practically unreachable: plain map with the fixed buildings only.
  return { tiles: buildTiles(rnd, true), buildings: listBuildings(buildTiles(mulberry32(seed), true)) };
}

function buildTiles(rnd, plain = false) {
  const tiles = new Array(SIZE * SIZE).fill('plains');
  const int = (n) => Math.floor(rnd() * n);
  const set = (x, y, type) => {
    tiles[at(x, y)] = type;
    tiles[at(SIZE - 1 - x, SIZE - 1 - y)] = type;
  };
  const blobs = (type, count, length) => {
    for (let b = 0; b < count; b++) {
      let x = int(SIZE);
      let y = int(SIZE);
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

  const hq = HQ_POS[0];
  if (!plain) {
    blobs('forest', 4, 3);
    blobs('mountain', 3, 2);
    blobs('water', 2, 4);
  }

  // Clear ground around each HQ.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) set(hq.x + dx, hq.y + dy, 'plains');
  }

  // Road: a random staircase from the Blue HQ to the centre, mirrored for Red.
  // The two halves meet in a 2x2 square at the centre.
  let x = hq.x;
  let y = hq.y;
  while (x > 6 || y > 6) {
    if (x > 6 && (y <= 6 || rnd() < 0.5)) x--;
    else y--;
    set(x, y, 'road');
  }
  set(6, 5, 'road');

  if (!plain) {
    // Two cities near the HQ.
    const near = [];
    for (let cy = 0; cy < SIZE; cy++) {
      for (let cx = 0; cx < SIZE; cx++) {
        const d = Math.abs(cx - hq.x) + Math.abs(cy - hq.y);
        if (d >= 3 && d <= 4 && tiles[at(cx, cy)] !== 'road') near.push([cx, cy]);
      }
    }
    const first = near[int(near.length)];
    const rest = near.filter(([cx, cy]) => Math.abs(cx - first[0]) + Math.abs(cy - first[1]) >= 3);
    if (rest.length === 0) return null;
    const second = rest[int(rest.length)];
    set(first[0], first[1], 'city');
    set(second[0], second[1], 'city');

    // One contested city on the centre line (x + y = 11), mirrored to a second.
    const cx = 1 + int(4);
    set(cx, SIZE - 1 - cx, 'city');
  }

  set(hq.x, hq.y, 'hq');
  return tiles;
}

function listBuildings(tiles) {
  const buildings = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const type = tiles[at(x, y)];
      if (type !== 'hq' && type !== 'city') continue;
      let owner = null;
      if (type === 'hq') owner = x === HQ_POS[0].x && y === HQ_POS[0].y ? 0 : 1;
      buildings.push({ type, owner, x, y, capture: CAPTURE_POINTS });
    }
  }
  return buildings;
}

function allBuildingsReachable(tiles) {
  const start = at(HQ_POS[0].x, HQ_POS[0].y);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.pop();
    const cx = cur % SIZE;
    const cy = Math.floor(cur / SIZE);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny)) continue;
      const n = at(nx, ny);
      if (seen.has(n) || !Number.isFinite(TERRAIN[tiles[n]].foot)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return tiles.every((t, i) => (t !== 'city' && t !== 'hq') || seen.has(i));
}
