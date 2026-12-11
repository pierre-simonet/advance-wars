// Canvas drawing. Reads the game state and a view description; changes nothing.

import { SIZE, UNITS, CAPTURE_POINTS, MAX_HP } from './data.js';
import { TILE_W, TILE_H, gridToScreen } from './iso.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;

export const FACTION = ['#2f6fed', '#e0453a'];
export const FACTION_NAME = ['Blue', 'Red'];
const NEUTRAL = '#d9dde3';
const BG = '#161b24';

const GROUND = {
  plains: '#8dbb68',
  forest: '#79ab5c',
  mountain: '#a9a493',
  water: '#4f8fcf',
  road: '#8dbb68',
  city: '#9aa66f',
  hq: '#9aa66f',
};
const ROAD = '#dccb9b';

function diamond(ctx, cx, cy) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - HH);
  ctx.lineTo(cx + HW, cy);
  ctx.lineTo(cx, cy + HH);
  ctx.lineTo(cx - HW, cy);
  ctx.closePath();
}

function drawGround(ctx, state, x, y, cx, cy) {
  const type = state.tiles[y * SIZE + x];
  diamond(ctx, cx, cy);
  ctx.fillStyle = GROUND[type];
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (type === 'road' || type === 'city' || type === 'hq') {
    const linked = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) return false;
      const t = state.tiles[ny * SIZE + nx];
      return t === 'road' || t === 'city' || t === 'hq';
    };
    // Butt caps: a round cap would spill into the next tile and show through its fog.
    ctx.strokeStyle = ROAD;
    ctx.fillStyle = ROAD;
    ctx.lineWidth = 9;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!linked(x + dx, y + dy)) continue;
      if (type !== 'road' && state.tiles[(y + dy) * SIZE + x + dx] !== 'road') continue;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + ((dx - dy) * HW) / 2, cy + ((dx + dy) * HH) / 2);
    }
    ctx.stroke();
    if (type === 'road') {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawFeature(ctx, type, cx, cy) {
  if (type === 'forest') {
    for (const [ox, oy, s] of [[-11, 1, 1], [9, -2, 1.15], [0, 7, 0.9]]) {
      ctx.fillStyle = '#3e7d3c';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 17 * s);
      ctx.lineTo(cx + ox + 7 * s, cy + oy);
      ctx.lineTo(cx + ox - 7 * s, cy + oy);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'mountain') {
    ctx.fillStyle = '#7b7466';
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy + 6);
    ctx.lineTo(cx - 2, cy - 22);
    ctx.lineTo(cx + 20, cy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f1f1ee';
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 22);
    ctx.lineTo(cx + 4.3, cy - 14);
    ctx.lineTo(cx - 7.1, cy - 14);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'water') {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 2);
    ctx.lineTo(cx - 3, cy - 2);
    ctx.moveTo(cx + 2, cy + 4);
    ctx.lineTo(cx + 12, cy + 4);
    ctx.stroke();
  }
}

function drawBuilding(ctx, b, cx, cy) {
  const color = b.owner === null ? NEUTRAL : FACTION[b.owner];
  const isHq = b.type === 'hq';
  const w = isHq ? 26 : 20;
  const h = isHq ? 20 : 14;
  const left = cx - w / 2;
  const top = cy + 4 - h;
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.fill();
  ctx.stroke();
  // Roof
  ctx.beginPath();
  ctx.moveTo(left - 3, top);
  ctx.lineTo(cx, top - 8);
  ctx.lineTo(left + w + 3, top);
  ctx.closePath();
  ctx.fillStyle = '#3a4252';
  ctx.fill();
  if (isHq) {
    // A star marks the HQ. Kept low so it does not hide the unit behind it.
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('\u2605', cx, top + h / 2 + 1);
  }
  if (b.capture < CAPTURE_POINTS) {
    const bw = 30;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(cx - bw / 2 - 1, cy + 8, bw + 2, 6);
    ctx.fillStyle = '#ffd34d';
    ctx.fillRect(cx - bw / 2, cy + 9, (bw * b.capture) / CAPTURE_POINTS, 4);
  }
}

