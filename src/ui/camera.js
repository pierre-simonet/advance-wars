// Camera (pan, zoom, fit) and pointer input for the board canvas.

import { SIZE } from '../data.js';
import { TILE_W, TILE_H, gridToScreen, viewToWorld, worldToView, zoomAt } from '../iso.js';

const TAP_SLOP = 8; // px a pointer may travel and still count as a tap
// The board size follows the match, so these are read when needed.
const mapW = () => SIZE * TILE_W;
const mapH = () => SIZE * TILE_H;
const mapCenter = () => gridToScreen((SIZE - 1) / 2, (SIZE - 1) / 2);
const START_ZOOM = 0.8; // below this, tiles get too small to tap on a phone

/** hooks: { onTap(vx, vy), onChange(), hasMatch(), home() -> {x, y} tile to open on } */
export function createCamera(canvas, stage, hooks) {
  const c = { cam: { zoom: 1, x: 0, y: 0 }, viewW: 0, viewH: 0, dpr: 1, fitZoom: 1 };
  let glide = null; // world point the camera is easing toward

  const centerOn = (wx, wy) => {
    c.cam.x = c.viewW / 2 - wx * c.cam.zoom;
    c.cam.y = c.viewH / 2 - wy * c.cam.zoom;
  };

  const clamp = () => {
    c.cam.zoom = Math.min(Math.max(c.cam.zoom, c.fitZoom * 0.9), Math.max(2.6, c.fitZoom * 2));
    const m = viewToWorld(c.cam, c.viewW / 2, c.viewH / 2);
    // Keep the board filling the view: the centre may not get closer to a board
    // edge than 30% of the view, unless the whole board is smaller than that.
    const range = (lo, hi, pad) => (lo + pad <= hi - pad ? [lo + pad, hi - pad] : [(lo + hi) / 2, (lo + hi) / 2]);
    const [x0, x1] = range(-mapW() / 2, mapW() / 2, (c.viewW * 0.3) / c.cam.zoom);
    const [y0, y1] = range(-TILE_H / 2, mapH() + 16, (c.viewH * 0.3) / c.cam.zoom);
    centerOn(Math.min(Math.max(m.x, x0), x1), Math.min(Math.max(m.y, y0), y1));
  };

  const computeFit = () => {
    c.fitZoom = Math.min(c.viewW / (mapW() + 24), c.viewH / (mapH() + 96));
  };

  c.fit = () => {
    glide = null;
    computeFit();
    c.cam.zoom = c.fitZoom;
    centerOn(mapCenter().x, mapCenter().y + 2);
  };

  /** Opening view: the whole map if tiles stay tappable, otherwise zoomed in on the middle. */
  c.start = () => {
    glide = null;
    computeFit();
    if (c.fitZoom >= START_ZOOM) {
      c.fit();
      return;
    }
    // Too big to show whole: open on the player's own corner.
    c.cam.zoom = START_ZOOM;
    const home = hooks.home ? hooks.home() : null;
    const w = home ? gridToScreen(home.x, home.y) : mapCenter();
    centerOn(w.x, w.y - 40);
    clamp();
  };

  c.isFit = () => Math.abs(c.cam.zoom - c.fitZoom) < 1e-6;

  c.focus = (x, y) => {
    const w = gridToScreen(x, y);
    centerOn(w.x, w.y);
    clamp();
  };

  /** Eases the camera until the tile is comfortably on screen. `force` centres it even if visible. */
  c.ensureVisible = (x, y, force = false) => {
    const w = gridToScreen(x, y);
    const v = worldToView(c.cam, w.x, w.y);
    const mx = Math.min(70, c.viewW * 0.2);
    const my = Math.min(90, c.viewH * 0.2);
    if (force || v.x < mx || v.y < my || v.x > c.viewW - mx || v.y > c.viewH - my) glide = { x: w.x, y: w.y };
  };

  /** Advances a pan in progress. Called once per frame. */
  c.update = () => {
    if (!glide) return;
    const m = viewToWorld(c.cam, c.viewW / 2, c.viewH / 2);
    const dx = glide.x - m.x;
    const dy = glide.y - m.y;
    if (Math.hypot(dx, dy) < 1) {
      glide = null;
      return;
    }
    const before = { x: c.cam.x, y: c.cam.y };
    const step = hooks.instant && hooks.instant() ? 1 : 0.2; // no easing when animations are off
    centerOn(m.x + dx * step, m.y + dy * step);
    clamp();
    if (Math.abs(c.cam.x - before.x) + Math.abs(c.cam.y - before.y) < 0.05) glide = null; // clamped: as close as it gets
  };

  /** Centre of a tile in stage CSS pixels. */
  c.tileToView = (x, y) => {
    const w = gridToScreen(x, y);
    return worldToView(c.cam, w.x, w.y);
  };

  c.resize = () => {
    const rect = stage.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const first = c.viewW === 0;
    const wasFit = c.isFit();
    const center = first ? null : viewToWorld(c.cam, c.viewW / 2, c.viewH / 2);
    c.viewW = rect.width;
    c.viewH = rect.height;
    c.dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(c.viewW * c.dpr);
    canvas.height = Math.round(c.viewH * c.dpr);
    computeFit();
    if (first) {
      if (hooks.hasMatch()) c.start();
      else c.fit();
    } else if (wasFit) {
      c.fit();
    } else {
      centerOn(center.x, center.y);
      clamp();
    }
    hooks.onChange();
  };

  // ---------- pointers ----------
  const pointers = new Map();
  let gesture = null;

  const localPoint = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pinchInfo = () => {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  canvas.addEventListener('pointerdown', (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // synthetic pointers cannot be captured
    }
    const p = localPoint(e);
    pointers.set(e.pointerId, { x: p.x, y: p.y, startX: p.x, startY: p.y });
    glide = null; // the player's hand wins over an automatic pan
    if (pointers.size === 1) {
      gesture = { moved: false, pinch: null };
    } else if (pointers.size === 2 && gesture) {
      gesture.moved = true; // a second finger means this is not a tap
      gesture.pinch = pinchInfo();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p || !gesture) return;
    const now = localPoint(e);
    const dx = now.x - p.x;
    const dy = now.y - p.y;
    p.x = now.x;
    p.y = now.y;

    if (pointers.size >= 2) {
      const next = pinchInfo();
      const prev = gesture.pinch ?? next;
      if (prev.dist > 0 && next.dist > 0) c.cam = zoomAt(c.cam, next.mid.x, next.mid.y, c.cam.zoom * (next.dist / prev.dist));
      c.cam.x += next.mid.x - prev.mid.x;
      c.cam.y += next.mid.y - prev.mid.y;
      gesture.pinch = next;
      clamp();
      hooks.onChange();
      return;
    }

    if (!gesture.moved && Math.hypot(now.x - p.startX, now.y - p.startY) > TAP_SLOP) gesture.moved = true;
    if (gesture.moved) {
      c.cam.x += dx;
      c.cam.y += dy;
      clamp();
      hooks.onChange();
    }
  });

  const pointerEnd = (e, cancelled) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    const tap = !cancelled && pointers.size === 0 && gesture && !gesture.moved;
    if (pointers.size < 2 && gesture) gesture.pinch = null;
    if (pointers.size === 0) gesture = null;
    if (tap) hooks.onTap(p.x, p.y);
  };
  canvas.addEventListener('pointerup', (e) => pointerEnd(e, false));
  canvas.addEventListener('pointercancel', (e) => pointerEnd(e, true));

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = localPoint(e);
    glide = null;
    c.cam = zoomAt(c.cam, p.x, p.y, c.cam.zoom * Math.exp(-e.deltaY * 0.0015));
    clamp();
    hooks.onChange();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('resize', c.resize);
  window.addEventListener('orientationchange', () => setTimeout(c.resize, 150));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', c.resize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(c.resize).observe(stage);

  return c;
}
