// Composes one frame. Reads the game state and a view description; changes nothing.
//
// view: { state, cam:{zoom,x,y}, dpr, width, height (CSS px), time, viewer,
//         visible: Set|null, selectedId, moveZone: Set|null, reachZone: Set|null,
//         targets: Map<idx,{damage}>, marks: Set<idx>, cursor: idx|null,
//         pathPreview: idx[]|null, facing: Map<id,1|-1|2|-2>,
//         overrides: Map<id,{x,y,hop,dx,dy,alpha}>, hiddenIds: Set<id>,
//         effects: [], shake: {x,y}, still: bool (no ambient motion) }

import { SIZE, UNITS, CAPTURE_POINTS } from '../data.js';
import { TILE_W, TILE_H, gridToScreen } from '../iso.js';
import { drawBackdrop, drawGroundLayer, drawWaterGlints, drawFeature, hasFeature, diamond } from './terrain.js';
import { drawBuilding } from './buildings.js';
import { drawUnit, drawUnitBadges } from './units.js';
import { hqOf } from '../logic.js';
import { defaultFacing } from '../facing.js';
import { drawEffect, label } from './effects.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
// On a building tile the building sits toward the back (BUILDING_SPOT in
// buildings.js) and the unit toward the front left, so neither hides the other.
// The shift keeps the unit's feet on the building's own pad: any further and
// it seems to stand on the next tile.
const UNIT_SHIFT = { x: -8, y: 2 };
const ON_BUILDING_SCALE = 0.9; // a unit standing on a building is drawn a little smaller
const XRAY = 0.5; // a unit hidden behind tall scenery is redrawn over it at this opacity

// Tile edges as [dx, dy, ax, ay, bx, by]: the neighbour across the edge and the edge's ends.
const EDGES = [
  [1, 0, HW, 0, 0, HH],
  [-1, 0, -HW, 0, 0, -HH],
  [0, 1, 0, HH, -HW, 0],
  [0, -1, 0, -HH, HW, 0],
];

function zoneOutline(ctx, zone, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const i of zone) {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    const { x: cx, y: cy } = gridToScreen(x, y);
    for (const [dx, dy, ax, ay, bx, by] of EDGES) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && zone.has(ny * SIZE + nx)) continue;
      ctx.moveTo(cx + ax, cy + ay);
      ctx.lineTo(cx + bx, cy + by);
    }
  }
  ctx.stroke();
}

function cursorBrackets(ctx, cx, cy, time) {
  const k = 1.04 + Math.sin(time / 180) * 0.06;
  const corners = [[0, -HH], [HW, 0], [0, HH], [-HW, 0]];
  const arm = 0.3;
  for (const [color, width] of [['#1a2030', 4.5], ['#ffd34d', 2.4]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const [vx, vy] = corners[i];
      const [px, py] = corners[(i + 3) % 4];
      const [nx, ny] = corners[(i + 1) % 4];
      ctx.moveTo(cx + (vx + (px - vx) * arm) * k, cy + (vy + (py - vy) * arm) * k);
      ctx.lineTo(cx + vx * k, cy + vy * k);
      ctx.lineTo(cx + (vx + (nx - vx) * arm) * k, cy + (vy + (ny - vy) * arm) * k);
    }
    ctx.stroke();
  }
}

function pathArrow(ctx, path) {
  if (!path || path.length < 2) return;
  const pts = path.map((i) => gridToScreen(i % SIZE, Math.floor(i / SIZE)));
  const end = pts[pts.length - 1];
  const before = pts[pts.length - 2];
  const ang = Math.atan2(end.y - before.y, end.x - before.x);
  for (const [color, width] of [['rgba(26,32,48,0.85)', 8], ['#ffffff', 4.5]]) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    const s = width === 8 ? 12 : 9.5;
    ctx.beginPath();
    ctx.moveTo(end.x + Math.cos(ang) * s, end.y + Math.sin(ang) * s);
    ctx.lineTo(end.x + Math.cos(ang + 2.4) * s, end.y + Math.sin(ang + 2.4) * s);
    ctx.lineTo(end.x + Math.cos(ang - 2.4) * s, end.y + Math.sin(ang - 2.4) * s);
    ctx.closePath();
    ctx.fill();
  }
}

function crosshair(ctx, cx, cy, time) {
  const y = cy - 12;
  const r = 13 + Math.sin(time / 200) * 1.2;
  for (const [color, width] of [['rgba(26,32,48,0.9)', 4], ['#ff5a4a', 2]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, y, r, 0, Math.PI * 2);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      ctx.moveTo(cx + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
      ctx.lineTo(cx + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4));
    }
    ctx.stroke();
  }
}

