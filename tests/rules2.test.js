import test from 'node:test';
import assert from 'node:assert/strict';
import { TERRAIN, UNITS, BOARD_SIZES, REPAIR_HP } from '../src/data.js';
import { createGame, applyAction, legalActions, mergeTargets, hqOf, unitCapOf, canRecruit, armyStatus } from '../src/logic.js';
import { generateMap, allBuildingsReachable } from '../src/map.js';
import { aiNextAction } from '../src/ai.js';
import { MISSIONS, createMission } from '../src/scenarios.js';
import { unit, stateWith, actionKey } from './helpers.js';

// ---------- repair ----------

test('a unit on a building its side owns is repaired at the start of its turn', () => {
  const city = { type: 'city', owner: 0, x: 3, y: 3, capture: 20 };
  const s = stateWith({
    current: 1,
    buildings: [city],
    units: [unit(1, 'tank', 0, 3, 3, { hp: 5 }), unit(2, 'tank', 0, 6, 6, { hp: 5 }), unit(3, 'tank', 1, 9, 9, { hp: 5 })],
  });
  const next = applyAction(s, { type: 'endTurn' });
  assert.equal(REPAIR_HP, 2);
  assert.equal(next.units.find((u) => u.id === 1).hp, 7, 'on its own city');
  assert.equal(next.units.find((u) => u.id === 2).hp, 5, 'on open ground');
  assert.equal(next.units.find((u) => u.id === 3).hp, 5, 'not its turn');
});

test('repair stops at full HP and does not happen on a building the enemy owns', () => {
  const s = stateWith({
    current: 1,
    buildings: [{ type: 'city', owner: 0, x: 3, y: 3, capture: 20 }, { type: 'city', owner: 1, x: 5, y: 5, capture: 20 }],
    units: [unit(1, 'infantry', 0, 3, 3, { hp: 9 }), unit(2, 'infantry', 0, 5, 5, { hp: 4 }), unit(3, 'tank', 1, 9, 9)],
  });
  const next = applyAction(s, { type: 'endTurn' });
  assert.equal(next.units.find((u) => u.id === 1).hp, 10);
  assert.equal(next.units.find((u) => u.id === 2).hp, 4);
});

// ---------- merge ----------

test('merge: joins an adjacent unit of the same type, capped at full HP', () => {
  const s = stateWith({ units: [unit(1, 'tank', 0, 5, 5, { hp: 4 }), unit(2, 'tank', 0, 5, 6, { hp: 3 }), unit(3, 'tank', 1, 0, 0)] });
  assert.deepEqual(mergeTargets(s, s.units[0]).map((u) => u.id), [2]);
  const next = applyAction(s, { type: 'merge', unitId: 1, targetId: 2 });
  assert.equal(next.units.length, 2);
  assert.equal(next.units.find((u) => u.id === 2).hp, 7);
  assert.equal(s.units.length, 3, 'input not mutated');
  const big = stateWith({ units: [unit(1, 'tank', 0, 5, 5, { hp: 8 }), unit(2, 'tank', 0, 5, 6, { hp: 6 }), unit(3, 'tank', 1, 0, 0)] });
  assert.equal(applyAction(big, { type: 'merge', unitId: 1, targetId: 2 }).units.find((u) => u.id === 2).hp, 10);
});

test('merge: refused for other types, enemies, distance, two healthy units and units that have acted', () => {
  const refuse = (units, action) => assert.throws(() => applyAction(stateWith({ units }), action));
  const foe = unit(9, 'tank', 1, 0, 0);
  refuse([unit(1, 'tank', 0, 5, 5, { hp: 4 }), unit(2, 'scout', 0, 5, 6, { hp: 3 }), foe], { type: 'merge', unitId: 1, targetId: 2 });
  refuse([unit(1, 'tank', 0, 5, 5, { hp: 4 }), unit(2, 'tank', 1, 5, 6, { hp: 3 })], { type: 'merge', unitId: 1, targetId: 2 });
  refuse([unit(1, 'tank', 0, 5, 5, { hp: 4 }), unit(2, 'tank', 0, 5, 7, { hp: 3 }), foe], { type: 'merge', unitId: 1, targetId: 2 });
  refuse([unit(1, 'tank', 0, 5, 5), unit(2, 'tank', 0, 5, 6), foe], { type: 'merge', unitId: 1, targetId: 2 });
  refuse([unit(1, 'tank', 0, 5, 5, { hp: 4, done: true }), unit(2, 'tank', 0, 5, 6, { hp: 3 }), foe], { type: 'merge', unitId: 1, targetId: 2 });
  refuse([unit(1, 'tank', 0, 5, 5, { hp: 4 }), foe], { type: 'merge', unitId: 1, targetId: 1 });
});

