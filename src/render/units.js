// Unit sprites, drawn in code facing right and mirrored for the other facing.
// Origin (0,0) is the point where the unit touches the ground.

import { MAX_HP } from '../data.js';
import { INK, FACTION, FACTION_DARK, FACTION_LIGHT, poly, rrect, disc, line } from './palette.js';
import { sprite, blit, toIcon } from './sprite.js';

const DONE_TINT = 'rgba(70,76,92,0.5)';
const SKIN = '#f3c9a2';
const STEEL = '#2c313d';
const STEEL_LIGHT = '#7d8696';

function infantryArt(g, c, dark, light) {
  // legs and boots
  rrect(g, -5, -10, 4.4, 9, 1, dark);
  rrect(g, 0.8, -10, 4.4, 9, 1, dark);
  rrect(g, -6, -2.6, 6.4, 3, 1.2, STEEL);
  rrect(g, 0.6, -2.6, 6.6, 3, 1.2, STEEL);
  // pack
  rrect(g, -9.5, -20, 4.5, 9, 1.5, '#66763f');
  // torso
  rrect(g, -6.5, -21, 13, 12, 3.2, c);
  line(g, -5.5, -12.2, 5.5, -12.2, dark, 1.6, 'butt');
  line(g, -4.5, -19, -4.5, -14, light, 1.2);
  // rifle and hands
  line(g, -3, -13.5, 12.5, -21.5, INK, 3.4);
  line(g, -3, -13.5, 12.5, -21.5, '#5a4630', 1.6);
  line(g, 6, -18.2, 12.5, -21.5, STEEL_LIGHT, 1.4);
  disc(g, 3.6, -16.4, 1.9, SKIN, INK, 0.9);
  disc(g, -1.6, -14, 1.9, SKIN, INK, 0.9);
  // head and helmet
  disc(g, 0.6, -25, 4.6, SKIN);
  g.fillStyle = INK;
  g.fillRect(2.4, -25.4, 1.3, 1.6);
  g.beginPath();
  g.arc(0.4, -26, 5.6, Math.PI, 0);
  g.lineTo(7.4, -25.4);
  g.lineTo(-5.6, -25.4);
  g.closePath();
  g.fillStyle = dark;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.2;
  g.stroke();
  line(g, -3.4, -29.4, 0.6, -30.6, light, 1.1);
}

function wheel(g, x, y, r) {
  disc(g, x, y, r, STEEL);
  disc(g, x, y, r * 0.42, STEEL_LIGHT, null);
}

function scoutArt(g, c, dark, light) {
  // roll bar and gun
  line(g, -9, -13, -9, -22, INK, 2.6);
  line(g, -9, -22, -1, -22, INK, 2.6);
  line(g, -9, -13, -9, -22, STEEL_LIGHT, 1.2);
  line(g, -9, -22, -1, -22, STEEL_LIGHT, 1.2);
  line(g, -8, -23, 3, -26, INK, 2.8);
  line(g, -8, -23, 3, -26, STEEL, 1.4);
  // driver
  disc(g, -3, -18.5, 3.6, SKIN);
  g.beginPath();
  g.arc(-3.2, -19.4, 4.4, Math.PI, 0);
  g.closePath();
  g.fillStyle = dark;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.1;
  g.stroke();
  // windshield
  poly(g, [[4, -13.5], [6.5, -21], [8.4, -21], [7.4, -13.5]], '#bfe4ff');
  // spare wheel
  wheel(g, -16, -11.5, 3.4);
  // body
  poly(g, [[-15.5, -6], [-15.5, -12], [-13.5, -14.5], [6, -14.5], [15, -12.5], [16.5, -9.5], [16.5, -6]], c);
  line(g, -13, -13, 5.5, -13, light, 1.3);
  line(g, -14.5, -8.2, 16, -8.2, dark, 1.8, 'butt');
  disc(g, 15, -10.6, 1.3, '#ffe27a', INK, 0.7);
  rrect(g, -7, -12, 6, 3.6, 0.8, dark, INK, 0.8);
  // wheels
  wheel(g, -9, -4.4, 4.9);
  wheel(g, 9.5, -4.4, 4.9);
}

