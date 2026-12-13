// Cities and HQs: a cached block sprite per owner, plus a live flag and capture bar.

import { CAPTURE_POINTS } from '../data.js';
import { INK, ownerColor, ownerDark, shade, poly, line } from './palette.js';
import { sprite, blit } from './sprite.js';

const DIM = 'rgba(14,18,28,0.5)';
const SHADOW = 'rgba(0,0,0,0.16)';
const SIZE_UP = 1.2; // buildings are drawn larger than their artwork so they stand over the units

function isoBox(g, cx, cy, w, h, colL, colR, colTop) {
  poly(g, [[cx - w, cy], [cx, cy + w / 2], [cx, cy + w / 2 - h], [cx - w, cy - h]], colL);
  poly(g, [[cx, cy + w / 2], [cx + w, cy], [cx + w, cy - h], [cx, cy + w / 2 - h]], colR);
  poly(g, [[cx, cy - h - w / 2], [cx + w, cy - h], [cx, cy - h + w / 2], [cx - w, cy - h]], colTop);
}

/** Parallelogram on the left (side = -1) or right (side = 1) wall of a box. */
function wallRect(g, cx, cy, w, side, u, v, du, dv, fill) {
  const p = (uu, vv) => (side < 0
    ? [cx - w + uu * w, cy + (uu * w) / 2 - vv]
    : [cx + uu * w, cy + w / 2 - (uu * w) / 2 - vv]);
  poly(g, [p(u, v), p(u + du, v), p(u + du, v + dv), p(u, v + dv)], fill, INK, 0.7);
}

/**
 * Shadow a box of half-width `w` based at (cx, cy) casts on the ground, with
 * the light coming from the left: its footprint slid `len` to the right. Only
 * the strip that shows past the right wall is drawn, so it stays attached to
 * the base.
 */
function castShadow(g, cx, cy, w, len) {
  const dy = len * 0.2;
  g.fillStyle = SHADOW;
  g.beginPath();
  g.moveTo(cx, cy + w / 2);
  g.lineTo(cx + len, cy + w / 2 + dy);
  g.lineTo(cx + w + len, cy + dy);
  g.lineTo(cx + len, cy - w / 2 + dy);
  g.lineTo(cx, cy - w / 2);
  g.closePath();
  g.fill();
}

function cityArt(g, owner) {
  const roof = ownerColor(owner);
  castShadow(g, 0, -1, 13, 7);
  isoBox(g, 0, -1, 13, 17, '#f3ead6', '#c9bc9f', roof);
  poly(g, [[0, -22.5], [8, -18], [0, -13.5], [-8, -18]], shade(roof, 0.25), null);
  for (const v of [3.5, 10]) {
    for (const u of [0.14, 0.58]) {
      wallRect(g, 0, -1, 13, -1, u, v, 0.26, 4, v > 5 && u < 0.3 ? '#ffe89a' : '#54657f');
      wallRect(g, 0, -1, 13, 1, u, v, 0.26, 4, u > 0.5 && v < 5 ? '#ffe89a' : '#465672');
    }
  }
  isoBox(g, 3, -19, 5, 6, '#e7dcc4', '#b9ab8c', ownerDark(owner));
}

function hqArt(g, owner) {
  const main = ownerColor(owner);
  const dark = ownerDark(owner);
  castShadow(g, 0, -1, 16, 8);
  isoBox(g, 0, -1, 16, 13, '#e6e9f0', '#aeb5c4', shade(main, 0.1));
  wallRect(g, 0, -1, 16, -1, 0.38, 0, 0.26, 8, '#3a4252'); // gate
  for (const u of [0.12, 0.44, 0.72]) wallRect(g, 0, -1, 16, 1, u, 5, 0.16, 4, '#465672');
  wallRect(g, 0, -1, 16, -1, 0.08, 5, 0.18, 4, '#54657f');
  wallRect(g, 0, -1, 16, -1, 0.76, 5, 0.18, 4, '#54657f');
  // tower
  isoBox(g, 0, -14, 9, 17, main, dark, '#e6e9f0');
  for (const v of [4, 10.5]) {
    wallRect(g, 0, -14, 9, -1, 0.3, v, 0.4, 4, '#ffe89a');
    wallRect(g, 0, -14, 9, 1, 0.3, v, 0.4, 4, '#f2d77c');
  }
  isoBox(g, 0, -31, 4, 3, '#cfd4de', '#9aa2b3', '#f4f6fa');
}