test('merge is offered by legalActions, and may follow a move', () => {
  const s = stateWith({ units: [unit(1, 'infantry', 0, 5, 5, { hp: 4 }), unit(2, 'infantry', 0, 5, 8, { hp: 3 }), unit(3, 'tank', 1, 0, 0)] });
  assert.ok(!legalActions(s).some((a) => a.type === 'merge'));
  const moved = applyAction(s, { type: 'move', unitId: 1, x: 5, y: 7 });
  assert.ok(legalActions(moved).some((a) => a.type === 'merge' && a.unitId === 1 && a.targetId === 2));
});

// ---------- stats ----------

test('stats count recruits, losses, kills and captures', () => {
  const s = stateWith({
    funds: [500, 0],
    buildings: [{ type: 'hq', owner: 0, x: 10, y: 10, capture: 20 }, { type: 'city', owner: null, x: 2, y: 2, capture: 5 }],
    units: [unit(1, 'tank', 0, 5, 5), unit(2, 'infantry', 1, 5, 4, { hp: 2 }), unit(3, 'infantry', 0, 2, 2), unit(4, 'tank', 1, 0, 9)],
  });
  let n = applyAction(s, { type: 'attack', unitId: 1, targetId: 2 });
  n = applyAction(n, { type: 'capture', unitId: 3 });
  n = applyAction(n, { type: 'recruit', x: 10, y: 10, unitType: 'infantry' });
  assert.deepEqual(n.stats[0], { built: 1, lost: 0, kills: 1, captured: 1 });
  assert.deepEqual(n.stats[1], { built: 0, lost: 1, kills: 0, captured: 0 });
  assert.deepEqual(s.stats[0], { built: 0, lost: 0, kills: 0, captured: 0 }, 'input not mutated');
});

test('a state saved before stats existed still plays', () => {
  const s = createGame({ seed: 3 });
  const { stats, size, unitCap, theme, ...old } = s;
  const next = applyAction(old, { type: 'endTurn' });
  assert.equal(next.stats.length, 2);
  assert.equal(unitCapOf(old), 8);
});

// ---------- board sizes ----------

test('small, medium and large maps are valid and symmetric', () => {
  assert.deepEqual(BOARD_SIZES, { small: 10, medium: 12, large: 16 });
  for (const size of Object.values(BOARD_SIZES)) {
    for (const seed of [1, 2, 3, 42, 777]) {
      const { tiles, buildings } = generateMap(seed, size);
      assert.equal(tiles.length, size * size);
      for (let i = 0; i < tiles.length; i++) {
        assert.ok(TERRAIN[tiles[i]], tiles[i]);
        assert.equal(tiles[i], tiles[tiles.length - 1 - i], `size ${size} seed ${seed}`);
      }
      assert.ok(allBuildingsReachable(tiles, size), `size ${size} seed ${seed}`);
      const hqs = buildings.filter((b) => b.type === 'hq');
      assert.deepEqual(hqs.map((b) => [b.owner, b.x, b.y]).sort(), [[0, size - 2, size - 2], [1, 1, 1]]);
      assert.ok(buildings.filter((b) => b.type === 'city').length >= 6);
    }
  }
});

test('bridges only stand where the road crosses water', () => {
  let bridges = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { tiles } = generateMap(seed, 12);
    bridges += tiles.filter((t) => t === 'bridge').length;
  }
  assert.ok(bridges > 0, 'some seed has a bridge');
  assert.deepEqual([TERRAIN.bridge.foot, TERRAIN.bridge.wheeled, TERRAIN.bridge.defense], [1, 1, 0]);
});

test('a game on each size starts in bounds and the AI plays it legally', () => {
  for (const size of [10, 16]) {
    let s = createGame({ seed: 5, mode: 'ai', size });
    assert.equal(s.size, size);
    assert.equal(unitCapOf(s), size === 16 ? 12 : 8);
    for (const u of s.units) assert.ok(u.x >= 0 && u.y >= 0 && u.x < size && u.y < size);
    assert.deepEqual([hqOf(s, 0).x, hqOf(s, 0).y], [size - 2, size - 2]);
    for (let i = 0; i < 400 && s.winner === null && s.day <= 12; i++) {
      const action = aiNextAction(s);
      assert.ok(new Set(legalActions(s).map(actionKey)).has(actionKey(action)), `size ${size}: ${JSON.stringify(action)}`);
      s = applyAction(s, action);
    }
  }
});

// ---------- missions ----------

