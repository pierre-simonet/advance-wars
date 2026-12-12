// Unit sprites, drawn in code. Each unit has a front view (heading down-right)
// and a back view (heading up-right); both are mirrored for the left headings.
// Soldiers are drawn as figures; vehicles are small box models in the same
// three-quarter view as the board. Origin (0,0) is the point on the ground.

import { MAX_HP } from '../data.js';
import { isBack, isFlipped } from '../facing.js';
import { INK, FACTION, FACTION_DARK, FACTION_LIGHT, shade, poly, rrect, disc, line } from './palette.js';
import { sprite, blit, toIcon } from './sprite.js';

const DONE_TINT = 'rgba(70,76,92,0.5)';
const SKIN = '#f3c9a2';
const STEEL = '#2c313d';
const STEEL_MID = '#454c5c';
const STEEL_LIGHT = '#7d8696';
const PACK = '#6b7a45';
const OUTLINE = 0.9;

function helmet(g, fill, brim, rim) {
  g.beginPath();
  g.arc(0.4, -26.4, 7.8, Math.PI, 0);
  g.lineTo(brim, rim);
  g.lineTo(-7.4, rim);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  g.stroke();
}

function helmetShine(g, light) {
  g.beginPath();
  g.arc(0.4, -26.4, 5.6, Math.PI * 1.15, Math.PI * 1.5);
  g.strokeStyle = light;
  g.lineWidth = 1.6;
  g.lineCap = 'round';
  g.stroke();
}

function legs(g, dark) {
  rrect(g, -6.5, -3.6, 6.6, 3.8, 1.6, STEEL);
  rrect(g, 0.8, -3.6, 7, 3.8, 1.6, STEEL);
  rrect(g, -5.4, -9, 4.6, 6.4, 1.2, dark);
  rrect(g, 1.2, -9, 4.6, 6.4, 1.2, dark);
}

// Frame 1 of a soldier lifts everything above the legs a little: breathing
// when idle, a step when walking.
const BREATH = -0.9;

function infantryFront(g, c, dark, light, frame) {
  legs(g, dark);
  g.translate(0, frame ? BREATH : 0);
  rrect(g, -11, -18.5, 5.5, 9, 2, PACK);
  rrect(g, -7, -19, 14, 11.5, 4, c);
  line(g, -6.2, -9.8, 6.2, -9.8, dark, 2, 'butt');
  line(g, -4.6, -16.4, -4.6, -12.6, light, 1.6);
  // rifle and hands
  line(g, -5, -11.5, 14, -19.5, INK, 4.2);
  line(g, -5, -11.5, 14, -19.5, '#7a5a36', 2.2);
  line(g, 6.5, -16.4, 14, -19.5, STEEL_LIGHT, 2);
  disc(g, 4, -15.2, 2.3, SKIN, INK, 1);
  disc(g, -2.6, -12.4, 2.3, SKIN, INK, 1);
  // head
  disc(g, 1, -25, 6.6, SKIN);
  rrect(g, 4.3, -26.2, 1.7, 2.9, 0.8, INK, null);
  disc(g, 5.4, -22.4, 1.2, '#f0a58a', null);
  helmet(g, c, 10.6, -25.4);
  line(g, -6.6, -27, 8.4, -27, dark, 1.8, 'butt');
  helmetShine(g, light);
}

function infantryBack(g, c, dark, light, frame) {
  const up = frame ? BREATH : 0;
  // the rifle is carried in front, so only its end shows past the shoulder
  line(g, 3, -13 + up, 13.5, -23.5 + up, INK, 4.2);
  line(g, 3, -13 + up, 13.5, -23.5 + up, '#7a5a36', 2.2);
  line(g, 8.5, -18.5 + up, 13.5, -23.5 + up, STEEL_LIGHT, 2);
  legs(g, dark);
  g.translate(0, up);
  rrect(g, -7, -19, 14, 11.5, 4, c);
  line(g, -6.2, -9.8, 6.2, -9.8, dark, 2, 'butt');
  disc(g, 6.4, -14.6, 2.2, SKIN, INK, 1);
  // pack
  rrect(g, -5.4, -19.4, 10, 9, 2.2, PACK);
  line(g, -3.4, -15.6, 2.6, -15.6, shade(PACK, -0.3), 1.2);
  rrect(g, -3.6, -21.6, 6.4, 3, 1.4, shade(PACK, 0.2));
  // head, seen from behind
  disc(g, 1, -25, 6.6, SKIN);
  helmet(g, c, 8.4, -23);
  line(g, -6.6, -24.6, 7.6, -24.6, dark, 1.8, 'butt');
  helmetShine(g, light);
}

