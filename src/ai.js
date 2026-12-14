// Heuristic AI. Pure: reads a state, returns one legal action for the current
// player. Call it repeatedly until it returns {type:'endTurn'}.
//
// Three levels, read from state.options.difficulty (anything else = normal):
//   easy    often settles for a merely good option, takes bad fights, buys cheap
//   normal  the baseline: best-scored option, deterministic
//   hard    looks one enemy turn ahead before committing each unit, finishes
//           wounded units, guards its HQ and buys to counter.
// No level gets extra money. With fog of war on, every level plans on what its
// own side can see: enemy units outside its vision are left out of the state
// it reasons about. Terrain and building ownership are always known, as they
// are for a human player.

import { SIZE, TERRAIN, UNITS, CAPTURE_POINTS } from './data.js';
import {
  DIRS, idx, inBounds, manhattan, movementRange, canAttack, previewAttack,
  buildingAt, canRecruit, applyAction, useBoard, hqOf, unitCapOf, visibleTiles,
} from './logic.js';

export const DIFFICULTIES = ['easy', 'normal', 'hard'];

const UNREACHABLE = 999;
const ORDER = { artillery: 0, tank: 1, scout: 2, infantry: 3 };

const levelOf = (state) => (DIFFICULTIES.includes(state.options?.difficulty) ? state.options.difficulty : 'normal');

/** `rnd` is only used on easy; normal and hard are deterministic. */
export function aiNextAction(state, rnd = Math.random) {
  useBoard(state);
  const level = levelOf(state);
  const player = state.current;
  const pending = state.units
    .filter((u) => u.owner === player && !u.done)
    .sort((a, b) => ORDER[a.type] - ORDER[b.type] || a.id - b.id);
  const known = knownState(state, player);
  if (pending.length > 0) return planUnit(known, state, pending[0], level, rnd);
  return planRecruit(known, level, rnd) ?? { type: 'endTurn' };
}

/**
 * What `player` knows: the state itself without fog, otherwise a copy with the
 * enemy units it cannot see removed. The copy has fog switched off so that
 * looking ahead from it does not hide things a second time.
 */
function knownState(state, player) {
  if (!state.options?.fog) return state;
  const seen = visibleTiles(state, player);
  return {
    ...state,
    units: state.units.filter((u) => u.owner === player || seen.has(idx(u.x, u.y))),
    options: { ...state.options, fog: false },
  };
}

/**
 * Cost for a unit of class `cls` to walk from each tile to the nearest target,
 * ignoring other units. Multi-source Dijkstra run backwards from the targets.
 */
function distanceField(state, cls, targets) {
  const dist = new Array(SIZE * SIZE).fill(UNREACHABLE);
  const open = [];
  for (const t of targets) {
    dist[idx(t.x, t.y)] = 0;
    open.push(idx(t.x, t.y));
  }
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const cur = open.splice(bi, 1)[0];
    const stepCost = TERRAIN[state.tiles[cur]][cls]; // cost of entering `cur` from a neighbour
    if (!Number.isFinite(stepCost)) continue;
    const cx = cur % SIZE;
    const cy = Math.floor(cur / SIZE);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny);
      if (!Number.isFinite(TERRAIN[state.tiles[n]][cls])) continue;
      const nd = dist[cur] + stepCost;
      if (nd < dist[n]) {
        dist[n] = nd;
        open.push(n);
      }
    }
  }
  return dist;
}

function objectives(state, unit) {
  const enemies = state.units.filter((u) => u.owner !== unit.owner);
  if (UNITS[unit.type].captures) {
    const open = state.buildings.filter((b) => {
      if (b.owner === unit.owner) return false;
      const holder = state.units.find((u) => u.x === b.x && u.y === b.y);
      return !holder || holder.id === unit.id || holder.owner !== unit.owner || !UNITS[holder.type].captures;
    });
    if (open.length > 0) return open;
    return enemies;
  }
  return [...enemies, hqOf(state, 1 - unit.owner)];
}

/**
 * Material, buildings and capture progress from `player`'s side. Hard only.
 * `partial` says the state holds only the enemy units `player` can see. Then
 * having none of them left is not a win, since more may be out of sight; only
 * taking the enemy HQ is.
 */
