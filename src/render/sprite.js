// Off-screen sprite cache. Art is drawn once at SCALE x and blitted each frame.

const SCALE = 4;
const cache = new Map();

/**
 * A sprite `w` x `h` world pixels whose origin (0,0) sits at (ox, oy) inside it.
 * `tint`, if given, is painted over the opaque pixels (used for dimmed variants).
 */
export function sprite(key, w, h, ox, oy, draw, tint = null) {
  let s = cache.get(key);
  if (s) return s;
  const c = document.createElement('canvas');
  c.width = w * SCALE;
  c.height = h * SCALE;
  const g = c.getContext('2d');
  g.scale(SCALE, SCALE);
  g.translate(ox, oy);
  draw(g);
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