/**
 * Drawing tools for a box model. Model axes: f = forward, s = sideways, z = up.
 * From the front the model heads down-right; from the back it heads up-right.
 * Either way the faces that show are the top, the +s side, and the front (front
 * view) or the rear (back view).
 */
function rig(g, back, frame = 0) {
  const CY = -6;
  const V = back
    ? (f, s, z) => [s + f, CY + (s - f) / 2 - z]
    : (f, s, z) => [f - s, CY + (f + s) / 2 - z];
  const seg = (p, q, color, width) => line(g, p[0], p[1], q[0], q[1], color, width);
  const pipe = (p, q, color, width) => {
    seg(p, q, INK, width + 2.4);
    seg(p, q, color, width);
  };
  const quad = (pts, fill) => poly(g, pts, fill, INK, 1);
  const box = (f0, f1, s0, s1, z0, z1, col) => {
    const side = [V(f0, s1, z0), V(f1, s1, z0), V(f1, s1, z1), V(f0, s1, z1)];
    if (back) {
      quad(side, shade(col, -0.32));
      quad([V(f0, s0, z0), V(f0, s1, z0), V(f0, s1, z1), V(f0, s0, z1)], col);
    } else {
      quad([V(f1, s0, z0), V(f1, s1, z0), V(f1, s1, z1), V(f1, s0, z1)], shade(col, -0.32));
      quad(side, col);
    }
    quad([V(f0, s0, z1), V(f1, s0, z1), V(f1, s1, z1), V(f0, s1, z1)], shade(col, 0.3));
  };
  // A wheel standing upright; `slope` is how its plane leans on screen.
  const round = (p, r, slope, hub = STEEL_LIGHT) => {
    g.save();
    g.translate(p[0], p[1]);
    g.transform(1, slope, 0, 1, 0, 0);
    disc(g, 0, 0, r, STEEL, INK, 1);
    disc(g, 0, 0, r * 0.45, hub, null);
    // one spoke, a quarter turn further on the second frame, so the wheel reads as rolling
    const a = frame ? Math.PI * 0.75 : Math.PI * 0.25;
    line(g, -Math.cos(a) * r * 0.78, -Math.sin(a) * r * 0.78, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, STEEL_MID, Math.max(0.8, r * 0.2));
    disc(g, 0, 0, r * 0.2, hub, null);
    g.restore();
  };
  const wheel = (f, s, z, r) => round(V(f, s, z), r, back ? -0.5 : 0.5);
  const dot = (p, r, fill) => disc(g, p[0], p[1], r, fill, INK, 0.7);
  return { V, seg, pipe, quad, box, round, wheel, dot };
}

function scoutArt(g, c, dark, light, back, frame) {
  const { V, seg, quad, box, round, wheel, dot } = rig(g, back, frame);
  const windshield = () => quad([V(4, -5.5, 8.5), V(4, 5.5, 8.5), V(4, 5.5, 15), V(4, -5.5, 15)], 'rgba(191,228,255,0.85)');
  const driver = () => {
    const h = V(0, 0, frame ? 14.1 : 13.5); // the driver bounces with the engine
    disc(g, h[0], h[1], 3.6, SKIN);
    g.beginPath();
    g.arc(h[0] - 0.2, h[1] - 0.8, 4.3, Math.PI, 0);
    if (back) {
      g.lineTo(h[0] + 4.1, h[1] + 1.4);
      g.lineTo(h[0] - 4.5, h[1] + 1.4);
    }
    g.closePath();
    g.fillStyle = dark;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.stroke();
  };
  const rollBar = () => {
    const pts = [V(-4, -5.5, 8.5), V(-4, -5.5, 17), V(-4, 5.5, 17), V(-4, 5.5, 8.5)];
    for (let i = 0; i < 3; i++) seg(pts[i], pts[i + 1], INK, 2.4);
    seg(pts[1], pts[2], STEEL_LIGHT, 1);
  };
  if (!back) wheel(7, -6, 3.6, 4);
  box(-11, 11, -6, 6, 3, 8.5, c);
  seg(V(-9, 6, 6.8), V(9, 6, 6.8), light, 1.2);
  if (back) {
    windshield();
    driver();
    box(-11, -4, -6, 6, 8.5, 11.5, dark);
    rollBar();
    round(V(-11, 0, 8), 3.6, 0.5, STEEL_MID);
    dot(V(-11, -4.6, 5.2), 1.2, '#ff6b5e');
    dot(V(-11, 4.6, 5.2), 1.2, '#ff6b5e');
  } else {
    box(-11, -4, -6, 6, 8.5, 11.5, dark);
    rollBar();
    driver();
    windshield();
    dot(V(11, -3.4, 6), 1.4, '#ffe27a');
    dot(V(11, 3.4, 6), 1.4, '#ffe27a');
  }
  wheel(-6.5, 6, 3.6, 4.4);
  wheel(6.5, 6, 3.6, 4.4);
}

