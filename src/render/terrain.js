// The board: a cached ground layer (tile tops, banks, roads, slab sides), live
// water highlights, and standing features (forest, mountain) as cached sprites.

import { SIZE } from '../data.js';
import { TILE_W, TILE_H, gridToScreen } from '../iso.js';
import { roadMask, ROAD_DIRS } from '../roads.js';
import { INK, shade, hash2, poly, line, disc } from './palette.js';
import { sprite, blit, toIcon } from './sprite.js';
import { buildingArt, PAD_SIZE } from './buildings.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const SLAB = 24; // thickness of the earth under the board
const SINK = 5; // how far water sits below land
const LAYER_SCALE = 3;
const DIM = 'rgba(14,18,28,0.5)';

// Rock colours of a mountain: back peak, main peak, and what lies on the summit.
const ROCK = {
  back: '#7d7868', backLit: '#a39d88', backDark: '#6d6859',
  dark: '#6f6a5c', lit: '#b0aa94', litAlt: '#aaa48e',
  cap: '#f6f8fb', capShade: '#cfd9e6', capBack: '#eef2f7',
};

// One palette per field (see FIELDS in data.js). A match keeps its field for
// its whole length. `tree` and `mesa` pick the art of forests and mountains;
// the rules of the tile stay those of a forest and a mountain.
const THEME = {
  summer: {
    plains: '#8ccb5e', forest: '#74b652', mountain: '#9db574', water: '#3f96de',
    capLit: '#6aa646', capDark: '#528538', sand: '#ead9a0',
    treeLit: '#3f9a4a', treeDark: '#256b3a', treeSnow: false, flowers: true,
  },
  autumn: {
    plains: '#c9bb5c', forest: '#b79c4c', mountain: '#b5a878', water: '#4a8fc9',
    capLit: '#9c8f3c', capDark: '#7c7230', sand: '#e3cf98',
    treeLit: '#e58f2f', treeDark: '#b3501e', treeSnow: false, flowers: false,
  },
  winter: {
    plains: '#eef3f8', forest: '#dde7ef', mountain: '#d3dce6', water: '#74b6e2',
    capLit: '#cdd8e2', capDark: '#a9b8c8', sand: '#f7f4ea',
    treeLit: '#5aa184', treeDark: '#2c6a59', treeSnow: true, flowers: false,
    rock: { ...ROCK, back: '#7f8794', backLit: '#aab3c0', backDark: '#6c7480', dark: '#6d7582', lit: '#b9c2cf', litAlt: '#b0bac8' },
  },
  desert: {
    plains: '#e9cf8b', forest: '#e2c57f', mountain: '#dcb277', water: '#35b3c4',
    capLit: '#c9a55e', capDark: '#a78546', sand: '#b4cf70', // greenery round the oasis
    treeLit: '#6dbb5c', treeDark: '#2f7f47', treeSnow: false, flowers: false,
    tree: 'cactus', mesa: { lit: '#e39b5c', dark: '#b4683f', top: '#f4c487' },
    ripples: true, road: '#b9ab94', roadEdge: '#85796a',
  },
  tropical: {
    plains: '#7fd36d', forest: '#63c064', mountain: '#93bf7f', water: '#27b7c9',
    capLit: '#59a84c', capDark: '#3f8540', sand: '#f7e7b2',
    treeLit: '#45ba5c', treeDark: '#1f7f48', treeSnow: false, flowers: true,
    tree: 'palm',
    rock: { ...ROCK, back: '#66705a', backLit: '#93a07f', backDark: '#586250', dark: '#5a6450', lit: '#a3b08c', litAlt: '#9aa884', cap: '#63c26a', capShade: '#3f9a52', capBack: '#58b862' },
  },
};
const themeOf = (name) => THEME[name] ?? THEME.summer;

/**
 * The colour a field gives the ground of a terrain type, for views that paint
 * their own backdrop. Null where the field has nothing of its own to say
 * (grassland, roads, buildings).
 */
