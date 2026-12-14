// Game rules. Pure functions over a plain, JSON-serialisable state. No DOM.
//
// State shape:
//   { seed, size, tiles: string[size*size], buildings: [{type, owner, x, y, capture}],
//     units: [{id, type, owner, x, y, hp, moved, done}], funds: [n, n],
//     current: 0|1, day, winner: null|0|1, nextId, unitCap, theme (the field, a key of FIELDS),
//     stats: [{built, lost, kills, captured}, ...], options: {mode, fog, difficulty} }
//   Older saves have no size, unitCap, theme or stats: they read as 12, 8,
//   'summer' and zeros.
//
// Actions:
//   {type:'move', unitId, x, y}      {type:'attack', unitId, targetId}
//   {type:'capture', unitId}         {type:'wait', unitId}
//   {type:'recruit', x, y, unitType} {type:'endTurn'}
//   {type:'merge', unitId, targetId}

import {
  SIZE, DEFAULT_SIZE, MAX_HP, UNIT_CAP, CAPTURE_POINTS, INCOME_PER_BUILDING, BUILDING_VISION, REPAIR_HP,
  TERRAIN, UNITS, UNIT_TYPES, BASE_DAMAGE,
  setBoardSize, unitCapFor, hqPositions,
} from './data.js';
import { generateMap } from './map.js';

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const idx = (x, y) => y * SIZE + x;
export const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < SIZE && y < SIZE;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Points the shared board size at this state's board. Call before working on a state. */
export function useBoard(state) {
  const size = state.size ?? DEFAULT_SIZE;
  if (size !== SIZE) setBoardSize(size);
  return state;
}

const newStats = () => [{ built: 0, lost: 0, kills: 0, captured: 0 }, { built: 0, lost: 0, kills: 0, captured: 0 }];

export function emptyState(overrides = {}) {
  const size = overrides.size ?? DEFAULT_SIZE;
  setBoardSize(size);
  return {
    seed: 0,
    size,
    unitCap: UNIT_CAP,
    theme: 'summer',
    stats: newStats(),
    tiles: new Array(size * size).fill('plains'),
    buildings: [],
    units: [],
    funds: [0, 0],
    current: 0,
    day: 1,
    winner: null,
    nextId: 1,
    options: { mode: 'hotseat', fog: false },
    ...overrides,
  };
}

/**
 * A new skirmish. Nobody starts with units: each side recruits its own from its HQ.
 * `field` is a key of FIELDS; anything else ('random') lets the seed pick one.
 */
export function createGame({ seed = 1, mode = 'hotseat', fog = false, difficulty = 'normal', size = DEFAULT_SIZE, field = 'random' } = {}) {
  const { tiles, buildings, field: theme } = generateMap(seed, size, field);
  const state = emptyState({
    seed, size, tiles, buildings,
    unitCap: unitCapFor(size),
    theme,
    options: { mode, fog, difficulty },
  });
  state.funds[0] = incomeFor(state, 0);
  return state;
}

export const unitAt = (state, x, y) => state.units.find((u) => u.x === x && u.y === y) ?? null;
export const unitById = (state, id) => state.units.find((u) => u.id === id) ?? null;
export const buildingAt = (state, x, y) => state.buildings.find((b) => b.x === x && b.y === y) ?? null;
export const terrainAt = (state, x, y) => TERRAIN[state.tiles[idx(x, y)]];
/** The HQ a player holds (its position never changes while the match is on). */
export const hqOf = (state, player) => state.buildings.find((b) => b.type === 'hq' && b.owner === player) ?? hqPositions(state.size ?? DEFAULT_SIZE)[player];
export const unitCapOf = (state) => state.unitCap ?? UNIT_CAP;

export function incomeFor(state, player) {
  return state.buildings.filter((b) => b.owner === player).length * INCOME_PER_BUILDING;
}

/**
 * Dijkstra over terrain cost from the unit's tile, limited by its move points.
 * Returns:
 *   dist  Map<tileIndex, cost> for every tile the unit can enter or cross
 *   prev  Map<tileIndex, tileIndex> to rebuild paths
 *   stops Set<tileIndex> of tiles it may end on (its own tile included)
 */
