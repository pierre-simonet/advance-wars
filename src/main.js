// The game controller: selection, commands, turns. All rules live in logic.js,
// all drawing in render/, all panels in ui/.

import { SIZE, TERRAIN, UNITS, UNIT_TYPES, UNIT_CAP, HQ_POS, CAPTURE_POINTS } from './data.js';
import { screenToGrid, viewToWorld } from './iso.js';
import {
  createGame, applyAction, movementRange, pathTo, attackTargets, attackReach, previewAttack, canAttack,
  canCapture, canRecruit, unitAt, unitById, buildingAt, visibleTiles, incomeFor, idx, inBounds,
} from './logic.js';
import { aiNextAction } from './ai.js';
import { actionSteps } from './timeline.js';
import { unitFacts } from './help-content.js';
import { saveGame, loadGame, clearGame, getPref, setPref } from './storage.js';
import { render } from './render/scene.js';
import { FACTION, FACTION_NAME } from './render/palette.js';
import { unitIcon } from './render/units.js';
import { $, el } from './ui/dom.js';
import { createCamera } from './ui/camera.js';
import { createSound } from './ui/audio.js';
import { createRunner } from './ui/anim.js';
import { updateTopBar, setHint, setAiNote, showInfo } from './ui/hud.js';
import { showCommands, showForecast, hideMenus, menuOpen, repositionMenus } from './ui/menu.js';
import { showShop, hideShop } from './ui/shop.js';
import { openHelp, initHelp } from './ui/help.js';

const canvas = $('board');
const stage = $('stage');
const ctx = canvas.getContext('2d');
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let state = null;
let epoch = 0; // bumped when a new match starts, to cancel pending async work

// What the renderer needs beyond the game state. The runner animates through it.
const view = {
  overrides: new Map(),
  hiddenIds: new Set(),
  effects: [],
  facing: new Map(),
  shake: { x: 0, y: 0 },
  pathPreview: null,
};

const ui = {
  mode: 'idle', // idle | selected | moved | firing | forecast | shop | inspect
  selectedId: null,
  inspectId: null,
  moveRange: null,
  moveZone: null,
  reachZone: null,
  marks: new Set(),
  targets: new Map(), // tile index -> { unit, damage, counter }
  undo: null, // state before the selected unit's move
  cursor: null,
  recruitAt: null,
  pending: null, // forecast entry awaiting confirmation
  back: null, // mode to return to from the forecast
  busy: false, // an action is being played
  aiTurn: false,
  pass: false,
  newMode: 'ai',
  newDifficulty: 'normal',
};

const sound = createSound();
const camera = createCamera(canvas, stage, { onTap, onChange: () => {}, hasMatch: () => state !== null });
const runner = createRunner({ view, sound, reducedMotion, getState: () => state, onBanner: showBanner });

// ---------- helpers ----------

const viewer = () => (state && state.options.mode === 'hotseat' ? state.current : 0);
const aiMode = () => state !== null && state.options.mode === 'ai';
const humanTurn = () => state !== null && state.winner === null && !ui.pass && !ui.aiTurn && (!aiMode() || state.current === 0);
const tileXY = (i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) });
const selected = () => (ui.selectedId !== null && state ? unitById(state, ui.selectedId) : null);

let visCache = { state: null, viewer: -1, set: null };
function visibleFor(s) {
  if (!s || !s.options.fog || s.winner !== null) return null;
  const v = s.options.mode === 'hotseat' ? s.current : 0;
  if (visCache.state !== s || visCache.viewer !== v) visCache = { state: s, viewer: v, set: visibleTiles(s, v) };
  return visCache.set;
}
const visibleNow = () => visibleFor(state);
const canSeeUnit = (u) => {
  const vis = visibleNow();
  return u.owner === viewer() || vis === null || vis.has(idx(u.x, u.y));
};

// ---------- frame loop ----------

const NO_TARGETS = new Map();
const NO_MARKS = new Set();
const HIDE_ALL = new Set();
let raf = 0;