function buildingSprite(type, owner, dim) {
  const key = `b:${type}:${owner}:${dim ? 1 : 0}`;
  return sprite(key, 56, 64, 28, 50, (g) => (type === 'hq' ? hqArt(g, owner) : cityArt(g, owner)), dim ? DIM : null);
}

function drawFlag(ctx, px, py, poleH, w, h, color, dark, time, drop) {
  line(ctx, px, py, px, py - poleH, INK, 1.6);
  const fy = py - poleH + drop * (poleH - h - 2);
  const a = Math.sin(time / 230 + px) * 1.4;
  const b = Math.sin(time / 230 + px + 1.7) * 1.4;
  ctx.beginPath();
  ctx.moveTo(px, fy);
  ctx.quadraticCurveTo(px + w / 2, fy + a - 1.5, px + w, fy + b);
  ctx.lineTo(px + w, fy + h + b);
  ctx.quadraticCurveTo(px + w / 2, fy + h + a - 1.5, px, fy + h);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/**
 * Where the middle of a building's base sits, from the centre of its tile: a
 * little toward the back, so a unit fits in front. Any further and the base
 * leaves its paved pad and the tile, and the building seems to hover.
 */
export const BUILDING_SPOT = { x: 2, y: -3 };
/** The paved pad under a building, as a fraction of the tile. Wide enough to hold the HQ's base at BUILDING_SPOT. */
export const PAD_SIZE = 0.86;
const BASE_Y = -1; // where the middle of the base is in the artwork

/** `cx, cy` is the tile centre. */
export function drawBuilding(ctx, b, cx, cy, time, alpha = 1, dim = false) {
  const prev = ctx.globalAlpha;
  const capture = dim ? CAPTURE_POINTS : b.capture; // no live progress on a tile the viewer cannot see
  const drop = 1 - capture / CAPTURE_POINTS;
  ctx.save();
  ctx.translate(cx + BUILDING_SPOT.x, cy + BUILDING_SPOT.y - BASE_Y * SIZE_UP);
  ctx.scale(SIZE_UP, SIZE_UP);
  ctx.imageSmoothingQuality = 'high';
  blit(ctx, buildingSprite(b.type, b.owner, dim), 0, 0, alpha);
  ctx.globalAlpha = prev * alpha;
  if (b.type === 'hq') drawFlag(ctx, 0, -34, 15, 11, 7, ownerColor(b.owner), INK, time, drop);
  else drawFlag(ctx, -7, -22, 11, 7, 4.5, ownerColor(b.owner), INK, time, drop);
  ctx.restore();
  ctx.globalAlpha = prev;
  if (capture < CAPTURE_POINTS) {
    const bw = 30;
    ctx.fillStyle = 'rgba(10,14,22,0.85)';
    ctx.beginPath();
    const barX = cx + 6 - bw / 2; // beside the unit that is capturing, which stands front left
    ctx.roundRect(barX - 1.5, cy + 3, bw + 3, 7, 3);
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.roundRect(barX, cy + 4.5, Math.max(2, (bw * capture) / CAPTURE_POINTS), 4, 2);
    ctx.fill();
  }
}

/** Static art only, for icons. */
export function buildingArt(g, type, owner) {
  if (type === 'hq') hqArt(g, owner);
  else cityArt(g, owner);
}
