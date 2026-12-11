// Isometric projection. "World" coordinates are unzoomed pixels where tile
// (0,0) is centred on the origin. "View" coordinates are CSS pixels on the
// canvas, after the camera (zoom + offset) is applied.

export const TILE_W = 64;
export const TILE_H = 32;

/** Centre of a tile in world coordinates. Accepts fractional tiles. */
export function gridToScreen(gx, gy) {
  return { x: ((gx - gy) * TILE_W) / 2, y: ((gx + gy) * TILE_H) / 2 };
}

/** Tile whose diamond contains the world point. */
export function screenToGrid(sx, sy) {
  const a = sx / TILE_W;
  const b = sy / TILE_H;
  return { x: Math.floor(a + b + 0.5), y: Math.floor(b - a + 0.5) };
}

export function worldToView(cam, wx, wy) {
  return { x: wx * cam.zoom + cam.x, y: wy * cam.zoom + cam.y };
}

export function viewToWorld(cam, vx, vy) {
  return { x: (vx - cam.x) / cam.zoom, y: (vy - cam.y) / cam.zoom };
}

/** New camera at `zoom` that keeps the world point under (vx, vy) in place. */
export function zoomAt(cam, vx, vy, zoom) {
  const w = viewToWorld(cam, vx, vy);
  return { zoom, x: vx - w.x * zoom, y: vy - w.y * zoom };
}