export function fieldGround(theme, type) {
  const th = THEME[theme];
  if (!th || th === THEME.summer) return null;
  if (type === 'plains' || type === 'water') return th[type];
  if (type === 'forest') return th.tree ? th.forest : th.treeLit;
  if (type === 'mountain') return th.mesa?.lit ?? th.rock?.backLit ?? null;
  return null;
}
const groundOf = (th, type) => th[type] ?? th.plains;
const SOIL_LIT = '#a8713f';
const SOIL_DARK = '#7d5230';
const ROAD_FILL = '#e2d3a8';
const ROAD_EDGE = '#a9966c';

const boundsFor = (size) => ({
  x: -size * HW - 8,
  y: -HH - 8,
  w: size * TILE_W + 16,
  h: size * TILE_H + SLAB + 30,
});

// A bridge stands over water, so for banks and shores it counts as water.
const wet = (t) => t === 'water' || t === 'bridge';
const isWater = (tiles, x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && wet(tiles[y * SIZE + x]);
const isLand = (tiles, x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && !wet(tiles[y * SIZE + x]);

export function diamond(g, cx, cy, k = 1) {
  g.beginPath();
  g.moveTo(cx, cy - HH * k);
  g.lineTo(cx + HW * k, cy);
  g.lineTo(cx, cy + HH * k);
  g.lineTo(cx - HW * k, cy);
  g.closePath();
}

export function drawBackdrop(ctx, w, h) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#22385c');
  grad.addColorStop(0.55, '#16233b');
  grad.addColorStop(1, '#0d1420');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function paintRoad(g, cx, cy, mask, th = THEME.summer) {
  const fill = th.road ?? ROAD_FILL;
  const edge = th.roadEdge ?? ROAD_EDGE;
  const arms = ROAD_DIRS.filter(([bit]) => mask & bit).map(([, dx, dy]) => [cx + ((dx - dy) * HW) / 2, cy + ((dx + dy) * HH) / 2]);
  for (const [ex, ey] of arms) line(g, cx, cy, ex, ey, edge, 13, 'butt');
  g.fillStyle = edge;
  g.beginPath();
  g.ellipse(cx, cy, 9, 6.2, 0, 0, Math.PI * 2);
  g.fill();
  for (const [ex, ey] of arms) line(g, cx, cy, ex, ey, fill, 9.5, 'butt');
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(cx, cy, 7, 4.7, 0, 0, Math.PI * 2);
  g.fill();
  g.setLineDash([3, 3.4]);
  for (const [ex, ey] of arms) line(g, cx, cy, ex, ey, 'rgba(255,255,255,0.75)', 1.1, 'butt');
  g.setLineDash([]);
}

/** One tile top at level 0 (land) with its details. `a`, `b` seed the variation. */
function paintLand(g, type, cx, cy, a, b, mask, th = THEME.summer) {
  const base = shade(groundOf(th, type), (hash2(a, b) - 0.5) * (th.treeSnow ? 0.05 : 0.14));
  diamond(g, cx, cy);
  g.fillStyle = base;
  g.fill();
  // lit back edges, shaded front edges
  g.lineWidth = 1;
  g.strokeStyle = shade(base, 0.22);
  g.beginPath();
  g.moveTo(cx - HW + 1, cy);
  g.lineTo(cx, cy - HH + 0.5);
  g.lineTo(cx + HW - 1, cy);
  g.stroke();
  g.strokeStyle = shade(base, -0.16);
  g.beginPath();
  g.moveTo(cx - HW + 1, cy);
  g.lineTo(cx, cy + HH - 0.5);
  g.lineTo(cx + HW - 1, cy);
  g.stroke();

  if (type === 'plains' || type === 'forest') {
    const n = type === 'plains' ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const u = hash2(a * 7 + i, b * 13 + 1) - 0.5;
      const v = hash2(a * 11 + i, b * 5 + 2) - 0.5;
      const px = cx + (u - v) * HW * 0.8;
      const py = cy + (u + v) * HH * 0.8;
      g.lineWidth = 1;
      g.beginPath();
      if (th.ripples) {
        g.strokeStyle = shade(base, -0.12);
        g.moveTo(px - 5, py);
        g.quadraticCurveTo(px - 2, py - 1.8, px + 1, py);
        g.quadraticCurveTo(px + 3.5, py + 1.3, px + 6, py + 0.2);
        g.stroke();
        continue;
      }
      g.strokeStyle = shade(base, -0.2);
      g.moveTo(px - 2, py);
      g.lineTo(px - 1, py - 2.6);
      g.moveTo(px, py);
      g.lineTo(px + 0.5, py - 3.2);
      g.moveTo(px + 2, py);
      g.lineTo(px + 2.2, py - 2.2);
      g.stroke();
    }
    if (th.flowers && type === 'plains' && hash2(a + 3, b + 9) < 0.3) {
      const px = cx + (hash2(a, b + 4) - 0.5) * 26;
      const py = cy + (hash2(a + 5, b) - 0.5) * 10;
      g.fillStyle = hash2(a, b + 6) < 0.5 ? '#fff6c2' : '#ffd0e0';
      g.fillRect(px, py, 1.6, 1.6);
      g.fillRect(px + 4, py + 2, 1.6, 1.6);
    }
  } else if (type === 'mountain') {
    for (let i = 0; i < 5; i++) {
      const u = hash2(a * 3 + i, b + 21) - 0.5;
      const v = hash2(a + i, b * 3 + 17) - 0.5;
      g.fillStyle = 'rgba(90,84,70,0.55)';
      g.beginPath();
      g.ellipse(cx + (u - v) * HW * 0.85, cy + (u + v) * HH * 0.85, 1.8, 1.1, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (type === 'city' || type === 'hq') {
    if (mask) paintRoad(g, cx, cy, mask, th);
    diamond(g, cx, cy, PAD_SIZE);
    g.fillStyle = '#d6cfb6';
    g.fill();
    g.strokeStyle = '#a79d7e';
    g.lineWidth = 1;
    g.stroke();
  } else if (type === 'road') {
    paintRoad(g, cx, cy, mask, th);
  }
}

/** Wooden deck over a water tile, along the road it carries. */
function paintBridge(g, cx, cy, mask) {
  let arms = ROAD_DIRS.filter(([bit]) => mask & bit);
  if (arms.length === 0) arms = [ROAD_DIRS[0], ROAD_DIRS[1]];
  if (arms.length === 1) arms = [arms[0], ROAD_DIRS.find(([, dx, dy]) => dx === -arms[0][1] && dy === -arms[0][2])];
  const ends = arms.map(([, dx, dy]) => [cx + ((dx - dy) * HW) / 2, cy + ((dx + dy) * HH) / 2]);
  for (const [ex, ey] of ends) line(g, cx, cy, ex, ey, 'rgba(0,0,0,0.25)', 16, 'butt');
  for (const [ex, ey] of ends) line(g, cx, cy - 1, ex, ey - 1, '#5f4127', 14.5, 'butt');
  for (const [ex, ey] of ends) line(g, cx, cy - 1, ex, ey - 1, '#b98852', 11, 'butt');
  g.setLineDash([1, 3.2]);
  for (const [ex, ey] of ends) line(g, cx, cy - 1, ex, ey - 1, '#8a6238', 11, 'butt');
  g.setLineDash([]);
}

function paintWater(g, tiles, x, y, cx, cy, th = THEME.summer) {
  // banks of the land behind
  if (isLand(tiles, x - 1, y)) poly(g, [[cx - HW, cy], [cx, cy - HH], [cx, cy - HH + SINK + 1], [cx - HW, cy + SINK + 1]], SOIL_DARK, null);
  if (isLand(tiles, x, y - 1)) poly(g, [[cx, cy - HH], [cx + HW, cy], [cx + HW, cy + SINK + 1], [cx, cy - HH + SINK + 1]], SOIL_LIT, null);
  const wy = cy + SINK;
  diamond(g, cx, wy);
  g.fillStyle = shade(th.water, (hash2(x, y) - 0.5) * 0.08);
  g.fill();
  // deeper centre
  diamond(g, cx, wy, 0.55);
  g.fillStyle = 'rgba(24,84,160,0.28)';
  g.fill();
  // foam where water meets land
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 1.6;
  g.lineCap = 'round';
  g.beginPath();
  if (isLand(tiles, x - 1, y)) {
    g.moveTo(cx - HW + 3, wy - 0.5);
    g.lineTo(cx - 1, wy - HH + 1);
  }
  if (isLand(tiles, x, y - 1)) {
    g.moveTo(cx + 1, wy - HH + 1);
    g.lineTo(cx + HW - 3, wy - 0.5);
  }
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  if (isLand(tiles, x + 1, y)) {
    g.moveTo(cx + 3, wy + HH - 3.5);
    g.lineTo(cx + HW - 5, wy - 1.5 + 2);
  }
  if (isLand(tiles, x, y + 1)) {
    g.moveTo(cx - HW + 5, wy + 0.5);
    g.lineTo(cx - 3, wy + HH - 3.5);
  }
  g.stroke();
}

/** Earth under the two front edges of the board. */
function paintSlabSides(g, tiles, x, y, cx, cy, th) {
  const water = wet(tiles[y * SIZE + x]);
  const top = water ? SINK : 0;
  const face = (ax, ay, bx, by, lit) => {
    const soil = lit ? SOIL_LIT : SOIL_DARK;
    poly(g, [[ax, ay + top], [bx, by + top], [bx, by + SLAB], [ax, ay + SLAB]], soil, null);
    const capH = water ? 9 : 4;
    const cap = water ? (lit ? '#3b86c9' : '#2d6aa6') : (lit ? th.capLit : th.capDark);
    poly(g, [[ax, ay + top], [bx, by + top], [bx, by + top + capH], [ax, ay + top + capH]], cap, null);
    g.strokeStyle = 'rgba(0,0,0,0.16)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(ax, ay + 15);
    g.lineTo(bx, by + 15);
    g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.moveTo(ax, ay + SLAB);
    g.lineTo(bx, by + SLAB);
    g.stroke();
  };
  if (y === SIZE - 1) face(cx - HW, cy, cx, cy + HH, true);
  if (x === SIZE - 1) face(cx, cy + HH, cx + HW, cy, false);
}

let layer = { tiles: null, canvas: null };

function groundLayer(state) {
  if (layer.tiles === state.tiles) return layer.canvas;
  const c = layer.canvas ?? document.createElement('canvas');
  const BOUNDS = boundsFor(SIZE);
  const th = themeOf(state.theme);
  c.width = BOUNDS.w * LAYER_SCALE;
  c.height = BOUNDS.h * LAYER_SCALE;
  const g = c.getContext('2d');
  g.setTransform(LAYER_SCALE, 0, 0, LAYER_SCALE, -BOUNDS.x * LAYER_SCALE, -BOUNDS.y * LAYER_SCALE);
  g.clearRect(BOUNDS.x, BOUNDS.y, BOUNDS.w, BOUNDS.h);

  // soft shadow under the slab
  const far = gridToScreen(SIZE - 1, SIZE - 1);
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.moveTo(-SIZE * HW + 10, far.y / 2 + SLAB + 6);
  g.lineTo(0, far.y + HH + SLAB + 10);
  g.lineTo(SIZE * HW - 10, far.y / 2 + SLAB + 6);
  g.lineTo(0, far.y / 2);
  g.closePath();
  g.fill();

  const { tiles, seed = 0 } = state;
  for (let d = 0; d <= 2 * (SIZE - 1); d++) {
    for (let x = Math.max(0, d - SIZE + 1); x <= Math.min(d, SIZE - 1); x++) {
      const y = d - x;
      const { x: cx, y: cy } = gridToScreen(x, y);
      const type = tiles[y * SIZE + x];
      if (type === 'water') paintWater(g, tiles, x, y, cx, cy, th);
      else if (type === 'bridge') {
        paintWater(g, tiles, x, y, cx, cy, th);
        paintBridge(g, cx, cy, roadMask(tiles, x, y));
      } else {
        paintLand(g, type, cx, cy, x + seed * 31, y + seed * 17, roadMask(tiles, x, y), th);
        // beach: a sand strip along every edge that meets water
        const corners = { l: [cx - HW, cy], t: [cx, cy - HH], r: [cx + HW, cy], b: [cx, cy + HH] };
        const shore = [[-1, 0, 'l', 't'], [0, -1, 't', 'r'], [1, 0, 'r', 'b'], [0, 1, 'b', 'l']];
        for (const [dx, dy, p, q] of shore) {
          if (!isWater(tiles, x + dx, y + dy)) continue;
          const [ax, ay] = corners[p];
          const [bx, by] = corners[q];
          const k = 0.22; // strip depth, toward the tile centre
          poly(g, [[ax, ay], [bx, by], [bx + (cx - bx) * k, by + (cy - by) * k], [ax + (cx - ax) * k, ay + (cy - ay) * k]], th.sand, null);
        }
      }
      paintSlabSides(g, tiles, x, y, cx, cy, th);
    }
  }
  layer = { tiles: state.tiles, canvas: c, bounds: BOUNDS };
  return c;
}

export function drawGroundLayer(ctx, state) {
  const c = groundLayer(state);
  const b = layer.bounds;
  ctx.drawImage(c, b.x, b.y, b.w, b.h);
}

/** Moving glints on every water tile. */
export function drawWaterGlints(ctx, state, time) {
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < state.tiles.length; i++) {
    if (state.tiles[i] !== 'water') continue; // bridges hide their water
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    const { x: cx, y: cy } = gridToScreen(x, y);
    const ph = hash2(x, y) * 6.28;
    const s = Math.sin(time / 1100 + ph);
    ctx.strokeStyle = `rgba(255,255,255,${0.28 + 0.22 * s})`;
    ctx.beginPath();
    ctx.moveTo(cx - 12 + s * 4, cy + SINK - 3);
    ctx.lineTo(cx - 4 + s * 4, cy + SINK - 3);
    ctx.moveTo(cx + 3 - s * 3, cy + SINK + 3);
    ctx.lineTo(cx + 12 - s * 3, cy + SINK + 3);
    ctx.stroke();
  }
}

// ---------- standing features ----------

function tree(g, x, y, s, tone, th) {
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(x + 2.5 * s, y + 0.5, 6.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#6b4a2b';
  g.fillRect(x - 1.2 * s, y - 4 * s, 2.4 * s, 4.5 * s);
  const lit = shade(th.treeLit, tone);
  const dark = shade(th.treeDark, tone);
  for (let i = 0; i < 3; i++) {
    const top = y - (25 - i * 6.5) * s;
    const bot = y - (12.5 - i * 4.5) * s;
    const w = (4.6 + i * 2.2) * s;
    poly(g, [[x, top], [x + w, bot], [x, bot + 1.6 * s], [x - w, bot]], dark, INK, 1);
    poly(g, [[x, top], [x, bot + 1.6 * s], [x - w, bot]], lit, null);
    g.strokeStyle = th.treeSnow ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.28)';
    g.lineWidth = th.treeSnow ? 2.2 * s : 0.9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - 0.4 * s, top + 2 * s);
    g.lineTo(x - w * 0.62, bot - 1.2 * s);
    g.stroke();
  }
}

const FOREST_LAYOUTS = [
  [[-13, -1, 0.95, -0.05], [10, -4, 1.05, 0.06], [-1, 7, 1.1, 0], [14, 4, 0.8, -0.08]],
  [[-11, -4, 1.05, 0.05], [11, 0, 0.95, -0.06], [-3, 7, 1.0, 0.02], [2, -7, 0.85, -0.04]],
  [[-14, 2, 0.9, 0], [-2, -5, 1.1, 0.06], [12, -2, 1.0, -0.05], [4, 8, 1.0, 0.03]],
];

const groundShadow = (g, x, y, rx, ry) => {
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
};

/** A branching cactus: the desert's tree. */
function cactus(g, x, y, s, tone, th, arms) {
  groundShadow(g, x + 2 * s, y + 0.5, 5.5 * s, 2.2 * s);
  const lit = shade(th.treeLit, tone);
  const dark = shade(th.treeDark, tone);
  const top = y - 19 * s;
  // [x1, y1, x2, y2, width]: the trunk, then each arm as an elbow.
  const limbs = [[x, y - 1, x, top, 5 * s]];
  if (arms & 1) limbs.push([x, y - 8 * s, x - 6 * s, y - 8 * s, 3.4 * s], [x - 6 * s, y - 8 * s, x - 6 * s, y - 14 * s, 3.4 * s]);
  if (arms & 2) limbs.push([x, y - 11 * s, x + 6 * s, y - 11 * s, 3.4 * s], [x + 6 * s, y - 11 * s, x + 6 * s, y - 16.5 * s, 3.4 * s]);
  for (const [x1, y1, x2, y2, w] of limbs) line(g, x1, y1, x2, y2, INK, w + 2.2);
  for (const [x1, y1, x2, y2, w] of limbs) line(g, x1, y1, x2, y2, dark, w);
  for (const [x1, y1, x2, y2, w] of limbs) {
    if (x1 === x2) line(g, x1 - w * 0.2, y1 - 1, x2 - w * 0.2, y2 + 0.5, lit, w * 0.42);
  }
}

/** A leaning palm: the islands' tree. `lean` is -1 or 1. */
function palm(g, x, y, s, tone, th, lean) {
  groundShadow(g, x + 3 * s, y + 0.5, 6.5 * s, 2.4 * s);
  const lit = shade(th.treeLit, tone);
  const dark = shade(th.treeDark, tone);
  const tx = x + lean * 3.5 * s;
  const ty = y - 20 * s;
  const trunk = (color, width) => {
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x - lean * 2.5 * s, y - 10 * s, tx, ty);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.stroke();
  };
  trunk(INK, 4.2 * s);
  trunk('#8a6238', 2.6 * s);
  // Fronds, back ones first: [reach x, drop y, lift of the arch].
  const fronds = [[-4, -7, 3], [5, -7, 3], [-11, 3, 7], [11, 3, 7], [-7, 7, 5], [7, 7, 5], [0, 8, 2]];
  const frond = ([dx, dy, lift], color, width) => {
    g.beginPath();
    g.moveTo(tx, ty);
    g.quadraticCurveTo(tx + dx * 0.55 * s, ty + (dy * 0.2 - lift) * s, tx + dx * s, ty + dy * s);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.stroke();
  };
  for (const f of fronds) frond(f, INK, 4.4 * s);
  fronds.forEach((f, i) => frond(f, i < 2 || i === 6 ? dark : lit, 2.8 * s));
  disc(g, tx - 1.2 * s, ty + 1.5 * s, 1.5 * s, '#6b4526', INK, 0.8);
  disc(g, tx + 1.4 * s, ty + 2 * s, 1.5 * s, '#7d5330', INK, 0.8);
}

function forestArt(g, variant, th = THEME.summer) {
  const trees = [...FOREST_LAYOUTS[variant]].sort((a, b) => a[1] - b[1]);
  if (th.tree === 'cactus') {
    // Three cacti to a tile, not four: the desert is sparse.
    trees.slice(1).forEach(([x, y, s, tone], i) => cactus(g, x, y, s * 0.92, tone, th, [3, 1, 2][(i + variant) % 3]));
  } else if (th.tree === 'palm') {
    trees.slice(1).forEach(([x, y, s, tone], i) => palm(g, x, y + 2, s * 0.95, tone, th, (i + variant) % 2 ? 1 : -1));
  } else {
    for (const [x, y, s, tone] of trees) tree(g, x, y, s, tone, th);
  }
}

/** A flat-topped rock: the desert's mountain. */
function mesaArt(g, variant, c) {
  const flip = variant === 1 ? -1 : 1;
  const butte = (ox, oy, k) => {
    const P = (x, y) => [(ox + x * k) * flip, oy + y * k];
    const left = [P(-17, -22), P(-2, -16), P(-2, 13), P(-25, 5)];
    const right = [P(-2, -16), P(14, -22), P(23, 5), P(-2, 13)];
    poly(g, left, flip > 0 ? c.lit : c.dark);
    poly(g, right, flip > 0 ? c.dark : c.lit);
    poly(g, [P(-17, -22), P(-1, -28), P(14, -22), P(-2, -16)], c.top);
    // strata
    g.lineWidth = 1;
    for (const t of [0.3, 0.62]) {
      const at = ([ax, ay], [bx, by]) => [ax + (bx - ax) * t, ay + (by - ay) * t];
      const a = at(left[0], left[3]);
      const m = at(left[1], left[2]);
      const b = at(right[1], right[2]);
      g.strokeStyle = 'rgba(92,44,24,0.42)';
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(m[0], m[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
  };
  groundShadow(g, 4, 6, 25, 8);
  butte(15, 0, 0.5);
  butte(-2, 0, 1);
}

function mountainArt(g, variant, th = THEME.summer) {
  if (th.mesa) {
    mesaArt(g, variant, th.mesa);
    return;
  }
  const c = th.rock ?? ROCK;
  const flip = variant === 1 ? -1 : 1;
  const X = (v) => v * flip;
  groundShadow(g, 4, 6, 24, 8);
  const order = (pts) => pts.map(([px, py]) => [X(px), py]);
  // back peak
  poly(g, order([[4, 8], [15, -22], [27, 4], [16, 11]]), c.back);
  poly(g, order([[4, 8], [15, -22], [16, 11]]), flip > 0 ? c.backLit : c.backDark, null);
  // main peak
  poly(g, order([[-25, 5], [-4, -38], [20, 6], [-3, 13]]), flip > 0 ? c.dark : c.litAlt);
  poly(g, order([[-25, 5], [-4, -38], [-3, 13]]), flip > 0 ? c.lit : c.dark, null);
  // snow, or greenery on an island
  poly(g, order([[-4, -38], [3.5, -24], [-0.5, -27], [-3.6, -22], [-7, -26.5], [-10.5, -24.5]]), c.cap, INK, 1);
  poly(g, order([[-4, -38], [3.5, -24], [-0.5, -27], [-3.6, -22]]), flip > 0 ? c.capShade : c.cap, null);
  poly(g, order([[15, -22], [19.4, -12], [15.5, -14.5], [12, -13]]), c.capBack, INK, 0.9);
  // ridge line
  g.strokeStyle = 'rgba(26,32,48,0.55)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(X(-4), -38);
  g.lineTo(X(-3), 13);
  g.stroke();
}

function featureSprite(type, variant, dim, theme) {
  const key = `f:${type}:${variant}:${dim ? 1 : 0}:${THEME[theme] ? theme : 'summer'}`;
  if (type === 'forest') return sprite(key, 64, 52, 32, 36, (g) => forestArt(g, variant, themeOf(theme)), dim ? DIM : null);
  return sprite(key, 64, 64, 32, 44, (g) => mountainArt(g, variant, themeOf(theme)), dim ? DIM : null);
}

export function hasFeature(type) {
  return type === 'forest' || type === 'mountain';
}

export function drawFeature(ctx, type, x, y, cx, cy, alpha = 1, dim = false, theme = 'summer') {
  if (!hasFeature(type)) return;
  const variant = type === 'forest' ? Math.floor(hash2(x * 5 + 1, y * 3 + 2) * 3) : Math.floor(hash2(x + 9, y + 4) * 2);
  blit(ctx, featureSprite(type, variant, dim, theme), cx, cy, alpha);
}

/** A single tile with its feature, as a canvas for HTML panels. */
export function terrainIcon(type, size) {
  const s = sprite(`ticon:${type}`, 72, 72, 36, 46, (g) => {
    const watery = type === 'water' || type === 'bridge';
    if (watery) {
      diamond(g, 0, 3);
      g.fillStyle = THEME.summer.water;
      g.fill();
      diamond(g, 0, 3, 0.55);
      g.fillStyle = 'rgba(24,84,160,0.28)';
      g.fill();
      line(g, -12, 0, -4, 0, 'rgba(255,255,255,0.6)', 1.4);
      line(g, 3, 6, 12, 6, 'rgba(255,255,255,0.6)', 1.4);
      if (type === 'bridge') paintBridge(g, 0, 0, 3);
    } else {
      paintLand(g, type, 0, 0, 2, 3, type === 'road' ? 3 : 0);
    }
    const top = watery ? 3 : 0;
    poly(g, [[-HW, top], [0, HH + top], [0, HH + 9], [-HW, 9]], watery ? '#3b86c9' : SOIL_LIT, null);
    poly(g, [[0, HH + top], [HW, top], [HW, 9], [0, HH + 9]], watery ? '#2d6aa6' : SOIL_DARK, null);
    if (type === 'forest') forestArt(g, 0);
    else if (type === 'mountain') mountainArt(g, 0);
    else if (type === 'city' || type === 'hq') {
      g.translate(0, -4);
      buildingArt(g, type, null);
    }
  });
  return toIcon(s, size);
}