function drawUnit(ctx, u, cx, cy, { selected, dim }) {
  const spec = UNITS[u.type];
  const uy = cy - 9;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = dim ? 0.6 : 1;
  ctx.beginPath();
  ctx.arc(cx, uy, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = FACTION[u.owner];
  ctx.fill();
  if (dim) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
  }
  ctx.lineWidth = selected ? 3 : 1.75;
  ctx.strokeStyle = selected ? '#ffd34d' : '#ffffff';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.letter, cx, uy + 0.5);
  ctx.globalAlpha = 1;

  if (u.hp < MAX_HP) {
    ctx.fillStyle = '#12161d';
    ctx.beginPath();
    ctx.arc(cx + 11, uy + 9, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(String(u.hp), cx + 11, uy + 9.5);
  }
}

/**
 * view: { state, cam:{zoom,x,y}, dpr, width, height (CSS px),
 *         visible: Set|null, selectedId, reach: Set|null, targets: Map<idx,{damage}>,
 *         cursor: idx|null, anim: {id, x, y}|null, effects: [{x, y, text, color, age}] }
 */
export function render(ctx, view) {
  const { state, cam, dpr, width, height, visible } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width * dpr, height * dpr);
  if (!state) return;
  ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * cam.x, dpr * cam.y);

  const unitsAt = new Map(state.units.map((u) => [u.y * SIZE + u.x, u]));
  const buildingsAt = new Map(state.buildings.map((b) => [b.y * SIZE + b.x, b]));
  const canSee = (i) => visible === null || visible.has(i);
  const viewer = view.viewer;

  // Pass 1: ground and overlays. Pass 2: things that stand up.
  // Both passes go in (x + y) order so nearer tiles paint over farther ones.
  for (let pass = 0; pass < 2; pass++) {
    for (let d = 0; d <= 2 * (SIZE - 1); d++) {
      for (let x = Math.max(0, d - SIZE + 1); x <= Math.min(d, SIZE - 1); x++) {
        const y = d - x;
        const i = y * SIZE + x;
        const { x: cx, y: cy } = gridToScreen(x, y);

        if (pass === 0) {
          drawGround(ctx, state, x, y, cx, cy);
          if (view.reach && view.reach.has(i)) {
            diamond(ctx, cx, cy);
            ctx.fillStyle = 'rgba(255,255,255,0.38)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          if (view.targets.has(i)) {
            diamond(ctx, cx, cy);
            ctx.fillStyle = 'rgba(224,48,48,0.55)';
            ctx.fill();
            ctx.strokeStyle = '#ffdddd';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          if (!canSee(i)) {
            diamond(ctx, cx, cy);
            ctx.fillStyle = 'rgba(16,20,28,0.55)';
            ctx.fill();
          }
          if (view.cursor === i) {
            diamond(ctx, cx, cy);
            ctx.strokeStyle = '#ffd34d';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          continue;
        }

        drawFeature(ctx, state.tiles[i], cx, cy);
        const b = buildingsAt.get(i);
        if (b) drawBuilding(ctx, b, cx, cy);
        const u = unitsAt.get(i);
        if (u && (!view.anim || view.anim.id !== u.id) && (u.owner === viewer || canSee(i))) {
          drawUnit(ctx, u, cx, cy, { selected: u.id === view.selectedId, dim: u.done });
          const t = view.targets.get(i);
          if (t) label(ctx, `-${t.damage}`, cx, cy - 30, '#ffffff', '#b01e1e');
        }
      }
    }
  }

  if (view.anim) {
    const u = state.units.find((k) => k.id === view.anim.id);
    const i = Math.round(view.anim.y) * SIZE + Math.round(view.anim.x);
    if (u && (u.owner === viewer || canSee(i))) {
      const p = gridToScreen(view.anim.x, view.anim.y);
      drawUnit(ctx, u, p.x, p.y, { selected: false, dim: false });
    }
  }

  for (const e of view.effects) {
    const p = gridToScreen(e.x, e.y);
    ctx.globalAlpha = Math.max(0, 1 - e.age * e.age);
    label(ctx, e.text, p.x, p.y - 30 - e.age * 16, '#ffffff', e.color);
    ctx.globalAlpha = 1;
  }
}

function label(ctx, text, x, y, fg, bg) {
  ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 9, w, 18, 6);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(text, x, y + 0.5);
}
