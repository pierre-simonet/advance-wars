// Which neighbours a road or building tile joins to. Pure.

import { SIZE } from './data.js';

export const EAST = 1; // (x+1, y)
export const WEST = 2; // (x-1, y)
export const SOUTH = 4; // (x, y+1)
export const NORTH = 8; // (x, y-1)

export const ROAD_DIRS = [[EAST, 1, 0], [WEST, -1, 0], [SOUTH, 0, 1], [NORTH, 0, -1]];

const paved = (t) => t === 'road' || t === 'bridge' || t === 'city' || t === 'hq';
const isRoad = (t) => t === 'road' || t === 'bridge';

/** Bitmask of joined neighbours. Buildings join roads only, never each other. */
export function roadMask(tiles, x, y) {
  const self = tiles[y * SIZE + x];
  if (!paved(self)) return 0;
  let mask = 0;
  for (const [bit, dx, dy] of ROAD_DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
    const t = tiles[ny * SIZE + nx];
    if (isRoad(self) ? paved(t) : isRoad(t)) mask |= bit;
  }
  return mask;
}