function frame(now) {
  raf = 0;
  schedule(); // first, so one bad frame cannot stop the loop
  runner.tick(now);
  render(ctx, {
    state,
    cam: camera.cam,
    dpr: camera.dpr,
    width: camera.viewW,
    height: camera.viewH,
    time: now,
    viewer: viewer(),
    visible: ui.pass ? HIDE_ALL : visibleNow(),
    selectedId: ui.busy ? null : ui.selectedId,
    moveZone: ui.busy ? null : ui.moveZone,
    reachZone: ui.busy ? null : ui.reachZone,
    targets: ui.busy ? NO_TARGETS : ui.targets,
    marks: ui.busy ? NO_MARKS : ui.marks,
    cursor: ui.cursor,
    ...view,
  });
  if (menuOpen()) repositionMenus(menuAnchor());
}

function schedule() {
  if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', schedule);

// ---------- HUD ----------

const HINTS = {
  idle: 'Tap a unit to select it, or your HQ or a city to recruit.',
  selected: 'Blue: move. Red outline: attack reach. Tap the unit for commands.',
  moved: 'Choose a command.',
  firing: 'Tap a target.',
  forecast: 'Confirm the attack.',
  shop: 'Choose a unit to recruit.',
  inspect: 'Enemy reach: where it can move and what it can hit.',
};

function tileInfo(i, unit) {
  const { x, y } = tileXY(i);
  const type = state.tiles[i];
  const t = TERRAIN[type];
  const b = buildingAt(state, x, y);
  const vis = visibleNow();
  const hidden = vis !== null && !vis.has(i);
  let u = null;
  if (unit) {
    const s = UNITS[unit.type];
    u = {
      type: unit.type,
      owner: unit.owner,
      name: s.name,
      hp: unit.hp,
      move: s.move,
      range: s.minRange === s.maxRange ? `${s.maxRange}` : `${s.minRange}-${s.maxRange}`,
    };
  }
  return {
    terrain: { type, name: t.name, defense: t.defense },
    building: b ? { owner: b.owner, capture: hidden ? CAPTURE_POINTS : b.capture } : null,
    unit: u,
  };
}

function refresh() {
  if (!state) return;
  const p = state.current;
  const over = state.winner !== null;
  const fundsOf = viewer();
  updateTopBar({
    player: p,
    aiTurn: aiMode() && p === 1 && !over,
    day: state.day,
    funds: state.funds[fundsOf],
    income: incomeFor(state, fundsOf),
    fundsOwner: fundsOf,
  });
  $('btn-end').disabled = !humanTurn() || ui.busy;
  setAiNote(ui.aiTurn && !over ? 'Red is playing… tap the map to fast-forward' : null);

  if (over) setHint(`${FACTION_NAME[state.winner]} won the match.`);
  else if (ui.aiTurn) setHint('Enemy turn.');
  else if (ui.mode === 'selected' && selected()?.moved) setHint('Tap the unit for commands, or a red target to attack.');
  else setHint(HINTS[ui.mode] ?? '');

  // Info box: the unit being commanded or inspected, else the tile under the cursor.
  const focus = selected() ?? (ui.inspectId !== null ? unitById(state, ui.inspectId) : null);
  if (ui.pass || ui.mode === 'shop') showInfo(null);
  else if (focus) showInfo(tileInfo(idx(focus.x, focus.y), focus));
  else if (ui.cursor !== null) {
    const { x, y } = tileXY(ui.cursor);
    const u = unitAt(state, x, y);
    showInfo(tileInfo(ui.cursor, u && canSeeUnit(u) ? u : null));
  } else showInfo(null);
}

function showBanner({ player, day }) {
  if (runner.skipping) return;
  const b = $('banner');
  b.hidden = true;
  b.className = `p${player}`;
  $('banner-text').textContent = `Day ${day} · ${FACTION_NAME[player]}`;
  void b.offsetWidth; // restart the CSS animation
  b.hidden = false;
  const mine = epoch;
  setTimeout(() => {
    if (mine === epoch && $('banner-text').textContent === `Day ${day} · ${FACTION_NAME[player]}`) b.hidden = true;
  }, 1050);
}

const persist = () => saveGame(state);

// ---------- selection ----------

function clearSelection() {
  ui.mode = 'idle';
  ui.selectedId = null;
  ui.inspectId = null;
  ui.moveRange = null;
  ui.moveZone = null;
  ui.reachZone = null;
  ui.marks = new Set();
  ui.targets = new Map();
  ui.undo = null;
  ui.recruitAt = null;
  ui.pending = null;
  ui.back = null;
  hideMenus();
  hideShop();
}

function targetsOf(unit) {
  const map = new Map();
  for (const t of attackTargets(state, unit)) {
    if (!canSeeUnit(t)) continue;
    map.set(idx(t.x, t.y), { unit: t, ...previewAttack(state, unit, t) });
  }
  return map;
}

/** Visible units hostile to `unit` standing inside `zone`. */
function marksIn(unit, zone) {
  const marks = new Set();
  for (const u of state.units) {
    if (u.owner === unit.owner || !canSeeUnit(u)) continue;
    const i = idx(u.x, u.y);
    if (zone.has(i)) marks.add(i);
  }
  return marks;
}

function selectUnit(unit, undo = null) {
  clearSelection();
  ui.mode = 'selected';
  ui.selectedId = unit.id;
  ui.undo = undo;
  ui.cursor = null;
  ui.moveRange = unit.moved ? null : movementRange(state, unit);
  if (ui.moveRange) {
    ui.moveZone = new Set(ui.moveRange.stops);
    ui.moveZone.delete(idx(unit.x, unit.y));
  }
  ui.reachZone = attackReach(state, unit);
  ui.targets = targetsOf(unit);
  ui.marks = marksIn(unit, ui.reachZone);
}

function inspectUnit(unit) {
  clearSelection();
  ui.mode = 'inspect';
  ui.inspectId = unit.id;
  ui.cursor = null;
  const fresh = { ...unit, moved: false, done: false };
  // Work from what the viewer can see, so the zones do not give hidden units away.
  const known = { ...state, units: state.units.filter(canSeeUnit) };
  ui.moveZone = new Set(movementRange(known, fresh).stops);
  ui.reachZone = attackReach(known, fresh);
  ui.marks = marksIn(unit, ui.reachZone);
}

function menuAnchor() {
  const t = ui.mode === 'forecast' && ui.pending ? ui.pending.unit : selected();
  return t ? camera.tileToView(t.x, t.y) : { x: camera.viewW / 2, y: camera.viewH / 2 };
}

/** The command menu for the selected unit, where it stands now. */
function openMenu() {
  const u = selected();
  if (!u) return;
  ui.mode = 'moved';
  ui.moveZone = null;
  ui.reachZone = attackReach(state, { ...u, moved: true });
  ui.targets = targetsOf(u);
  ui.marks = new Set(ui.targets.keys());
  const items = [];
  if (ui.targets.size > 0) items.push({ id: 'fire', label: 'Fire', primary: true });
  if (canCapture(state, u)) items.push({ id: 'capture', label: 'Capture', primary: ui.targets.size === 0 });
  items.push({ id: 'wait', label: 'Wait' });
  items.push({ id: 'cancel', label: ui.undo ? 'Cancel move' : 'Cancel', quiet: true });
  sound.play('menu');
  showCommands(menuAnchor(), items, onCommand);
}

function onCommand(id) {
  if (ui.busy || ui.mode !== 'moved') return;
  if (id === 'fire') {
    hideMenus();
    ui.mode = 'firing';
    sound.play('menu');
    refresh();
  } else if (id === 'capture' || id === 'wait') {
    doSimple(id);
  } else {
    const u = selected();
    if (ui.undo) {
      state = ui.undo;
      persist();
    }
    sound.play('menu');
    const again = u ? unitById(state, u.id) : null;
    if (again) selectUnit(again);
    else clearSelection();
    refresh();
  }
}

function openForecast(entry, back) {
  const u = selected();
  if (!u) return;
  ui.pending = entry;
  ui.back = back;
  ui.mode = 'forecast';
  sound.play('menu');
  showForecast(menuAnchor(), { attacker: u, target: entry.unit, damage: entry.damage, counter: entry.counter }, doAttack, () => {
    if (ui.busy || ui.mode !== 'forecast') return;
    ui.pending = null;
    hideMenus();
    if (ui.back === 'moved') openMenu();
    else ui.mode = ui.back;
    refresh();
  });
  refresh();
}

function openShop(i) {
  const { x, y } = tileXY(i);
  const me = state.current;
  ui.mode = 'shop';
  ui.recruitAt = i;
  const capped = state.units.filter((u) => u.owner === me).length >= UNIT_CAP;
  const facts = new Map(unitFacts().map((f) => [f.type, f]));
  const rows = UNIT_TYPES.map((type) => {
    const f = facts.get(type);
    const reason = canRecruit(state, x, y, type) ? null : capped ? 'cap' : 'funds';
    return { ...f, reason };
  });
  sound.play('menu');
  showShop({ funds: state.funds[me], owner: me, rows }, doRecruit, () => {
    clearSelection();
    refresh();
  });
}

// ---------- actions ----------

/**
 * Applies `action` with its animations. Returns false if it was illegal or a
 * new match replaced this one meanwhile.
 */
async function perform(action, path = null) {
  if (ui.busy || !state) return false;
  const before = state;
  let next;
  try {
    next = applyAction(before, action);
  } catch {
    sound.play('deny');
    return false;
  }
  ui.busy = true;
  hideMenus();
  hideShop();
  refresh();
  const mine = epoch;
  let steps = [];
  const isPre = (s) => s.kind === 'move' || s.kind === 'strike';
  // Animations are a nicety: if one fails, the action still applies.
  try {
    steps = actionSteps(before, action, path, visibleFor(before), viewer());
    await runner.play(steps.filter(isPre), { showPath: action.type === 'move' && !ui.aiTurn });
  } catch (err) {
    console.error(err);
  }
  if (mine !== epoch) return false;
  state = next;
  runner.reset();
  persist();
  try {
    await runner.play(steps.filter((s) => !isPre(s)));
  } catch (err) {
    console.error(err);
  }
  if (mine !== epoch) return false;
  ui.busy = false;
  return true;
}

function afterAction() {
  refresh();
  if (state.winner !== null) showEnd();
}

async function doMove(unit, x, y) {
  if (ui.busy) return;
  const before = state;
  const path = pathTo(ui.moveRange, idx(unit.x, unit.y), idx(x, y));
  const id = unit.id;
  if (!(await perform({ type: 'move', unitId: id, x, y }, path))) return;
  ui.undo = state.options.fog ? null : before;
  ui.selectedId = id;
  ui.moveRange = null;
  openMenu();
  afterAction();
}

async function doAttack() {
  if (ui.busy || ui.mode !== 'forecast' || !ui.pending) return;
  const u = selected();
  const target = unitById(state, ui.pending.unit.id);
  if (!u || !target || !canAttack(u, target)) {
    clearSelection();
    refresh();
    return;
  }
  const action = { type: 'attack', unitId: u.id, targetId: target.id };
  clearSelection();
  await perform(action);
  if (state) afterAction();
}

async function doSimple(type) {
  if (ui.busy || ui.selectedId === null) return;
  const action = { type, unitId: ui.selectedId };
  clearSelection();
  await perform(action);
  if (state) afterAction();
}

async function doRecruit(unitType) {
  if (ui.busy || ui.recruitAt === null) return;
  const i = ui.recruitAt;
  const { x, y } = tileXY(i);
  clearSelection();
  if (await perform({ type: 'recruit', x, y, unitType })) ui.cursor = i;
  if (state) afterAction();
}

function requestEndTurn() {
  if (!humanTurn() || ui.busy) return;
  const idle = state.units.filter((u) => u.owner === state.current && !u.done).length;
  if (idle === 0) {
    endTurn();
    return;
  }
  $('confirm-detail').textContent = idle === 1 ? '1 unit has not acted yet.' : `${idle} units have not acted yet.`;
  $('overlay-confirm').hidden = false;
}

async function endTurn() {
  $('overlay-confirm').hidden = true;
  if (!humanTurn() || ui.busy) return;
  clearSelection();
  ui.cursor = null;
  if (await perform({ type: 'endTurn' })) beginTurn();
}

/** Called whenever a turn starts or a match is (re)opened. */
function beginTurn() {
  if (state.winner !== null) {
    refresh();
    showEnd();
    return;
  }
  if (aiMode() && state.current === 1) {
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

// ---------- taps ----------

function onTap(vx, vy) {
  if (!state) return;
  if (ui.aiTurn) {
    runner.skip();
    return;
  }
  if (!humanTurn() || ui.busy) return;
  const w = viewToWorld(camera.cam, vx, vy);
  const { x, y } = screenToGrid(w.x, w.y);
  const modal = ui.mode === 'moved' || ui.mode === 'forecast';
  if (!inBounds(x, y)) {
    if (modal) return;
    clearSelection();
    ui.cursor = null;
    refresh();
    return;
  }
  const i = idx(x, y);
  const there = unitAt(state, x, y);
  const sel = selected();

  if (ui.mode === 'forecast') return;
  if (ui.mode === 'moved') {
    const t = ui.targets.get(i);
    if (t) openForecast(t, 'moved');
    return;
  }
  if (ui.mode === 'firing') {
    const t = ui.targets.get(i);
    if (t) openForecast(t, 'firing');
    else {
      openMenu();
      refresh();
    }
    return;
  }
  if (ui.mode === 'selected' && sel) {
    const t = ui.targets.get(i);
    if (t) {
      openForecast(t, 'selected');
      return;
    }
    if (ui.moveZone && ui.moveZone.has(i) && there === null) {
      doMove(sel, x, y);
      return;
    }
    if (there && there.id === sel.id) {
      openMenu();
      refresh();
      return;
    }
  }

  clearSelection();
  ui.cursor = i;
  const seen = there !== null && canSeeUnit(there);
  if (seen && there.owner === state.current && !there.done) {
    sound.play('select');
    selectUnit(there);
  } else if (seen && there.owner !== state.current) {
    sound.play('select');
    inspectUnit(there);
  } else {
    const b = buildingAt(state, x, y);
    if (b && b.owner === state.current && !there) openShop(i);
  }
  refresh();
}

// ---------- AI turn ----------

async function runAi() {
  const mine = epoch;
  ui.aiTurn = true;
  clearSelection();
  ui.cursor = null;
  refresh();
  await runner.wait(450);
  while (mine === epoch && state.winner === null && state.current === 1) {
    let action;
    try {
      action = aiNextAction(state);
    } catch (err) {
      console.error(err);
      action = { type: 'endTurn' };
    }
    // Let a frame through while fast-forwarding, so a long turn never freezes the page.
    if (runner.skipping) await new Promise((resolve) => setTimeout(resolve, 0));
    if (mine !== epoch) return;
    const vis = visibleNow();
    const seen = (x, y) => vis === null || vis.has(idx(x, y));
    let path = null;
    let pause = 0;
    if (action.type === 'move') {
      const unit = unitById(state, action.unitId);
      path = pathTo(movementRange(state, unit), idx(unit.x, unit.y), idx(action.x, action.y));
      if (!runner.skipping && seen(action.x, action.y)) camera.ensureVisible(action.x, action.y);
      pause = 90;
    } else if (action.type === 'attack') {
      const target = unitById(state, action.targetId);
      if (!runner.skipping) camera.ensureVisible(target.x, target.y);
      pause = 260;
    } else if (action.type === 'capture' || action.type === 'recruit') {
      pause = 120;
    }
    let ok = await perform(action, path);
    if (mine !== epoch) return;
    if (!ok) {
      // Should not happen: the AI only returns legal actions. Never leave the turn stuck.
      ui.busy = false;
      ok = await perform({ type: 'endTurn' });
      if (!ok) break;
    }
    if (pause) await runner.wait(pause);
  }
  if (mine !== epoch) return;
  runner.resume();
  ui.aiTurn = false;
  ui.busy = false;
  beginTurn();
}

// ---------- overlays ----------

function showEnd() {
  if (!$('overlay-end').hidden) return;
  $('end-title').textContent = `${FACTION_NAME[state.winner]} wins`;
  $('end-title').style.color = FACTION[state.winner];
  const hqTaken = state.buildings.some((b) => b.type === 'hq' && b.owner === state.winner && (b.x !== HQ_POS[state.winner].x || b.y !== HQ_POS[state.winner].y));
  $('end-detail').textContent = `${hqTaken ? 'Enemy HQ captured' : 'All enemy units destroyed'} on day ${state.day}.`;
  $('overlay-end').hidden = false;
  sound.play(aiMode() && state.winner === 1 ? 'lose' : 'win');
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
  $('diff-row').hidden = mode !== 'ai';
}

function setDifficulty(level) {
  ui.newDifficulty = level;
  for (const k of ['easy', 'normal', 'hard']) $(`diff-${k}`).classList.toggle('on', k === level);
}

function resetView() {
  runner.cancel();
  view.facing.clear();
  clearSelection();
  ui.cursor = null;
  ui.busy = false;
  ui.aiTurn = false;
  ui.pass = false;
}

function newMatch() {
  const seed = Math.max(1, Math.floor(Number($('seed').value)) || 1);
  clearGame();
  epoch++;
  resetView();
  state = createGame({ seed, mode: ui.newMode, fog: $('fog').checked, difficulty: ui.newDifficulty });
  for (const id of ['overlay-start', 'overlay-end', 'overlay-pass', 'overlay-confirm']) $(id).hidden = true;
  persist();
  camera.start();
  showBanner({ player: 0, day: 1 });
  beginTurn();
  if (!getPref('guideSeen', false)) {
    setPref('guideSeen', true);
    openHelp('play');
  }
}

function titleArt() {
  const box = $('title-art');
  box.textContent = '';
  const flip = (c) => {
    c.style.transform = 'scaleX(-1)';
    return c;
  };
  box.append(
    unitIcon('artillery', 0, 44), unitIcon('tank', 0, 48), unitIcon('infantry', 0, 44),
    el('span', { class: 'vs', text: 'VS' }),
    flip(unitIcon('infantry', 1, 44)), flip(unitIcon('tank', 1, 48)), flip(unitIcon('scout', 1, 44)),
  );
}

// ---------- wiring ----------

$('btn-end').addEventListener('click', requestEndTurn);
$('btn-confirm-yes').addEventListener('click', endTurn);
$('btn-confirm-no').addEventListener('click', () => { $('overlay-confirm').hidden = true; });
$('btn-fit').addEventListener('click', () => {
  if (camera.isFit() && state) camera.start();
  else camera.fit();
});
$('btn-menu').addEventListener('click', showStart);
$('btn-help').addEventListener('click', () => openHelp('play'));
$('btn-howto').addEventListener('click', () => openHelp('play'));
$('btn-sound').addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  $('btn-sound').classList.toggle('off', sound.muted);
  sound.play('select');
});
$('btn-continue').addEventListener('click', () => { $('overlay-start').hidden = true; });
$('btn-new').addEventListener('click', newMatch);
$('btn-again').addEventListener('click', showStart);
$('btn-view').addEventListener('click', () => { $('overlay-end').hidden = true; });
$('btn-random').addEventListener('click', randomSeed);
$('mode-ai').addEventListener('click', () => setMode('ai'));
$('mode-hotseat').addEventListener('click', () => setMode('hotseat'));
for (const k of ['easy', 'normal', 'hard']) $(`diff-${k}`).addEventListener('click', () => setDifficulty(k));
$('btn-pass').addEventListener('click', () => {
  ui.pass = false;
  $('overlay-pass').hidden = true;
  camera.start();
  refresh();
});

// ---------- boot ----------

schedule();
initHelp();
titleArt();
$('btn-sound').classList.toggle('off', sound.muted);
randomSeed();
state = loadGame();
camera.resize();
try {
  if (!state) throw new Error('no save');
  setMode(state.options.mode);
  setDifficulty(state.options.difficulty ?? 'normal');
  $('fog').checked = !!state.options.fog;
  $('seed').value = String(state.seed);
  $('overlay-start').hidden = true;
  beginTurn();
} catch {
  // No save, or one this version cannot open: start fresh.
  state = null;
  resetView();
  setMode('ai');
  showStart();
}

// Handy for debugging from the console.
window.__game = {
  get state() { return state; },
  set state(next) {
    epoch++;
    resetView();
    state = next;
    beginTurn();
  },
  get cam() { return camera.cam; },
  get ui() { return ui; },
};