export function evaluate(state, player, partial = false) {
  if (state.winner !== null) {
    const tookHq = state.buildings.filter((b) => b.type === 'hq' && b.owner === player).length > 1;
    if (state.winner !== player) return -1e6;
    if (!partial || tookHq) return 1e6;
  }
  let v = 0;
  for (const u of state.units) v += (u.owner === player ? 1 : -1) * UNITS[u.type].cost * (0.35 + 0.065 * u.hp);
  for (const b of state.buildings) {
    if (b.type !== 'hq' && b.owner !== null) v += b.owner === player ? 260 : -260;
    if (b.capture < CAPTURE_POINTS) {
      const holder = state.units.find((u) => u.x === b.x && u.y === b.y);
      if (holder) v += (holder.owner === player ? 1 : -1) * (CAPTURE_POINTS - b.capture) * (b.type === 'hq' ? 150 : 13);
    }
  }
  return v;
}

/**
 * The state after the other side has moved its units the way the normal AI
 * would. What it recruits afterwards is left out: counting it would make
 * killing a unit look bad whenever the enemy is at its unit limit with money
 * to spare, since the kill frees the slot for a fresh unit.
 */
function afterEnemyTurn(state) {
  if (state.winner !== null) return state;
  let s = applyAction({ ...state, options: { ...state.options, difficulty: 'normal' } }, { type: 'endTurn' });
  const enemy = s.current;
  for (let i = 0; i < 60 && s.winner === null && s.current === enemy; i++) {
    const action = aiNextAction(s);
    if (action.type === 'endTurn' || action.type === 'recruit') break;
    s = applyAction(s, action);
  }
  return s;
}

const LOOKAHEAD = 5; // options per unit that get the one-turn lookahead
const IN_THE_WAY = 200; // cost of resting on a building the unit cannot take

/**
 * `state` is what the player knows and is all the planning looks at. `real`
 * is only used for where the unit can actually stop: a hidden enemy still
 * blocks the way, as it does for a human player.
 */