function tankArt(g, c, dark, light) {
  // tracks
  rrect(g, -17, -9.5, 34, 9.8, 4.9, STEEL);
  for (const x of [-11.5, -4, 3.5, 11]) disc(g, x, -4.6, 2.5, STEEL_LIGHT, INK, 0.8);
  // hull
  poly(g, [[-16, -9.5], [-13.5, -16], [11.5, -16], [17, -9.5]], c);
  line(g, -12.5, -14.5, 10.5, -14.5, light, 1.3);
  disc(g, -8.5, -12.4, 1.7, '#ffffff', INK, 0.7);
  // barrel
  rrect(g, 5, -22.4, 15.5, 3.6, 1, dark);
  rrect(g, 19, -23.3, 3.6, 5.4, 1.2, STEEL);
  // turret
  rrect(g, -9.5, -24.5, 16.5, 9.2, 3.4, c);
  line(g, -7, -22.6, 4, -22.6, light, 1.3);
  rrect(g, -5.5, -26.6, 6.5, 2.8, 1.1, dark, INK, 1);
  line(g, -7.5, -24.5, -7.5, -31, INK, 1.1);
}

function artilleryArt(g, c, dark, light) {
  // trail
  line(g, -3, -6, -17, -1.2, INK, 4.2);
  line(g, -3, -6, -17, -1.2, STEEL_LIGHT, 2);
  // barrel
  line(g, -3, -14, 18, -27, INK, 6.4);
  line(g, -3, -14, 18, -27, dark, 4);
  line(g, -1, -15.8, 15, -25.8, light, 1);
  line(g, 15.5, -25.4, 19.5, -27.9, INK, 8);
  line(g, 16, -25.7, 19, -27.6, STEEL, 5.4);
  // breech
  rrect(g, -9.5, -17.5, 8, 6.5, 1.6, STEEL);
  // shield
  poly(g, [[-4.5, -8.5], [-2.5, -22.5], [3.6, -22.5], [6.5, -8.5]], c);
  line(g, -1.4, -20.4, -2.6, -10.5, light, 1.2);
  // wheel
  disc(g, 2.5, -6.4, 6.6, STEEL);
  g.strokeStyle = STEEL_LIGHT;
  g.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    g.beginPath();
    g.moveTo(2.5 - Math.cos(a) * 4.8, -6.4 - Math.sin(a) * 4.8);
    g.lineTo(2.5 + Math.cos(a) * 4.8, -6.4 + Math.sin(a) * 4.8);
    g.stroke();
  }
  disc(g, 2.5, -6.4, 1.8, STEEL_LIGHT, INK, 0.7);
}

const ART = { infantry: infantryArt, scout: scoutArt, tank: tankArt, artillery: artilleryArt };

function unitSprite(type, owner, done) {
  return sprite(
    `u:${type}:${owner}:${done ? 1 : 0}`,
    52, 44, 26, 38,
    (g) => ART[type](g, FACTION[owner], FACTION_DARK[owner], FACTION_LIGHT[owner]),
    done ? DONE_TINT : null,
  );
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

/**
 * opts: { facing: 1|-1, time, done, capturing, alpha, hop, dx, dy, bob }
 * `cx, cy` is the tile centre; the unit stands a little in front of it.
 */
export function drawUnit(ctx, u, cx, cy, opts = {}) {
  const { facing = 1, time = 0, done = false, capturing = false, alpha = 1, hop = 0, dx = 0, dy = 0, bob = true, shadow = true } = opts;
  const gx = cx + dx;
  const gy = cy + 5 + dy;
  const lift = hop + (bob && !done ? (Math.sin(time / 260 + u.id * 1.9) > 0 ? 1.2 : 0) : 0);

  if (shadow) {
    ctx.fillStyle = `rgba(0,0,0,${0.3 * alpha})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 14 - Math.min(6, hop * 0.3), 5 - Math.min(2, hop * 0.1), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  blit(ctx, unitSprite(u.type, u.owner, done), gx, gy - lift, alpha, facing < 0);

  if (alpha < 0.99) return;
  if (u.hp < MAX_HP) plate(ctx, gx + 13, gy - 3, String(Math.max(0, u.hp)), '#12161d', '#ffffff');
  if (capturing) {
    line(ctx, gx - 15, gy + 1, gx - 15, gy - 10, INK, 1.4);
    poly(ctx, [[gx - 15, gy - 10], [gx - 8.5, gy - 7.8], [gx - 15, gy - 5.6]], '#ffd34d', INK, 0.9);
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