export function movementRange(state, unit) {
  const { cls, move } = UNITS[unit.type];
  const occupant = new Map(state.units.map((u) => [idx(u.x, u.y), u]));
  const start = idx(unit.x, unit.y);
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const settled = new Set();

  for (;;) {
    let cur = -1;
    let best = Infinity;
    for (const [k, d] of dist) {
      if (!settled.has(k) && d < best) {
        best = d;
        cur = k;
      }
    }
    if (cur < 0) break;
    settled.add(cur);
    const cx = cur % SIZE;
    const cy = Math.floor(cur / SIZE);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny);
      const other = occupant.get(n);
      if (other && other.owner !== unit.owner) continue; // enemies block
      const nd = best + TERRAIN[state.tiles[n]][cls];
      if (nd > move) continue;
      if (nd < (dist.get(n) ?? Infinity)) {
        dist.set(n, nd);
        prev.set(n, cur);
      }
    }
  }

  const stops = new Set();
  for (const k of dist.keys()) {
    const other = occupant.get(k);
    if (!other || other.id === unit.id) stops.add(k);
  }
  return { dist, prev, stops };
}

/** Tile indexes from `from` to `to`, both included, using a movementRange result. */
export function pathTo(range, from, to) {
  const path = [to];
  let cur = to;
  while (cur !== from) {
    cur = range.prev.get(cur);
    if (cur === undefined) return [from];
    path.push(cur);
  }
  return path.reverse();
}

/** True if `attacker` (as positioned and flagged) may attack `target`. */
export function canAttack(attacker, target) {
  if (attacker.owner === target.owner) return false;
  const spec = UNITS[attacker.type];
  if (spec.indirect && attacker.moved) return false;
  const d = manhattan(attacker, target);
  return d >= spec.minRange && d <= spec.maxRange;
}

export function attackTargets(state, unit) {
  if (unit.done) return [];
  return state.units.filter((t) => canAttack(unit, t));
}

/** Damage `attacker` deals to `defender` where the defender stands. Integer maths only. */
export function computeDamage(state, attacker, defender) {
  const base = BASE_DAMAGE[attacker.type][defender.type];
  const defense = terrainAt(state, defender.x, defender.y).defense;
  return Math.max(1, Math.floor((base * attacker.hp * (10 - defense)) / 100));
}

function canCounter(attacker, defender) {
  return !UNITS[attacker.type].indirect && !UNITS[defender.type].indirect && manhattan(attacker, defender) === 1;
}

/**
 * Every tile `unit` could hit this turn, as a Set of tile indexes: the attack
 * ring around each tile it may stop on. A unit that has moved, or that cannot
 * fire after moving, only reaches from where it stands. Empty once it has acted,
 * and for a unit that cannot fire after moving once it has moved.
 */
export function attackReach(state, unit) {
  const reach = new Set();
  const { minRange, maxRange, indirect } = UNITS[unit.type];
  if (unit.done || (indirect && unit.moved)) return reach;
  const from = unit.moved || indirect ? [idx(unit.x, unit.y)] : movementRange(state, unit).stops;
  for (const s of from) {
    const sx = s % SIZE;
    const sy = Math.floor(s / SIZE);
    for (let dy = -maxRange; dy <= maxRange; dy++) {
      const span = maxRange - Math.abs(dy);
      for (let dx = -span; dx <= span; dx++) {
        if (Math.abs(dx) + Math.abs(dy) < minRange) continue;
        if (inBounds(sx + dx, sy + dy)) reach.add(idx(sx + dx, sy + dy));
      }
    }
  }
  return reach;
}

/** { damage, counter } for an attack, without applying it. */
export function previewAttack(state, attacker, defender) {
  const damage = Math.min(defender.hp, computeDamage(state, attacker, defender));
  let counter = 0;
  const left = defender.hp - damage;
  if (left > 0 && canCounter(attacker, defender)) {
    counter = Math.min(attacker.hp, computeDamage(state, { ...defender, hp: left }, attacker));
  }
  return { damage, counter };
}

