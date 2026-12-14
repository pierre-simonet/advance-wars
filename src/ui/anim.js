// Plays timeline steps (see timeline.js) by driving the view's overrides and
// effects. Tweens advance on the frame loop, and also finish on a timer so a
// hidden tab cannot stall a turn. skip() finishes everything at once.

import { SIZE } from '../data.js';
import { gridToScreen } from '../iso.js';
import { facingFor, defaultFacing } from '../facing.js';
import { hqOf } from '../logic.js';
import { FACTION } from '../render/palette.js';
import { playBattle } from './battle.js';

const MOVE_MS = 80;

/** view: { overrides: Map, hiddenIds: Set, effects: [], facing: Map, shake:{x,y}, pathPreview } */
/** `instant()` true means animations are switched off: steps apply at once, only damage and capture text shows. */
export function createRunner({ view, sound, reducedMotion, getState, onBanner, instant = () => false }) {
  const tweens = new Set();
  const r = { skipping: false };
  let gen = 0; // bumped by cancel(); a play() from an older generation stops quietly
  let shakeUntil = 0;
  let shakePower = 0;

  const tween = (dur, fn) => new Promise((resolve) => {
    if (r.skipping || instant() || dur <= 0) {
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
    if (r.skipping || (instant() && e.kind !== 'text')) return;
    view.effects.push({ t0: performance.now(), ...e });
  };

  r.tick = (now) => {
    for (const tw of [...tweens]) {
      const t = (now - tw.t0) / tw.dur;
      if (t >= 1) tw.finish();
      else tw.fn(Math.max(0, t));
    }
    view.effects = view.effects.filter((e) => now - e.t0 < e.dur);
    if (now < shakeUntil && !reducedMotion && !instant()) {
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
    // start from what the board is showing: a unit that has not moved looks at the enemy HQ
    const st = getState();
    const u = st.units.find((k) => k.id === id);
    const prev = view.facing.get(id) ?? (u ? defaultFacing(u.owner, u, hqOf(st, 1 - u.owner)) : 1);
    view.facing.set(id, facingFor(prev, toX - fromX, toY - fromY));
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

  /** The close-up for an attack and, if there is one, its counter. */
  async function battle(first, counter, g) {
    const st = getState();
    const attacker = st.units.find((u) => u.id === first.attackerId);
    const target = st.units.find((u) => u.id === first.targetId);
    if (!attacker || !target || g !== gen) return;
    await playBattle({ tween, sound, reducedMotion, quiet: () => r.skipping || g !== gen }, {
      attacker,
      target,
      damage: first.damage,
      counter: counter ? counter.damage : 0,
      theme: st.theme,
      terrainA: st.tiles[attacker.y * SIZE + attacker.x],
      terrainT: st.tiles[target.y * SIZE + target.x],
    });
  }

  /** `quick` shows only the result on the map (after a close-up already played the exchange). */
  async function strike(step, g, quick = false) {
    if (!step.seen && !step.attackerSeen) return;
    const { from, to } = step;
    if (g !== gen) return;
    if (quick) {
      face(step.attackerId, from.x, from.y, to.x, to.y);
    } else if (step.attackerSeen) {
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
      if (!quick || step.kills) sound.play(step.kills ? 'boom' : 'hit');
      fx({ kind: 'burst', x: to.x, y: to.y, dur: 280 });
      fx({ kind: 'text', x: to.x, y: to.y, text: `-${step.damage}`, color: '#b01e1e', dur: 900 });
      shake(step.kills ? 6 : 3.5);
      if (step.kills) {
        view.hiddenIds.add(step.targetId);
        const dead = getState().units.find((u) => u.id === step.targetId);
        fx({ kind: 'wreck', x: to.x, y: to.y, dur: 900, color: dead ? FACTION[dead.owner] : undefined });
        await wait(quick ? 420 : 560);
      } else {
        await tween(quick ? 140 : 240, (t) => {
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
    if (step.flips) {
      fx({ kind: 'takeover', x: step.x, y: step.y, color: FACTION[step.owner], dur: 1300 });
      fx({ kind: 'text', x: step.x, y: step.y, text: 'Captured!', color: FACTION[step.owner], dur: 1300 });
      shake(3);
    }
    await wait(step.flips ? 700 : 260);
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
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (r.skipping || g !== gen) break;
      if (step.kind === 'move') await move(step, !!opts.showPath, g);
      else if (step.kind === 'strike' && opts.battle && step.seen && step.attackerSeen) {
        const counter = steps[i + 1] && steps[i + 1].kind === 'strike' ? steps[i + 1] : null;
        await battle(step, counter, g);
        await strike(step, g, true);
        if (counter) {
          await strike(counter, g, true);
          i++;
        }
      } else if (step.kind === 'strike') await strike(step, g);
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
