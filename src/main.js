// Input, UI state and the game loop. All rules live in logic.js.

import { SIZE, TERRAIN, UNITS, UNIT_TYPES, HQ_POS, CAPTURE_POINTS } from './data.js';
import { TILE_W, TILE_H, gridToScreen, screenToGrid, viewToWorld, worldToView, zoomAt } from './iso.js';
import {
  createGame, applyAction, movementRange, pathTo, attackTargets, previewAttack,
  canCapture, canRecruit, unitAt, unitById, buildingAt, visibleTiles, incomeFor, idx, inBounds,
} from './logic.js';
import { aiNextAction } from './ai.js';
import { render, FACTION, FACTION_NAME } from './render.js';
import { saveGame, loadGame, clearGame } from './storage.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const stage = $('stage');
const ctx = canvas.getContext('2d');

const TAP_SLOP = 8; // px a pointer may travel and still count as a tap
const STEP_MS = 70; // movement animation, per tile
const MAP_W = SIZE * TILE_W;
const MAP_H = SIZE * TILE_H;
const MAP_CENTER = gridToScreen((SIZE - 1) / 2, (SIZE - 1) / 2);

let state = null;
let viewW = 0;
let viewH = 0;
let dpr = 1;
let fitZoom = 1;
let cam = { zoom: 1, x: 0, y: 0 };
let frame = 0;
let epoch = 0; // bumped when a new match starts, to cancel pending async work

const ui = {
  selectedId: null,
  reach: null, // movementRange result for the selected unit, if it can still move
  targets: new Map(), // tile index -> { unit, damage, counter }
  undo: null, // state before the selected unit's move
  cursor: null,
  recruitAt: null,
  busy: false, // animation or AI turn in progress
  pass: false,
  anim: null,
  effects: [],
  newMode: 'ai',
};

// ---------- camera ----------

function centerOn(wx, wy) {
  cam.x = viewW / 2 - wx * cam.zoom;
  cam.y = viewH / 2 - wy * cam.zoom;
}

function clampCam() {
  cam.zoom = Math.min(Math.max(cam.zoom, fitZoom * 0.9), Math.max(3, fitZoom * 2));
  const c = viewToWorld(cam, viewW / 2, viewH / 2);
  const cx = Math.min(Math.max(c.x, -MAP_W / 2), MAP_W / 2);
  const cy = Math.min(Math.max(c.y, -TILE_H / 2), MAP_H - TILE_H / 2);
  centerOn(cx, cy);
}

function fitCamera() {
  cam.zoom = fitZoom;
  centerOn(MAP_CENTER.x, MAP_CENTER.y - 8);
}

/** Opening view: the whole map if tiles stay tappable, otherwise zoomed in on the middle. */
function startCamera() {
  if (fitZoom >= 0.8) {
    fitCamera();
    return;
  }
  cam.zoom = 0.8;
  centerOn(MAP_CENTER.x, MAP_CENTER.y - 8);
  clampCam();
}

function resize() {
  const rect = stage.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const first = viewW === 0;
  const wasFit = Math.abs(cam.zoom - fitZoom) < 1e-6;
  const center = first ? null : viewToWorld(cam, viewW / 2, viewH / 2);
  viewW = rect.width;
  viewH = rect.height;
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  fitZoom = Math.min(viewW / (MAP_W + 16), viewH / (MAP_H + 64));
  if (first) {
    if (state) startCamera();
    else fitCamera();
  } else if (wasFit) {
    fitCamera();
  } else {
    centerOn(center.x, center.y);
    clampCam();
  }
  draw();
}

function ensureVisible(x, y) {
  const w = gridToScreen(x, y);
  const v = worldToView(cam, w.x, w.y);
  const m = 40;
  if (v.x < m || v.y < m || v.x > viewW - m || v.y > viewH - m) {
    centerOn(w.x, w.y);
    clampCam();
  }
}

// ---------- drawing ----------

function viewer() {
  return state && state.options.mode === 'hotseat' ? state.current : 0;
}

function visibleNow() {
  if (!state || !state.options.fog || state.winner !== null) return null;
  return visibleTiles(state, viewer());
}

