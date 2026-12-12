// Off-screen sprite cache. Art is drawn once at SCALE x and blitted each frame.

const SCALE = 4;
const cache = new Map();

/**
 * A sprite `w` x `h` world pixels whose origin (0,0) sits at (ox, oy) inside it.
 * `tint`, if given, is painted over the opaque pixels (used for dimmed variants).
 * `outline`, if given, wraps the whole silhouette in an ink line that many world pixels wide.
 */
export function sprite(key, w, h, ox, oy, draw, tint = null, outline = 0, ink = '#1a2030') {
  let s = cache.get(key);
  if (s) return s;
  const c = document.createElement('canvas');
  c.width = w * SCALE;
  c.height = h * SCALE;
  const g = c.getContext('2d');
  g.scale(SCALE, SCALE);
  g.translate(ox, oy);
  draw(g);
  if (outline > 0) {
    const art = document.createElement('canvas');
    art.width = c.width;
    art.height = c.height;
    art.getContext('2d').drawImage(c, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const r = outline * SCALE;
    for (let i = 0; i < 16; i++) g.drawImage(art, Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = ink;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(art, 0, 0);
  }
  if (tint) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = tint;
    g.fillRect(0, 0, c.width, c.height);
  }
  s = { c, w, h, ox, oy };
  cache.set(key, s);
  return s;
}

export function blit(ctx, s, x, y, alpha = 1, flip = false) {
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * alpha;
  if (flip) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.drawImage(s.c, -s.ox, -s.oy, s.w, s.h);
    ctx.restore();
  } else {
    ctx.drawImage(s.c, x - s.ox, y - s.oy, s.w, s.h);
  }
  ctx.globalAlpha = prev;
}

/** A standalone canvas (for HTML panels) showing `s` scaled to fit `size` CSS px. */
export function toIcon(s, size) {
  const c = document.createElement('canvas');
  const ratio = Math.min(3, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) || 1);
  c.width = Math.round(size * ratio);
  c.height = Math.round(size * ratio);
  c.style.width = `${size}px`;
  c.style.height = `${size}px`;
  const g = c.getContext('2d');
  const k = Math.min(c.width / s.w, c.height / s.h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(s.c, (c.width - s.w * k) / 2, (c.height - s.h * k) / 2, s.w * k, s.h * k);
  return c;
}