function tankArt(g, c, dark, light, back, frame) {
  const { V, seg, pipe, box, dot } = rig(g, back, frame);
  const barrel = () => {
    pipe(V(5, 0, 14), V(19, 0, 15), dark, 3);
    seg(V(17.8, 0, 14.9), V(19.6, 0, 15), INK, 6.8);
    seg(V(18.1, 0, 14.9), V(19.3, 0, 15), STEEL, 4.4);
  };
  box(-12, 12, -8.5, -4.5, 0, 5.5, STEEL_MID);
  box(-12, 12, 4.5, 8.5, 0, 5.5, STEEL_MID);
  // road wheels and tread marks shift half a step on the second frame: the tracks roll
  const roll = frame ? 2.75 : 0;
  for (const f of [-10.5, -5, 0.5, 6]) dot(V(f + roll, 8.5, 2.6), 1.7, STEEL_LIGHT);
  for (const f of [-9.5, -4, 1.5, 7]) seg(V(f + roll, 8.5, 0.5), V(f + roll, 8.5, 1.5), STEEL, 0.9);
  box(-11, 11, -8.5, 8.5, 5.5, 10.5, c);
  seg(V(-9, 8.5, 9), V(9, 8.5, 9), light, 1.2);
  if (back) barrel();
  box(-6, 5, -5, 5, 10.5, 17, c);
  if (!back) barrel();
  const hatch = V(-0.5, 0, 17);
  g.save();
  g.translate(hatch[0], hatch[1]);
  g.scale(1, 0.5);
  disc(g, 0, 0, 3.2, dark, INK, 1);
  g.restore();
  dot(V(-1, 5, 13.6), 1.7, '#ffffff');
  const tip = V(-5, -4, 25);
  seg(V(-5, -4, 17), [tip[0] + (frame ? 1 : 0), tip[1]], INK, 1.1); // the aerial sways
}

function artilleryArt(g, c, dark, light, back, frame) {
  const { V, seg, pipe, quad, box, wheel } = rig(g, back, frame);
  const trail = () => {
    for (const s of [-6, 6]) {
      seg(V(-3, 0, 3), V(-16, s, 0), INK, 4);
      seg(V(-3, 0, 3), V(-16, s, 0), STEEL_LIGHT, 2);
    }
  };
  const barrel = () => {
    // seen from the front the barrel is foreshortened, so it is drawn longer there
    const [f, z0] = back ? [10, 27] : [15, 31];
    const z = z0 + (frame ? 1.2 : 0); // the crew keeps adjusting the elevation
    const at = (t) => V(2 + (f - 2) * t, 0, 14.5 + (z - 14.5) * t);
    pipe(at(0), at(1), c, 4.2);
    seg(at(0.14), at(0.78), light, 1.1);
    seg(at(0.9), at(1.04), INK, 7.6);
    seg(at(0.92), at(1.02), STEEL, 5);
  };
  const shield = () => {
    quad([V(2, -5.5, 7), V(2, 5.5, 7), V(2, 5.5, 19), V(2, -5.5, 19)], back ? dark : c);
    if (!back) seg(V(2, 4, 17.4), V(2, 4, 8.8), light, 1.4);
  };
  const body = () => {
    box(-7, 2, -4.5, 4.5, 3, 9.5, STEEL_MID);
    pipe(V(-6, 0, 9.5), V(2, 0, 14.5), STEEL, 4.4);
  };
  if (back) {
    wheel(-1, -9.5, 5.6, 5.6);
    barrel();
    shield();
    body();
    trail();
  } else {
    trail();
    wheel(-1, -9.5, 5.6, 5.6);
    body();
    shield();
    barrel();
  }
  wheel(-1, 9.5, 5.6, 6);
}

