// Plays timeline steps (see timeline.js) by driving the view's overrides and
// effects. Tweens advance on the frame loop, and also finish on a timer so a
// hidden tab cannot stall a turn. skip() finishes everything at once.

import { SIZE } from '../data.js';
import { gridToScreen } from '../iso.js';
import { FACTION } from '../render/palette.js';

const MOVE_MS = 80;

/** view: { overrides: Map, hiddenIds: Set, effects: [], facing: Map, shake:{x,y}, pathPreview } */
export function createRunner({ view, sound, reducedMotion, getState, onBanner }) {
  const tweens = new Set();
  const r = { skipping: false };
  let gen = 0; // bumped by cancel(); a play() from an older generation stops quietly
  let shakeUntil = 0;
  let shakePower = 0;

  const tween = (dur, fn) => new Promise((resolve) => {
    if (r.skipping || dur <= 0) {
      fn(1);
      resolve();
      return;
    }
    const tw = { t0: performance.now(), dur, fn, done: false };
    tw.finish = () => {
      if (tw.done) return;
      tw.done = true;
      tweens.delete(tw);
      clearTimeout(tw.timer);
      fn(1);
      resolve();
    };
    tw.timer = setTimeout(tw.finish, dur + 60);
    tweens.add(tw);
  });

  const wait = (ms) => tween(ms, () => {});
  const fx = (e) => {
    if (!r.skipping) view.effects.push({ t0: performance.now(), ...e });
  };

  r.tick = (now) => {
    for (const tw of [...tweens]) {
      const t = (now - tw.t0) / tw.dur;
      if (t >= 1) tw.finish();
      else tw.fn(Math.max(0, t));
    }
    view.effects = view.effects.filter((e) => now - e.t0 < e.dur);
    if (now < shakeUntil && !reducedMotion) {
      const k = (shakeUntil - now) / 220;
      view.shake = { x: Math.sin(now / 13) * shakePower * k, y: Math.cos(now / 17) * shakePower * k * 0.7 };
    } else {
      view.shake = { x: 0, y: 0 };
    }
  };

  r.active = () => tweens.size > 0 || view.effects.length > 0;

  r.skip = () => {
    r.skipping = true;
    for (const tw of [...tweens]) tw.finish();
    view.effects = [];
  };

  r.resume = () => {
    r.skipping = false;
  };

  /** Drops everything in flight. Steps still awaiting will not touch the view again. */
  r.cancel = () => {
    gen++;
    r.skipping = true;
    for (const tw of [...tweens]) tw.finish();
    r.skipping = false;
    view.effects = [];
    r.reset();
  };

  r.reset = () => {
    view.overrides.clear();
    view.hiddenIds.clear();
    view.pathPreview = null;
  };

  const shake = (power) => {
    shakePower = power;
    shakeUntil = performance.now() + 220;
  };

  const face = (id, fromX, fromY, toX, toY) => {
    const d = (toX - fromX) - (toY - fromY);
    if (d !== 0) view.facing.set(id, d > 0 ? 1 : -1);
  };

  async function move(step, showPath, g) {
    if (!step.seen || step.path.length < 2) return;
    const pts = step.path.map((i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
    if (showPath) view.pathPreview = step.path;
    sound.play('move');
    const n = pts.length - 1;
    await tween(MOVE_MS * n, (t) => {
      const f = Math.min(n - 1e-6, t * n);
      const i = Math.floor(f);
      const k = f - i;
      const a = pts[i];
      const b = pts[i + 1];
      face(step.unitId, a.x, a.y, b.x, b.y);
      view.overrides.set(step.unitId, {
        x: t >= 1 ? pts[n].x : a.x + (b.x - a.x) * k,
        y: t >= 1 ? pts[n].y : a.y + (b.y - a.y) * k,
        hop: reducedMotion ? 0 : Math.sin(k * Math.PI) * 4,
      });
    });
    if (g !== gen) return;
    const last = pts[n];
    fx({ kind: 'dust', x: last.x, y: last.y, dur: 300 });
    view.pathPreview = null;
  }

  async function strike(step, g) {
    if (!step.seen && !step.attackerSeen) return;
    const { from, to } = step;
    if (step.attackerSeen) {
      face(step.attackerId, from.x, from.y, to.x, to.y);
      const a = gridToScreen(from.x, from.y);
      const b = gridToScreen(to.x, to.y);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      sound.play(step.indirect ? 'cannon' : 'shot');
      fx({ kind: 'flash', x: from.x, y: from.y, ox: ux * 14, oy: uy * 14 - (step.indirect ? 10 : 0), dur: 160 });
      const reach = step.indirect ? -5 : 9;
      const lunge = tween(step.indirect ? 300 : 170, (t) => {
        const k = reducedMotion ? 0 : Math.sin(Math.min(1, t) * Math.PI) * reach;
        view.overrides.set(step.attackerId, { dx: ux * k, dy: uy * k });
      });
      if (step.indirect && step.seen) fx({ kind: 'shell', x: from.x, y: from.y, tx: to.x, ty: to.y, dur: 300 });
      await lunge;
      view.overrides.delete(step.attackerId);
    } else {
      await wait(120);
    }
    if (g !== gen) return;
    if (step.seen) {
      sound.play(step.kills ? 'boom' : 'hit');
      fx({ kind: 'burst', x: to.x, y: to.y, dur: 280 });
      fx({ kind: 'text', x: to.x, y: to.y, text: `-${step.damage}`, color: '#b01e1e', dur: 900 });
      shake(step.kills ? 6 : 3.5);
      if (step.kills) {
        view.hiddenIds.add(step.targetId);
        fx({ kind: 'boom', x: to.x, y: to.y, dur: 520 });
        await wait(430);
      } else {
        await tween(240, (t) => {
          const k = reducedMotion ? 0 : Math.sin(t * Math.PI * 3) * (1 - t) * 3;
          view.overrides.set(step.targetId, { dx: k, dy: 0 });
        });
        if (g === gen) view.overrides.delete(step.targetId);
      }
    }
  }

  async function capture(step) {
    if (!step.seen) return;
    sound.play(step.flips ? 'taken' : 'capture');
    fx({ kind: 'ring', x: step.x, y: step.y, color: step.flips ? FACTION[step.owner] : '#ffd34d', dur: 420 });
    if (step.flips) fx({ kind: 'text', x: step.x, y: step.y, text: 'Captured!', color: FACTION[step.owner], dur: 1000 });
    await wait(step.flips ? 420 : 260);
  }

  async function spawn(step) {
    if (!step.seen) return;
    const u = getState().units.find((k) => k.x === step.x && k.y === step.y);
    if (!u) return;
    sound.play('recruit');
    fx({ kind: 'ring', x: step.x, y: step.y, color: '#ffffff', dur: 320 });
    await tween(260, (t) => {
      view.overrides.set(u.id, { hop: reducedMotion ? 0 : (1 - t) * (1 - t) * 18 * Math.abs(Math.cos(t * Math.PI * 1.5)), alpha: Math.min(1, t * 3) });
    });
    view.overrides.delete(u.id);
  }

  /** opts.showPath draws the path arrow during a move. */
  r.play = async (steps, opts = {}) => {
    const g = gen;
    for (const step of steps) {
      if (r.skipping || g !== gen) break;
      if (step.kind === 'move') await move(step, !!opts.showPath, g);
      else if (step.kind === 'strike') await strike(step, g);
      else if (step.kind === 'capture') await capture(step);
      else if (step.kind === 'spawn') await spawn(step);
      else if (step.kind === 'banner') {
        sound.play('turn');
        onBanner(step);
      }
    }
  };

  r.wait = wait;
  return r;
}
