// Short-lived visual effects. Each effect is { kind, x, y, t0, dur, ... } with
// x, y in grid coordinates (fractions allowed). Drawing changes nothing.

import { gridToScreen } from '../iso.js';
import { hash2 } from './palette.js';

export function label(ctx, text, x, y, fg, bg, size = 12) {
  ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 10;
  const h = size + 6;
  ctx.fillStyle = bg;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.fillText(text, x, y + 0.5);
}

const ease = (t) => 1 - (1 - t) * (1 - t);

export function drawEffect(ctx, e, now) {
  const t = Math.min(1, Math.max(0, (now - e.t0) / e.dur));
  if (now < e.t0) return;
  const p = gridToScreen(e.x, e.y);
  const prev = ctx.globalAlpha;

  switch (e.kind) {
    case 'text': {
      ctx.globalAlpha = Math.max(0, 1 - t * t * t);
      const pop = t < 0.15 ? 0.7 + (t / 0.15) * 0.5 : 1.2 - Math.min(0.2, (t - 0.15) * 1.2);
      label(ctx, e.text, p.x, p.y - 34 - ease(t) * 14, '#ffffff', e.color ?? '#b01e1e', Math.round(13 * pop));
      break;
    }
    case 'flash': {
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(p.x + (e.ox ?? 0), p.y - 12 + (e.oy ?? 0), 5 + t * 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'burst': {
      const cy = p.y - 10;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = t < 0.3 ? '#fff4c2' : '#ffae3d';
      ctx.beginPath();
      ctx.arc(p.x, cy, 5 + ease(t) * 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        const r0 = 8 + ease(t) * 8;
        const r1 = r0 + 5;
        ctx.moveTo(p.x + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.7);
        ctx.lineTo(p.x + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.7);
      }
      ctx.stroke();
      break;
    }
    case 'boom': {
      for (let i = 0; i < 8; i++) {
        const a = hash2(i, 7) * Math.PI * 2;
        const sp = 6 + hash2(i, 3) * 14;
        const px = p.x + Math.cos(a) * sp * ease(t);
        const py = p.y - 10 + Math.sin(a) * sp * 0.6 * ease(t) - t * 16;
        const r = (5 + hash2(i, 11) * 6) * (t < 0.2 ? t / 0.2 : 1 + t * 0.4);
        ctx.globalAlpha = Math.max(0, 1 - t) * 0.9;
        ctx.fillStyle = t < 0.25 ? '#fff0b0' : t < 0.5 ? '#ff9a2e' : '#4a4d57';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'shell': {
      const q = gridToScreen(e.tx, e.ty);
      const x = p.x + (q.x - p.x) * t;
      const y = p.y - 14 + (q.y - p.y) * t - Math.sin(t * Math.PI) * 46;
      ctx.fillStyle = '#1a2030';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      const tb = Math.max(0, t - 0.06);
      ctx.beginPath();
      ctx.arc(p.x + (q.x - p.x) * tb, p.y - 14 + (q.y - p.y) * tb - Math.sin(tb * Math.PI) * 46, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ring': {
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = e.color ?? '#ffffff';
      ctx.lineWidth = 3;
      const k = 0.5 + ease(t) * 0.9;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 16 * k);
      ctx.lineTo(p.x + 32 * k, p.y);
      ctx.lineTo(p.x, p.y + 16 * k);
      ctx.lineTo(p.x - 32 * k, p.y);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'dust': {
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.fillStyle = '#efe6cf';
      ctx.beginPath();
      ctx.arc(p.x - 5, p.y + 4 - t * 5, 2 + t * 3, 0, Math.PI * 2);
      ctx.arc(p.x + 5, p.y + 5 - t * 4, 1.5 + t * 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
  ctx.globalAlpha = prev;
}