export function canCapture(state, unit) {
  if (unit.done || !UNITS[unit.type].captures) return false;
  const b = buildingAt(state, unit.x, unit.y);
  return b !== null && b.owner !== unit.owner;
}

/**
 * How full a player's army is: `level` is 'full' at the unit cap, 'last' with
 * one place left, otherwise 'open'.
 */
export function armyStatus(state, player) {
  const count = state.units.filter((u) => u.owner === player).length;
  const cap = unitCapOf(state);
  return { count, cap, level: count >= cap ? 'full' : count === cap - 1 ? 'last' : 'open' };
}

export function canRecruit(state, x, y, unitType) {
  const player = state.current;
  const spec = UNITS[unitType];
  if (!spec || !inBounds(x, y)) return false;
  const b = buildingAt(state, x, y);
  if (!b || b.owner !== player || unitAt(state, x, y)) return false;
  if (state.funds[player] < spec.cost) return false;
  return armyStatus(state, player).level !== 'full';
}

/** Tiles a player currently sees, as a Set of tile indexes. */
export function visibleTiles(state, player) {
  const seen = new Set();
  const reveal = (cx, cy, radius) => {
    for (let dy = -radius; dy <= radius; dy++) {
      const span = radius - Math.abs(dy);
      for (let dx = -span; dx <= span; dx++) {
        if (inBounds(cx + dx, cy + dy)) seen.add(idx(cx + dx, cy + dy));
      }
    }
  };
  for (const u of state.units) if (u.owner === player) reveal(u.x, u.y, UNITS[u.type].vision);
  for (const b of state.buildings) if (b.owner === player) reveal(b.x, b.y, BUILDING_VISION);
  return seen;
}

/** Friendly units next to `unit` it may join: same type, and at least one of the two is damaged. */
export function mergeTargets(state, unit) {
  if (unit.done) return [];
  return state.units.filter((t) => t.id !== unit.id && t.owner === unit.owner && t.type === unit.type &&
    manhattan(t, unit) === 1 && (t.hp < MAX_HP || unit.hp < MAX_HP));
}

function cloneState(state) {
  return {
    ...state,
    stats: (state.stats ?? newStats()).map((s) => ({ ...s })),
    units: state.units.map((u) => ({ ...u })),
    buildings: state.buildings.map((b) => ({ ...b })),
    funds: [...state.funds],
  };
}

/** Capture progress is lost when no enemy capturer stands on the building. */
function resetAbandonedCaptures(s) {
  for (const b of s.buildings) {
    if (b.capture === CAPTURE_POINTS) continue;
    const u = unitAt(s, b.x, b.y);
    if (!u || u.owner === b.owner || !UNITS[u.type].captures) b.capture = CAPTURE_POINTS;
  }
}

function ownActiveUnit(s, id) {
  const u = unitById(s, id);
  if (!u) throw new Error(`no unit ${id}`);
  if (u.owner !== s.current) throw new Error(`unit ${id} is not yours`);
  if (u.done) throw new Error(`unit ${id} has already acted`);
  return u;
}