const ART = {
  infantry: (g, c, dark, light, back, frame) => (back ? infantryBack : infantryFront)(g, c, dark, light, frame),
  scout: scoutArt,
  tank: tankArt,
  artillery: artilleryArt,
};

function unitSprite(type, owner, done, back = false, frame = 0) {
  return sprite(
    `u:${type}:${owner}:${done ? 1 : 0}:${back ? 1 : 0}:${frame}`,
    60, 56, 30, 48,
    (g) => ART[type](g, FACTION[owner], FACTION_DARK[owner], FACTION_LIGHT[owner], back, frame),
    done ? DONE_TINT : null,
    OUTLINE,
    INK,
  );
}

/**
 * Builds every unit drawing ahead of time, a few per tick, so the first time a
 * view or frame is needed in play does not cost a visible pause.
 */
export function warmUnitSprites(later = (fn) => setTimeout(fn, 40)) {
  const jobs = [];
  for (const type of Object.keys(ART)) {
    for (const owner of [0, 1]) {
      for (const back of [false, true]) {
        for (const frame of [0, 1]) jobs.push(() => unitSprite(type, owner, false, back, frame));
      }
    }
  }
  const step = () => {
    for (let i = 0; i < 2 && jobs.length; i++) jobs.shift()();
    if (jobs.length) later(step);
  };
  later(step);
}

function plate(ctx, x, y, text, bg, fg) {
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - 5.5, y - 6, 11, 12, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = '800 10px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

// On the board a unit is drawn smaller than its artwork, so neighbours on
// adjacent tiles do not pile up. Panels and the close-up use the full size.
const BOARD_SCALE = { infantry: 0.86, scout: 0.8, tank: 0.8, artillery: 0.8 };

/**
 * opts: { facing: 1|-1 front, 2|-2 back (see facing.js), time, done, alpha, hop, dx, dy, bob, moving, shadow, scale }
 * Each unit has two frames: they alternate slowly while it idles (`bob`) and quickly while it moves.
 * `cx, cy` is the tile centre; the unit stands a little in front of it.
 * Health and capture markers are separate (drawUnitBadges) so they can go on top of every unit.
 */
export function drawUnit(ctx, u, cx, cy, opts = {}) {
  const { facing = 1, time = 0, done = false, alpha = 1, hop = 0, dx = 0, dy = 0, bob = true, moving = false, shadow = true, scale = 1 } = opts;
  const k = (BOARD_SCALE[u.type] ?? 0.82) * scale;
  const gx = cx + dx;
  const gy = cy + 7 + dy;
  const lift = hop;
  let frame = 0;
  if (moving) frame = Math.floor(time / 110) % 2;
  else if (bob && !done) frame = Math.sin(time / 300 + u.id * 1.9) > 0 ? 1 : 0;

  if (shadow) {
    ctx.fillStyle = `rgba(0,0,0,${0.3 * alpha})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, (14 - Math.min(6, hop * 0.3)) * k, (5 - Math.min(2, hop * 0.1)) * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(gx, gy - lift);
  ctx.scale(k, k);
  ctx.imageSmoothingQuality = 'high';
  blit(ctx, unitSprite(u.type, u.owner, done, isBack(facing), frame), 0, 0, alpha, isFlipped(facing));
  ctx.restore();
}

/** Health plate and capture flag for the unit on the tile centred at (cx, cy), at the tile's lower corners. */
export function drawUnitBadges(ctx, u, cx, cy, capturing) {
  if (u.hp < MAX_HP) plate(ctx, cx + 15, cy + 8, String(Math.max(0, u.hp)), '#12161d', '#ffffff');
  if (capturing) {
    const fx = cx - 17;
    const fy = cy + 12;
    line(ctx, fx, fy, fx, fy - 11, INK, 1.4);
    poly(ctx, [[fx, fy - 11], [fx + 6.5, fy - 8.8], [fx, fy - 6.6]], '#ffd34d', INK, 0.9);
  }
}

/** The bare sprite at any scale, standing on (x, y). For the battle close-up. */
export function paintUnitArt(ctx, type, owner, x, y, scale = 1, flip = false, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  blit(ctx, unitSprite(type, owner, false), 0, 0, alpha, flip);
  ctx.restore();
}

export function unitIcon(type, owner, size) {
  return toIcon(unitSprite(type, owner, false), size);
}