export function render(ctx, view) {
  const { state, cam, dpr, width, height, visible } = view;
  const now = view.time;
  const time = view.still ? 0 : now; // ambient motion only; effects always use the real clock
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBackdrop(ctx, width * dpr, height * dpr);
  if (!state) return;
  const shake = view.shake ?? { x: 0, y: 0 };
  ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * (cam.x + shake.x), dpr * (cam.y + shake.y));
  ctx.imageSmoothingQuality = 'high';

  const canSee = (i) => visible === null || visible.has(i);
  const viewer = view.viewer;
  const overrides = view.overrides ?? new Map();
  const hiddenIds = view.hiddenIds ?? new Set();

  // ---- ground ----
  drawGroundLayer(ctx, state);
  drawWaterGlints(ctx, state, time);

  if (view.reachZone && view.reachZone.size) {
    for (const i of view.reachZone) {
      if (view.moveZone && view.moveZone.has(i)) continue;
      const { x: cx, y: cy } = gridToScreen(i % SIZE, Math.floor(i / SIZE));
      diamond(ctx, cx, cy);
      ctx.fillStyle = 'rgba(232,64,52,0.2)';
      ctx.fill();
    }
  }
  if (view.moveZone) {
    for (const i of view.moveZone) {
      const { x: cx, y: cy } = gridToScreen(i % SIZE, Math.floor(i / SIZE));
      diamond(ctx, cx, cy, 0.94);
      ctx.fillStyle = 'rgba(70,150,255,0.42)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,228,255,0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  if (view.reachZone && view.reachZone.size) {
    zoneOutline(ctx, view.reachZone, 'rgba(26,32,48,0.7)', 4.5);
    zoneOutline(ctx, view.reachZone, '#ff5a4a', 2.2);
  }
  for (const i of view.targets.keys()) {
    const { x: cx, y: cy } = gridToScreen(i % SIZE, Math.floor(i / SIZE));
    diamond(ctx, cx, cy);
    ctx.fillStyle = `rgba(232,52,44,${0.5 + Math.sin(time / 220) * 0.12})`;
    ctx.fill();
    ctx.strokeStyle = '#ffe0dc';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  if (visible !== null) {
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (visible.has(i)) continue;
      const { x: cx, y: cy } = gridToScreen(i % SIZE, Math.floor(i / SIZE));
      diamond(ctx, cx, cy, 1.02);
      ctx.fillStyle = 'rgba(14,18,28,0.55)';
      ctx.fill();
    }
  }
  const selected = view.selectedId !== null ? state.units.find((u) => u.id === view.selectedId) : null;
  if (selected && !overrides.has(selected.id)) {
    const { x: cx, y: cy } = gridToScreen(selected.x, selected.y);
    const k = 0.9 + Math.sin(time / 200) * 0.06;
    diamond(ctx, cx, cy, k);
    ctx.strokeStyle = 'rgba(26,32,48,0.8)';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  pathArrow(ctx, view.pathPreview);
  if (view.cursor !== null && view.cursor !== undefined) {
    const { x: cx, y: cy } = gridToScreen(view.cursor % SIZE, Math.floor(view.cursor / SIZE));
    cursorBrackets(ctx, cx, cy, time);
  }

  // ---- standing things, back to front ----
  const shown = (u) => !hiddenIds.has(u.id) && (overrides.has(u.id) || u.owner === viewer || canSee(u.y * SIZE + u.x));
  const unitOn = new Map();
  const items = [];
  for (const u of state.units) {
    if (!shown(u)) continue;
    const o = overrides.get(u.id);
    const x = o && o.x !== undefined ? o.x : u.x;
    const y = o && o.y !== undefined ? o.y : u.y;
    const item = { depth: x + y + 0.5, kind: 'unit', u, x, y, o };
    unitOn.set(Math.round(y) * SIZE + Math.round(x), item);
    items.push(item);
  }
  if (view.ghost) items.push({ depth: view.ghost.x + view.ghost.y + 0.6, kind: 'unit', u: view.ghost.u, x: view.ghost.x, y: view.ghost.y, o: null, ghost: true });
  const buildings = new Map(state.buildings.map((b) => [b.y * SIZE + b.x, b]));
  for (let i = 0; i < SIZE * SIZE; i++) {
    const type = state.tiles[i];
    const b = buildings.get(i);
    if (!b && !hasFeature(type)) continue;
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    // units on the three tiles behind can be partly covered by this one
    const behind = [[1, 1], [1, 0], [0, 1]]
      .filter(([dx, dy]) => x - dx >= 0 && y - dy >= 0)
      .map(([dx, dy]) => unitOn.get((y - dy) * SIZE + (x - dx)))
      .filter(Boolean);
    items.push({ depth: x + y + (b ? 0.2 : 0.1), kind: b ? 'building' : 'feature', b, type, x, y, behind, dim: !canSee(i) });
  }
  items.sort((p, q) => p.depth - q.depth);

  const hqs = [hqOf(state, 0), hqOf(state, 1)];
  // A unit that has not moved yet looks toward the enemy HQ.
  const facingOf = (u) => view.facing.get(u.id) ?? defaultFacing(u.owner, u, hqs[1 - u.owner]);
  const marksToDraw = [];
  const badges = [];
  const paintUnit = (it, alpha) => {
    const { u, o } = it;
    const { x: cx, y: cy } = gridToScreen(it.x, it.y);
    const b = buildings.get(u.y * SIZE + u.x);
    // How much of the on-building offset applies: all of it when standing on a
    // building, fading across the tile edge while moving onto or off one.
    let w = b ? 1 : 0;
    if (o && o.x !== undefined) {
      const fx = Math.floor(it.x);
      const fy = Math.floor(it.y);
      const f = Math.max(it.x - fx, it.y - fy);
      const from = buildings.has(fy * SIZE + fx) ? 1 : 0;
      const to = buildings.has(Math.ceil(it.y) * SIZE + Math.ceil(it.x)) ? 1 : 0;
      w = from + (to - from) * f;
    }
    const shift = { x: UNIT_SHIFT.x * w, y: UNIT_SHIFT.y * w };
    if (it.ghost) {
      const onBuilding = buildings.has(Math.round(it.y) * SIZE + Math.round(it.x));
      drawUnit(ctx, u, cx + (onBuilding ? UNIT_SHIFT.x : 0), cy + (onBuilding ? UNIT_SHIFT.y : 0), { facing: facingOf(u), time, alpha: 0.55, bob: false, shadow: false, scale: onBuilding ? ON_BUILDING_SCALE : 1 });
      return [cx, cy];
    }
    drawUnit(ctx, u, cx + shift.x, cy + shift.y, {
      facing: facingOf(u),
      moving: !!o && o.x !== undefined,
      time,
      done: u.done && !o,
      alpha: (o?.alpha ?? 1) * alpha,
      hop: o?.hop ?? 0,
      dx: o?.dx ?? 0,
      dy: o?.dy ?? 0,
      bob: !o,
      shadow: alpha === 1,
      scale: 1 - (1 - ON_BUILDING_SCALE) * w,
    });
    if (alpha === 1 && (o?.alpha ?? 1) >= 0.99) {
      const capturing = !o && !!b && b.capture < CAPTURE_POINTS && b.owner !== u.owner && UNITS[u.type].captures;
      badges.push([u, cx + shift.x + (o?.dx ?? 0), cy + shift.y + (o?.dy ?? 0), capturing]);
    }
    return [cx, cy];
  };
  for (const it of items) {
    if (it.kind === 'unit') {
      const [cx, cy] = paintUnit(it, 1);
      const i = it.u.y * SIZE + it.u.x;
      if (!it.o && !it.ghost && (view.marks.has(i) || view.targets.has(i))) marksToDraw.push([i, cx, cy]);
      continue;
    }
    const { x: cx, y: cy } = gridToScreen(it.x, it.y);
    if (it.kind === 'feature') drawFeature(ctx, it.type, it.x, it.y, cx, cy, 1, it.dim, state.theme);
    else drawBuilding(ctx, it.b, cx, cy, time, 1, it.dim);
    for (const hidden of it.behind) paintUnit(hidden, XRAY);
  }

  // Health and capture markers go on top of every unit, so a neighbour never hides one.
  for (const [u, bx, by, capturing] of badges) drawUnitBadges(ctx, u, bx, by, capturing);

  for (const [i, cx, cy] of marksToDraw) {
    crosshair(ctx, cx, cy, time);
    const t = view.targets.get(i);
    if (t) label(ctx, `-${t.damage}`, cx, cy - 36, '#ffffff', '#b01e1e');
  }

  for (const e of view.effects) drawEffect(ctx, e, now);
}
