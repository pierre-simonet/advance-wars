// Heuristic AI. Pure: reads a state, returns one legal action for the current
// player. Call it repeatedly until it returns {type:'endTurn'}.

import { SIZE, TERRAIN, UNITS, UNIT_CAP, HQ_POS } from './data.js';
import {
  DIRS, idx, inBounds, manhattan, movementRange, canAttack, previewAttack,
  buildingAt, canRecruit,
} from './logic.js';

const UNREACHABLE = 999;
const ORDER = { artillery: 0, tank: 1, scout: 2, infantry: 3 };

export function aiNextAction(state) {
  const player = state.current;
  const pending = state.units
    .filter((u) => u.owner === player && !u.done)
    .sort((a, b) => ORDER[a.type] - ORDER[b.type] || a.id - b.id);
  if (pending.length > 0) return planUnit(state, pending[0]);
  return planRecruit(state) ?? { type: 'endTurn' };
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
  return [...enemies, HQ_POS[1 - unit.owner]];
}

function planUnit(state, unit) {
  const player = unit.owner;
  const spec = UNITS[unit.type];
  const enemies = state.units.filter((u) => u.owner !== player);
  const field = distanceField(state, spec.cls, objectives(state, unit));
  const here = idx(unit.x, unit.y);
  const tiles = unit.moved ? [here] : [...movementRange(state, unit).stops].sort((a, b) => a - b);

  let best = null;
  const consider = (score, tile, action) => {
    if (best === null || score > best.score) best = { score, tile, action };
  };

  for (const tile of tiles) {
    const x = tile % SIZE;
    const y = Math.floor(tile / SIZE);
    const virt = { ...unit, x, y, moved: unit.moved || tile !== here };
    const defense = TERRAIN[state.tiles[tile]].defense;

    // Capture.
    const b = buildingAt(state, x, y);
    if (spec.captures && b && b.owner !== player) {
      consider(3000 + (b.type === 'hq' ? 2000 : 0) + (b.capture <= unit.hp ? 500 : 0) - b.capture, tile, { type: 'capture', unitId: unit.id });
    }

    // Attack.
    for (const e of enemies) {
      if (!canAttack(virt, e)) continue;
      const { damage, counter } = previewAttack(state, virt, e);
      let value = damage * UNITS[e.type].cost - 0.6 * counter * spec.cost;
      if (damage >= e.hp) value += 300;
      const eb = buildingAt(state, e.x, e.y);
      if (eb && eb.owner !== e.owner && UNITS[e.type].captures) value += eb.type === 'hq' ? 3000 : 400;
      if (value <= 0) continue;
      consider(1000 + value + defense * 5, tile, { type: 'attack', unitId: unit.id, targetId: e.id });
    }

    // Reposition.
    let score = -field[tile] * 10 + defense * 3;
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

  if (best.tile !== here) {
    return { type: 'move', unitId: unit.id, x: best.tile % SIZE, y: Math.floor(best.tile / SIZE) };
  }
  return best.action;
}

function planRecruit(state) {
  const player = state.current;
  const mine = state.units.filter((u) => u.owner === player);
  if (mine.length >= UNIT_CAP) return null;
  const count = (type) => mine.filter((u) => u.type === type).length;

  let want = 'tank';
  if (count('infantry') < 3) want = 'infantry';
  else if (count('artillery') < 1 && count('tank') >= 1) want = 'artillery';

  const enemyHq = HQ_POS[1 - player];
  const spots = state.buildings
    .filter((b) => canRecruit(state, b.x, b.y, want))
    .sort((a, b) => manhattan(a, enemyHq) - manhattan(b, enemyHq) || idx(a.x, a.y) - idx(b.x, b.y));
  if (spots.length === 0) return null;
  return { type: 'recruit', x: spots[0].x, y: spots[0].y, unitType: want };
}