function planUnit(state, real, unit, level, rnd) {
  const player = unit.owner;
  const partial = state !== real;
  const spec = UNITS[unit.type];
  const hard = level === 'hard';
  const easy = level === 'easy';
  const enemies = state.units.filter((u) => u.owner !== player);
  const field = distanceField(state, spec.cls, objectives(state, unit));
  const here = idx(unit.x, unit.y);
  const tiles = unit.moved ? [here] : [...movementRange(real, unit).stops].sort((a, b) => a - b);
  const myHq = hqOf(state, player);
  const counterWeight = hard ? 1 : 0.6;

  const options = [];
  let progress = 0; // how good the tile itself is, set per tile below
  const consider = (score, tile, action) => options.push({ score, tile, action, progress });

  for (const tile of tiles) {
    const x = tile % SIZE;
    const y = Math.floor(tile / SIZE);
    const virt = { ...unit, x, y, moved: unit.moved || tile !== here };
    const defense = TERRAIN[state.tiles[tile]].defense;
    const b = buildingAt(state, x, y);
    progress = -field[tile] * 10 + defense * 3;
    // A unit that cannot capture only gets in its own infantry's way there.
    if (!spec.captures && b && b.owner !== player) progress -= IN_THE_WAY;

    // Capture.
    if (spec.captures && b && b.owner !== player) {
      consider(3000 + (b.type === 'hq' ? 2000 : 0) + (b.capture <= unit.hp ? 500 : 0) - b.capture, tile, { type: 'capture', unitId: unit.id });
    }

    // Attack.
    for (const e of enemies) {
      if (!canAttack(virt, e)) continue;
      const { damage, counter } = previewAttack(state, virt, e);
      let value = damage * UNITS[e.type].cost - counterWeight * counter * spec.cost;
      if (damage >= e.hp) value += hard ? 600 : 300;
      const eb = buildingAt(state, e.x, e.y);
      if (eb && eb.owner !== e.owner && UNITS[e.type].captures) value += eb.type === 'hq' ? 3000 : 400;
      if (hard) {
        value += (10 - e.hp) * 12; // finish what is already hurt
        if (manhattan(e, myHq) <= 3) value += 250; // clear the home ground
        if (UNITS[e.type].indirect) value += 120; // guns are worth hunting
      }
      if (easy) value += 150; // picks fights it should not
      if (value <= 0) continue;
      consider(1000 + value + defense * 5, tile, { type: 'attack', unitId: unit.id, targetId: e.id });
    }

    // Reposition.
    let score = progress;
    if (spec.indirect) {
      let inRange = false;
      let adjacent = false;
      for (const e of enemies) {
        const d = manhattan(virt, e);
        if (d === 1) adjacent = true;
        if (d >= spec.minRange && d <= spec.maxRange) inRange = true;
      }
      if (inRange) score += 60;
      if (adjacent) score -= 90;
    }
    consider(score, tile, { type: 'wait', unitId: unit.id });
  }

  // Stable order: best score first, earliest considered first among equals.
  let best = options[0];
  for (const o of options) if (o.score > best.score) best = o;
  if (easy && options.length > 1 && rnd() < 0.55) {
    const ranked = options.map((o, i) => [o, i]).sort((p, q) => q[0].score - p[0].score || p[1] - q[1]);
    best = ranked[Math.min(ranked.length - 1, 1 + Math.floor(rnd() * 4))][0];
  }

  if (hard && options.length > 1) {
    // Replay the most promising options with the enemy's answer and keep the
    // one that leaves the best position.
    const ranked = options.map((o, i) => [o, i]).sort((p, q) => q[0].score - p[0].score || p[1] - q[1]).slice(0, LOOKAHEAD);
    let top = -Infinity;
    for (const [o] of ranked) {
      let s = state;
      if (o.tile !== here) s = applyAction(s, { type: 'move', unitId: unit.id, x: o.tile % SIZE, y: Math.floor(o.tile / SIZE) });
      s = applyAction(s, o.action);
      const value = evaluate(afterEnemyTurn(s), player, partial) + o.progress * 1.2;
      if (value > top) {
        top = value;
        best = o;
      }
    }
  }

  if (best.tile !== here) {
    return { type: 'move', unitId: unit.id, x: best.tile % SIZE, y: Math.floor(best.tile / SIZE) };
  }
  return best.action;
}

function wantedUnit(state, level, rnd) {
  const player = state.current;
  const mine = state.units.filter((u) => u.owner === player);
  const theirs = state.units.filter((u) => u.owner !== player);
  const count = (list, type) => list.filter((u) => u.type === type).length;

  if (level === 'easy') {
    if (rnd() < 0.3) return null; // sometimes forgets to recruit
    if (count(mine, 'infantry') < 4) return 'infantry';
    return rnd() < 0.5 ? 'scout' : 'tank';
  }
  if (level === 'hard') {
    const toTake = state.buildings.filter((b) => b.owner !== player).length;
    const wantInfantry = toTake > 2 ? 3 : 2;
    if (count(mine, 'infantry') < wantInfantry) return 'infantry';
    if (count(mine, 'tank') < 1) return 'tank';
    const guns = count(theirs, 'tank') >= 2 ? 2 : 1;
    if (count(mine, 'artillery') < guns) return 'artillery';
    return 'tank';
  }
  if (count(mine, 'infantry') < 3) return 'infantry';
  if (count(mine, 'artillery') < 1 && count(mine, 'tank') >= 1) return 'artillery';
  return 'tank';
}

function planRecruit(state, level, rnd) {
  const player = state.current;
  if (state.units.filter((u) => u.owner === player).length >= unitCapOf(state)) return null;
  const want = wantedUnit(state, level, rnd);
  if (want === null) return null;

  const enemyHq = hqOf(state, 1 - player);
  const spots = state.buildings
    .filter((b) => canRecruit(state, b.x, b.y, want))
    .sort((a, b) => manhattan(a, enemyHq) - manhattan(b, enemyHq) || idx(a.x, a.y) - idx(b.x, b.y));
  if (spots.length === 0) return null;
  return { type: 'recruit', x: spots[0].x, y: spots[0].y, unitType: want };
}