/** Returns the state after `action`. Throws on an illegal action. Never mutates `state`. */
export function applyAction(state, action) {
  if (state.winner !== null) throw new Error('the game is over');
  useBoard(state);
  const s = cloneState(state);
  const player = s.current;

  switch (action.type) {
    case 'move': {
      const u = ownActiveUnit(s, action.unitId);
      if (u.moved) throw new Error('unit has already moved');
      if (!inBounds(action.x, action.y)) throw new Error('out of bounds');
      if (u.x === action.x && u.y === action.y) throw new Error('already there');
      if (!movementRange(s, u).stops.has(idx(action.x, action.y))) throw new Error('tile not reachable');
      u.x = action.x;
      u.y = action.y;
      u.moved = true;
      resetAbandonedCaptures(s);
      break;
    }
    case 'attack': {
      const u = ownActiveUnit(s, action.unitId);
      const target = unitById(s, action.targetId);
      if (!target) throw new Error('no such target');
      if (!canAttack(u, target)) throw new Error('target cannot be attacked');
      const { damage, counter } = previewAttack(s, u, target);
      target.hp -= damage;
      u.hp -= counter;
      u.moved = true;
      u.done = true;
      for (const dead of s.units.filter((x) => x.hp <= 0)) {
        s.stats[dead.owner].lost++;
        s.stats[1 - dead.owner].kills++;
      }
      s.units = s.units.filter((x) => x.hp > 0);
      resetAbandonedCaptures(s);
      for (const p of [1 - player, player]) {
        if (s.winner === null && !s.units.some((x) => x.owner === p)) s.winner = 1 - p;
      }
      break;
    }
    case 'capture': {
      const u = ownActiveUnit(s, action.unitId);
      if (!canCapture(s, u)) throw new Error('nothing to capture here');
      const b = buildingAt(s, u.x, u.y);
      b.capture -= u.hp;
      if (b.capture <= 0) {
        b.owner = player;
        b.capture = CAPTURE_POINTS;
        s.stats[player].captured++;
        if (b.type === 'hq') s.winner = player;
      }
      u.moved = true;
      u.done = true;
      break;
    }
    case 'merge': {
      const u = ownActiveUnit(s, action.unitId);
      const target = mergeTargets(s, u).find((t) => t.id === action.targetId);
      if (!target) throw new Error('cannot join that unit');
      target.hp = Math.min(MAX_HP, target.hp + u.hp);
      s.units = s.units.filter((x) => x.id !== u.id);
      resetAbandonedCaptures(s);
      break;
    }
    case 'wait': {
      const u = ownActiveUnit(s, action.unitId);
      u.moved = true;
      u.done = true;
      break;
    }
    case 'recruit': {
      if (!canRecruit(s, action.x, action.y, action.unitType)) throw new Error('cannot recruit that here');
      s.funds[player] -= UNITS[action.unitType].cost;
      s.stats[player].built++;
      s.units.push({ id: s.nextId++, type: action.unitType, owner: player, x: action.x, y: action.y, hp: MAX_HP, moved: true, done: true });
      break;
    }
    case 'endTurn': {
      for (const u of s.units) {
        u.moved = false;
        u.done = false;
      }
      s.current = 1 - player;
      if (s.current === 0) s.day++;
      s.funds[s.current] += incomeFor(s, s.current);
      // Units resting on a building their side owns are repaired.
      for (const u of s.units) {
        if (u.owner !== s.current || u.hp >= MAX_HP) continue;
        const b = buildingAt(s, u.x, u.y);
        if (b && b.owner === u.owner) u.hp = Math.min(MAX_HP, u.hp + REPAIR_HP);
      }
      break;
    }
    default:
      throw new Error(`unknown action ${action.type}`);
  }
  return s;
}

/** Every action the current player may take. Empty once the game is over. */
export function legalActions(state) {
  if (state.winner !== null) return [];
  useBoard(state);
  const player = state.current;
  const actions = [];
  for (const u of state.units) {
    if (u.owner !== player || u.done) continue;
    if (!u.moved) {
      const here = idx(u.x, u.y);
      for (const t of movementRange(state, u).stops) {
        if (t !== here) actions.push({ type: 'move', unitId: u.id, x: t % SIZE, y: Math.floor(t / SIZE) });
      }
    }
    for (const t of attackTargets(state, u)) actions.push({ type: 'attack', unitId: u.id, targetId: t.id });
    if (canCapture(state, u)) actions.push({ type: 'capture', unitId: u.id });
    for (const t of mergeTargets(state, u)) actions.push({ type: 'merge', unitId: u.id, targetId: t.id });
    actions.push({ type: 'wait', unitId: u.id });
  }
  for (const b of state.buildings) {
    for (const unitType of UNIT_TYPES) {
      if (canRecruit(state, b.x, b.y, unitType)) actions.push({ type: 'recruit', x: b.x, y: b.y, unitType });
    }
  }
  actions.push({ type: 'endTurn' });
  return actions;
}