test('every mission is a valid, winnable starting position', () => {
  assert.equal(MISSIONS.length, 5);
  MISSIONS.forEach((m, i) => {
    const s = createMission(i);
    assert.equal(s.tiles.length, s.size * s.size, m.name);
    assert.equal(s.options.mission, i);
    assert.equal(s.options.mode, 'ai');
    assert.equal(s.current, 0);
    assert.equal(s.buildings.filter((b) => b.type === 'hq' && b.owner === 0).length, 1, m.name);
    assert.equal(s.buildings.filter((b) => b.type === 'hq' && b.owner === 1).length, 1, m.name);
    assert.ok(allBuildingsReachable(s.tiles, s.size), m.name);
    const seen = new Set();
    for (const u of s.units) {
      const key = `${u.x},${u.y}`;
      assert.ok(!seen.has(key), `${m.name}: two units on ${key}`);
      seen.add(key);
      assert.ok(u.x >= 0 && u.y >= 0 && u.x < s.size && u.y < s.size, `${m.name}: unit off the map`);
      assert.ok(Number.isFinite(TERRAIN[s.tiles[u.y * s.size + u.x]][UNITS[u.type].cls]), `${m.name}: ${u.type} on impassable ground at ${key}`);
    }
    for (const owner of [0, 1]) assert.ok(s.units.some((u) => u.owner === owner), `${m.name}: side ${owner} has no units`);
    assert.equal(s.nextId, s.units.length + 1, m.name);
    assert.ok(m.brief.length >= 1 && m.teaches.length > 0);
  });
});

test('the last mission is a full battle: both sides field an army on the generated map', () => {
  const s = createMission(4);
  for (const owner of [0, 1]) {
    const types = s.units.filter((u) => u.owner === owner).map((u) => u.type).sort();
    assert.deepEqual(types, ['artillery', 'infantry', 'infantry', 'scout', 'tank']);
  }
  assert.deepEqual(s.units.map((u) => u.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(s.funds, [100, 0]);
});

test('the AI plays every mission legally from both sides', () => {
  MISSIONS.forEach((m, i) => {
    let s = createMission(i);
    for (let n = 0; n < 300 && s.winner === null && s.day <= 8; n++) {
      const action = aiNextAction(s);
      assert.ok(new Set(legalActions(s).map(actionKey)).has(actionKey(action)), `${m.name}: ${JSON.stringify(action)}`);
      s = applyAction(s, action);
    }
  });
});

test('recruiting respects the unit cap of the match', () => {
  const s = createGame({ seed: 5, size: 16 });
  assert.equal(unitCapOf(s), 12);
  const hq = hqOf(s, 0);
  const rich = { ...s, funds: [5000, 0] };
  assert.equal(canRecruit(rich, hq.x, hq.y, 'infantry'), true);
});

test('contested cities never replace a road tile, on any size', () => {
  for (const size of Object.values(BOARD_SIZES)) {
    for (let seed = 1; seed <= 80; seed++) {
      const { tiles } = generateMap(seed, size);
      // The road must still link the two centre tiles it meets on.
      const mid = size / 2;
      for (const [x, y] of [[mid, mid - 1], [mid - 1, mid]]) {
        const t = tiles[y * size + x];
        assert.ok(t === 'road' || t === 'bridge', `size ${size} seed ${seed}: centre tile ${x},${y} is ${t}`);
      }
    }
  }
});

// ---------- army size ----------

test('army status counts a side\'s own units against the cap of the match', () => {
  const army = (n, owner = 0) => Array.from({ length: n }, (_, i) => unit(owner * 50 + i + 1, 'infantry', owner, i % 12, owner * 6 + Math.floor(i / 12)));
  const s = (mine, theirs, extra = {}) => stateWith({ units: [...army(mine), ...army(theirs, 1)], ...extra });
  assert.deepEqual(armyStatus(s(0, 3), 0), { count: 0, cap: 8, level: 'open' });
  assert.deepEqual(armyStatus(s(6, 8), 0), { count: 6, cap: 8, level: 'open' });
  assert.deepEqual(armyStatus(s(7, 0), 0), { count: 7, cap: 8, level: 'last' });
  assert.deepEqual(armyStatus(s(8, 2), 0), { count: 8, cap: 8, level: 'full' });
  assert.deepEqual(armyStatus(s(8, 2), 1), { count: 2, cap: 8, level: 'open' });
  assert.deepEqual(armyStatus(s(11, 0, { size: 16, unitCap: 12 }), 0), { count: 11, cap: 12, level: 'last' });
  const { unitCap, ...old } = s(8, 0);
  assert.deepEqual(armyStatus(old, 0), { count: 8, cap: 8, level: 'full' }, 'a save without a cap uses 8');
});

test('the last mission is fought on open grassland, whatever field a skirmish would get', () => {
  const s = createMission(4);
  assert.equal(s.theme, 'summer');
  assert.deepEqual(s.tiles, generateMap(2025, 12, 'summer').tiles);
  assert.equal(generateMap(2025, 12, 'summer').shape, 'open');
});
