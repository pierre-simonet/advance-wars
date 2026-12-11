// Colours and small drawing helpers shared by the renderers.

export const FACTION = ['#2f6fed', '#e0453a'];
export const FACTION_DARK = ['#1d469c', '#9c2a23'];
export const FACTION_LIGHT = ['#7fb0ff', '#ff9085'];
export const FACTION_NAME = ['Blue', 'Red'];
export const NEUTRAL = '#c9ced8';
export const NEUTRAL_DARK = '#8b93a3';
export const INK = '#1a2030';

export const ownerColor = (owner) => (owner === null || owner === undefined ? NEUTRAL : FACTION[owner]);
export const ownerDark = (owner) => (owner === null || owner === undefined ? NEUTRAL_DARK : FACTION_DARK[owner]);

if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function roundRect(x, y, w, h) {
    this.rect(x, y, w, h);
  };
}

/** Lighten (amount > 0) or darken (amount < 0) a #rrggbb colour. amount in -1..1. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => {
    const t = amount < 0 ? 0 : 255;
    return Math.round(v + (t - v) * Math.abs(amount));
  };
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Deterministic 0..1 value from two integers. */
export function hash2(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function poly(g, pts, fill, stroke = INK, width = 1.2) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.stroke();
  }
}

export function rrect(g, x, y, w, h, r, fill, stroke = INK, width = 1.2) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  }
}

export function disc(g, x, y, r, fill, stroke = INK, width = 1.2) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  }
}

export function line(g, x1, y1, x2, y2, color, width, cap = 'round') {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = cap;
  g.stroke();
}