function draw() {
  if (frame) return;
  frame = requestAnimationFrame(paint);
}

function paint(now) {
  frame = 0;
  let anim = null;
  if (ui.anim) {
    const { id, path, t0, dur } = ui.anim;
    const t = Math.min(1, Math.max(0, (now - t0) / dur)) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(t));
    const f = t - i;
    anim = { id, x: path[i].x + (path[i + 1].x - path[i].x) * f, y: path[i].y + (path[i + 1].y - path[i].y) * f };
  }
  ui.effects = ui.effects.filter((e) => now - e.t0 < e.dur);
  render(ctx, {
    state,
    cam,
    dpr,
    width: viewW,
    height: viewH,
    viewer: state ? viewer() : 0,
    visible: ui.pass ? new Set() : visibleNow(),
    selectedId: ui.selectedId,
    reach: ui.reach ? ui.reach.stops : null,
    targets: ui.targets,
    cursor: ui.cursor,
    anim,
    effects: ui.effects.map((e) => ({ ...e, age: Math.max(0, (now - e.t0) / e.dur) })),
  });
  if (ui.anim || ui.effects.length) draw();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function animateMove(unit, pathIdx) {
  if (pathIdx.length < 2) return Promise.resolve();
  const path = pathIdx.map((i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
  const dur = STEP_MS * (path.length - 1);
  ui.anim = { id: unit.id, path, t0: performance.now(), dur };
  draw();
  // A timer, not the frame loop, ends the animation: frames stop in hidden tabs.
  return sleep(dur).then(() => {
    ui.anim = null;
  });
}

function floatText(x, y, text, color) {
  ui.effects.push({ x, y, text, color, t0: performance.now(), dur: 900 });
}

// ---------- HUD ----------

function button(html, onClick, { disabled = false, cls = '' } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = html;
  b.disabled = disabled;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

function humanTurn() {
  return state !== null && state.winner === null && !ui.pass && (state.options.mode === 'hotseat' || state.current === 0);
}

function describeTile(i) {
  const x = i % SIZE;
  const y = Math.floor(i / SIZE);
  const t = TERRAIN[state.tiles[i]];
  const cost = (v) => (Number.isFinite(v) ? v : 'none');
  let line = `${t.name}: defense ${t.defense}, move cost ${cost(t.foot)} on foot, ${cost(t.wheeled)} on wheels`;
  if (state.tiles[i] === 'water') line = 'Water: impassable';
  const b = buildingAt(state, x, y);
  if (b) {
    const owner = b.owner === null ? 'neutral' : FACTION_NAME[b.owner];
    line = `${t.name} (${owner}): defense ${t.defense}`;
    if (b.capture < CAPTURE_POINTS) line += `, capture ${b.capture}/${CAPTURE_POINTS}`;
  }
  return line;
}

function describeUnit(u) {
  const s = UNITS[u.type];
  const range = s.minRange === s.maxRange ? `${s.maxRange}` : `${s.minRange}-${s.maxRange}`;
  return `${FACTION_NAME[u.owner]} ${s.name}: ${u.hp} HP, move ${s.move}, range ${range}`;
}

function updateHud() {
  if (!state) return;
  const p = state.current;
  const aiTurn = state.options.mode === 'ai' && p === 1 && state.winner === null;
  $('dot').style.background = FACTION[p];
  $('who').textContent = FACTION_NAME[p] + (aiTurn ? ' (AI)' : '');
  $('day').textContent = `Day ${state.day}`;
  const fundsOf = viewer();
  $('funds').textContent = `$${state.funds[fundsOf]} (+${incomeFor(state, fundsOf)})`;
  $('btn-end').disabled = !humanTurn() || ui.busy;

  // Info lines: selected unit or tapped tile.
  const info = $('info');
  info.textContent = '';
  const lines = [];
  const vis = visibleNow();
  const sel = ui.selectedId !== null ? unitById(state, ui.selectedId) : null;
  if (sel) {
    lines.push(describeUnit(sel), describeTile(idx(sel.x, sel.y)));
  } else if (ui.cursor !== null) {
    const u = unitAt(state, ui.cursor % SIZE, Math.floor(ui.cursor / SIZE));
    if (u && (u.owner === viewer() || vis === null || vis.has(ui.cursor))) lines.push(describeUnit(u));
    lines.push(describeTile(ui.cursor));
  }
  for (const text of lines) {
    const div = document.createElement('div');
    div.textContent = text;
    info.append(div);
  }

  // Context buttons.
  const bar = $('context');
  bar.textContent = '';
  const hint = (text) => {
    const span = document.createElement('span');
    span.className = 'hint';
    span.textContent = text;
    bar.append(span);
  };
  if (state.winner !== null) {
    hint(`${FACTION_NAME[state.winner]} won the match.`);
  } else if (aiTurn) {
    hint('Red is playing…');
  } else if (ui.recruitAt !== null) {
    const x = ui.recruitAt % SIZE;
    const y = Math.floor(ui.recruitAt / SIZE);
    for (const type of UNIT_TYPES) {
      const s = UNITS[type];
      bar.append(button(`${s.name}<small>$${s.cost}</small>`, () => doRecruit(x, y, type), { disabled: !canRecruit(state, x, y, type) || ui.busy }));
    }
    bar.append(button('Close', () => { deselect(); refresh(); }));
  } else if (sel) {
    if (canCapture(state, sel)) bar.append(button('Capture', () => doSimple('capture'), { cls: 'primary', disabled: ui.busy }));
    bar.append(button('Wait', () => doSimple('wait'), { disabled: ui.busy }));
    if (ui.undo) bar.append(button('Undo move', doUndo, { disabled: ui.busy }));
    else bar.append(button('Deselect', () => { deselect(); refresh(); }, { disabled: ui.busy }));
  } else {
    hint('Tap a unit to select it, or your HQ or city to recruit.');
  }
}

function refresh() {
  updateHud();
  draw();
}

function persist() {
  saveGame(state);
}

// ---------- selection and player actions ----------

function deselect() {
  ui.selectedId = null;
  ui.reach = null;
  ui.targets = new Map();
  ui.undo = null;
  ui.recruitAt = null;
}

function select(unit, undo = null) {
  deselect();
  ui.selectedId = unit.id;
  ui.undo = undo;
  ui.cursor = null;
  ui.reach = unit.moved ? null : movementRange(state, unit);
  const vis = visibleNow();
  for (const t of attackTargets(state, unit)) {
    const i = idx(t.x, t.y);
    if (vis !== null && !vis.has(i)) continue;
    ui.targets.set(i, { unit: t, ...previewAttack(state, unit, t) });
  }
}

function afterAction() {
  persist();
  refresh();
  if (state.winner !== null) showEnd();
}

async function doMove(unit, x, y) {
  const before = state;
  const path = pathTo(ui.reach, idx(unit.x, unit.y), idx(x, y));
  const next = applyAction(state, { type: 'move', unitId: unit.id, x, y });
  ui.busy = true;
  ui.reach = null;
  ui.targets = new Map();
  refresh();
  const started = epoch;
  await animateMove(unit, path);
  if (started !== epoch) return;
  state = next;
  ui.busy = false;
  select(unitById(state, unit.id), state.options.fog ? null : before);
  afterAction();
}

function showCombat(attacker, target, result) {
  floatText(target.x, target.y, `-${result.damage}`, '#b01e1e');
  if (result.counter > 0) floatText(attacker.x, attacker.y, `-${result.counter}`, '#b01e1e');
}

function doAttack(unit, entry) {
  showCombat(unit, entry.unit, entry);
  state = applyAction(state, { type: 'attack', unitId: unit.id, targetId: entry.unit.id });
  deselect();
  afterAction();
}

function doSimple(type) {
  if (ui.selectedId === null || ui.busy) return;
  state = applyAction(state, { type, unitId: ui.selectedId });
  deselect();
  afterAction();
}

function doUndo() {
  if (!ui.undo || ui.busy) return;
  const id = ui.selectedId;
  state = ui.undo;
  select(unitById(state, id));
  afterAction();
}

function doRecruit(x, y, unitType) {
  if (ui.busy || !canRecruit(state, x, y, unitType)) return;
  state = applyAction(state, { type: 'recruit', x, y, unitType });
  deselect();
  ui.cursor = idx(x, y);
  afterAction();
}

function endTurn() {
  if (!humanTurn() || ui.busy) return;
  state = applyAction(state, { type: 'endTurn' });
  deselect();
  ui.cursor = null;
  persist();
  beginTurn();
}

/** Called whenever a turn starts or a match is (re)opened. */
function beginTurn() {
  if (state.winner !== null) {
    refresh();
    showEnd();
    return;
  }
  if (state.options.mode === 'ai' && state.current === 1) {
    runAi();
    return;
  }
  if (state.options.mode === 'hotseat' && state.options.fog) {
    ui.pass = true;
    $('pass-title').textContent = `${FACTION_NAME[state.current]}'s turn`;
    $('pass-title').style.color = FACTION[state.current];
    $('overlay-pass').hidden = false;
  }
  refresh();
}

function onTap(vx, vy) {
  if (!humanTurn() || ui.busy) return;
  const w = viewToWorld(cam, vx, vy);
  const { x, y } = screenToGrid(w.x, w.y);
  if (!inBounds(x, y)) {
    deselect();
    ui.cursor = null;
    refresh();
    return;
  }
  const i = idx(x, y);
  const me = state.current;
  const sel = ui.selectedId !== null ? unitById(state, ui.selectedId) : null;
  const there = unitAt(state, x, y);

  if (sel) {
    const target = ui.targets.get(i);
    if (target) {
      doAttack(sel, target);
      return;
    }
    if (ui.reach && ui.reach.stops.has(i) && there === null) {
      doMove(sel, x, y);
      return;
    }
    if (there && there.id === sel.id) {
      deselect();
      ui.cursor = i;
      refresh();
      return;
    }
  }

  deselect();
  if (there && there.owner === me && !there.done) {
    select(there);
  } else {
    ui.cursor = i;
    const b = buildingAt(state, x, y);
    if (b && b.owner === me && !there) ui.recruitAt = i;
  }
  refresh();
}

// ---------- AI turn ----------

async function runAi() {
  ui.busy = true;
  deselect();
  ui.cursor = null;
  refresh();
  const started = epoch;
  await sleep(350);
  if (started !== epoch) return;
  let current = state;
  while (current.winner === null && current.current === 1) {
    const action = aiNextAction(current);
    const vis = state.options.fog ? visibleTiles(current, 0) : null;
    const seen = (x, y) => vis === null || vis.has(idx(x, y));
    let pause = 0;

    if (action.type === 'move') {
      const unit = unitById(current, action.unitId);
      const range = movementRange(current, unit);
      const path = pathTo(range, idx(unit.x, unit.y), idx(action.x, action.y));
      if (seen(action.x, action.y) || seen(unit.x, unit.y)) {
        ensureVisible(action.x, action.y);
        await animateMove(unit, path);
        pause = 120;
      }
    } else if (action.type === 'attack') {
      const unit = unitById(current, action.unitId);
      const target = unitById(current, action.targetId);
      ensureVisible(target.x, target.y);
      showCombat(unit, target, previewAttack(current, unit, target));
      pause = 550;
    } else if (action.type === 'capture' || action.type === 'recruit') {
      pause = 200;
    }

    if (started !== epoch) return; // a new match replaced this one
    current = applyAction(current, action);
    state = current;
    persist();
    refresh();
    if (pause) await sleep(pause);
    if (started !== epoch) return;
  }
  ui.busy = false;
  beginTurn();
}

// ---------- overlays ----------

function showEnd() {
  $('end-title').textContent = `${FACTION_NAME[state.winner]} wins`;
  $('end-title').style.color = FACTION[state.winner];
  const hqTaken = state.buildings.some((b) => b.type === 'hq' && b.owner === state.winner && (b.x !== HQ_POS[state.winner].x || b.y !== HQ_POS[state.winner].y));
  $('end-detail').textContent = `${hqTaken ? 'Enemy HQ captured' : 'All enemy units destroyed'} on day ${state.day}.`;
  $('overlay-end').hidden = false;
}

function showStart() {
  $('btn-continue').hidden = !(state && state.winner === null);
  $('overlay-end').hidden = true;
  $('overlay-start').hidden = false;
}

function randomSeed() {
  $('seed').value = String(1 + Math.floor(Math.random() * 99999));
}

function setMode(mode) {
  ui.newMode = mode;
  $('mode-ai').classList.toggle('on', mode === 'ai');
  $('mode-hotseat').classList.toggle('on', mode === 'hotseat');
}

function newMatch() {
  const seed = Math.max(1, Math.floor(Number($('seed').value)) || 1);
  clearGame();
  epoch++;
  state = createGame({ seed, mode: ui.newMode, fog: $('fog').checked });
  deselect();
  ui.cursor = null;
  ui.busy = false;
  ui.pass = false;
  ui.anim = null;
  ui.effects = [];
  $('overlay-start').hidden = true;
  $('overlay-end').hidden = true;
  $('overlay-pass').hidden = true;
  persist();
  startCamera();
  beginTurn();
}

// ---------- pointer input ----------

const pointers = new Map();
let gesture = null;

function localPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function pinchInfo() {
  const [a, b] = [...pointers.values()];
  return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

canvas.addEventListener('pointerdown', (e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // synthetic pointers cannot be captured
  }
  const p = localPoint(e);
  pointers.set(e.pointerId, { x: p.x, y: p.y, startX: p.x, startY: p.y });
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
    if (prev.dist > 0 && next.dist > 0) {
      cam = zoomAt(cam, next.mid.x, next.mid.y, cam.zoom * (next.dist / prev.dist));
    }
    cam.x += next.mid.x - prev.mid.x;
    cam.y += next.mid.y - prev.mid.y;
    gesture.pinch = next;
    clampCam();
    draw();
    return;
  }

  if (!gesture.moved && Math.hypot(now.x - p.startX, now.y - p.startY) > TAP_SLOP) gesture.moved = true;
  if (gesture.moved) {
    cam.x += dx;
    cam.y += dy;
    clampCam();
    draw();
  }
});

function pointerEnd(e, cancelled) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  const tap = !cancelled && pointers.size === 0 && gesture && !gesture.moved;
  if (pointers.size < 2 && gesture) gesture.pinch = null;
  if (pointers.size === 0) gesture = null;
  if (tap) onTap(p.x, p.y);
}

canvas.addEventListener('pointerup', (e) => pointerEnd(e, false));
canvas.addEventListener('pointercancel', (e) => pointerEnd(e, true));

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const p = localPoint(e);
  cam = zoomAt(cam, p.x, p.y, cam.zoom * Math.exp(-e.deltaY * 0.0015));
  clampCam();
  draw();
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- wiring ----------

$('btn-end').addEventListener('click', endTurn);
$('btn-fit').addEventListener('click', () => {
  if (Math.abs(cam.zoom - fitZoom) < 1e-6 && state) startCamera();
  else fitCamera();
  draw();
});
$('btn-menu').addEventListener('click', showStart);
$('btn-continue').addEventListener('click', () => { $('overlay-start').hidden = true; });
$('btn-new').addEventListener('click', newMatch);
$('btn-again').addEventListener('click', showStart);
$('btn-view').addEventListener('click', () => { $('overlay-end').hidden = true; });
$('btn-random').addEventListener('click', randomSeed);
$('mode-ai').addEventListener('click', () => setMode('ai'));
$('mode-hotseat').addEventListener('click', () => setMode('hotseat'));
$('btn-pass').addEventListener('click', () => {
  ui.pass = false;
  $('overlay-pass').hidden = true;
  startCamera();
  refresh();
});

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 150));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);

// ---------- boot ----------

randomSeed();
state = loadGame();
resize();
if (state) {
  setMode(state.options.mode);
  $('fog').checked = !!state.options.fog;
  $('seed').value = String(state.seed);
  $('overlay-start').hidden = true;
  beginTurn();
} else {
  showStart();
}

// Handy for debugging from the console.
window.__game = { get state() { return state; }, get cam() { return cam; } };
