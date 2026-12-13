import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, legalActions, createGame, incomeFor, visibleTiles, idx } from '../src/logic.js';
import { unit, stateWith } from './helpers.js';

const hq = (owner, x, y) => ({ type: 'hq', owner, x, y, capture: 20 });
const city = (owner, x, y) => ({ type: 'city', owner, x, y, capture: 20 });

test('end turn resets unit state, switches player and counts days', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 5, 5), unit(2, 'tank', 0, 2, 2), unit(3, 'infantry', 1, 9, 9, { moved: true, done: true })],
  });
  let t = applyAction(s, { type: 'move', unitId: 1, x: 5, y: 6 });
  t = applyAction(t, { type: 'wait', unitId: 2 });
  assert.equal(t.units[0].moved, true);
  assert.equal(t.units[1].done, true);
  t = applyAction(t, { type: 'endTurn' });
  assert.equal(t.current, 1);
  assert.equal(t.day, 1);
  for (const u of t.units) assert.deepEqual([u.moved, u.done], [false, false]);
  t = applyAction(t, { type: 'endTurn' });
  assert.equal(t.current, 0);
  assert.equal(t.day, 2);
});

test('each unit acts once per turn', () => {
  const s = stateWith({ units: [unit(1, 'infantry', 0, 5, 5), unit(2, 'infantry', 1, 9, 9)] });
  const t = applyAction(s, { type: 'wait', unitId: 1 });
  assert.throws(() => applyAction(t, { type: 'move', unitId: 1, x: 5, y: 6 }));
  assert.throws(() => applyAction(t, { type: 'wait', unitId: 1 }));
  assert.deepEqual(legalActions(t), [{ type: 'endTurn' }]);
  assert.throws(() => applyAction(s, { type: 'wait', unitId: 2 })); // not your unit
});

test('income: 100 for the HQ plus 100 per owned city, paid at turn start', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 5, 5), unit(2, 'infantry', 1, 9, 9)],
    buildings: [hq(0, 11, 11), hq(1, 0, 0), city(1, 3, 3), city(1, 4, 4), city(null, 6, 6)],
  });
  assert.equal(incomeFor(s, 0), 100);
  assert.equal(incomeFor(s, 1), 300);
  const t = applyAction(s, { type: 'endTurn' });
  assert.deepEqual(t.funds, [0, 300]);
  assert.deepEqual(applyAction(t, { type: 'endTurn' }).funds, [100, 300]);
});

test('win by elimination', () => {
  const s = stateWith({ units: [unit(1, 'tank', 0, 5, 5), unit(2, 'infantry', 1, 6, 5, { hp: 2 })] });
  const t = applyAction(s, { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(t.winner, 0);
  assert.deepEqual(legalActions(t), []);
  assert.throws(() => applyAction(t, { type: 'endTurn' }));
});

test('win by HQ capture takes two turns at full HP', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 0, 0), unit(2, 'infantry', 1, 9, 9)],
    buildings: [hq(0, 11, 11), hq(1, 0, 0)],
  });
  let t = applyAction(s, { type: 'capture', unitId: 1 });
  assert.equal(t.buildings[1].capture, 10);
  assert.equal(t.winner, null);
  t = applyAction(applyAction(t, { type: 'endTurn' }), { type: 'endTurn' });
  t = applyAction(t, { type: 'capture', unitId: 1 });
  assert.equal(t.winner, 0);
  assert.equal(t.buildings[1].owner, 0);
});

test('capturing a city changes its owner; damaged units capture slower', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 3, 3, { hp: 6 }), unit(2, 'infantry', 1, 9, 9)],
    buildings: [city(null, 3, 3)],
  });
  let t = s;
  for (const left of [14, 8, 2]) {
    t = applyAction(t, { type: 'capture', unitId: 1 });
    assert.equal(t.buildings[0].capture, left);
    assert.equal(t.buildings[0].owner, null);
    t = applyAction(applyAction(t, { type: 'endTurn' }), { type: 'endTurn' });
  }
  t = applyAction(t, { type: 'capture', unitId: 1 });
  assert.deepEqual([t.buildings[0].owner, t.buildings[0].capture], [0, 20]);
  assert.equal(t.winner, null);
});

test('capture progress resets when the unit leaves or dies', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 3, 3), unit(2, 'tank', 1, 5, 3), unit(3, 'tank', 1, 9, 9)],
    buildings: [city(null, 3, 3)],
  });
  let t = applyAction(s, { type: 'capture', unitId: 1 });
  t = applyAction(applyAction(t, { type: 'endTurn' }), { type: 'endTurn' });
  const left = applyAction(t, { type: 'move', unitId: 1, x: 3, y: 4 });
  assert.equal(left.buildings[0].capture, 20);

  const weak = stateWith({
    units: [unit(1, 'infantry', 0, 3, 3, { hp: 3 }), unit(2, 'tank', 1, 4, 3), unit(4, 'infantry', 0, 0, 0)],
    buildings: [city(null, 3, 3)],
  });
  let w = applyAction(weak, { type: 'capture', unitId: 1 });
  w = applyAction(w, { type: 'endTurn' });
  w = applyAction(w, { type: 'attack', unitId: 2, targetId: 1 });
  assert.equal(w.units.some((u) => u.id === 1), false);
  assert.equal(w.buildings[0].capture, 20);
});

test('only infantry captures, and only buildings it does not own', () => {
  const s = stateWith({
    units: [unit(1, 'tank', 0, 3, 3), unit(2, 'infantry', 0, 4, 4), unit(3, 'infantry', 0, 6, 6), unit(4, 'infantry', 1, 9, 9)],
    buildings: [city(null, 3, 3), city(0, 4, 4)],
  });
  assert.throws(() => applyAction(s, { type: 'capture', unitId: 1 }));
  assert.throws(() => applyAction(s, { type: 'capture', unitId: 2 }));
  assert.throws(() => applyAction(s, { type: 'capture', unitId: 3 }));
  assert.ok(!legalActions(s).some((a) => a.type === 'capture'));
});

test('recruiting: needs funds, an owned empty building and room under the cap', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 5, 5), unit(2, 'infantry', 1, 9, 9)],
    buildings: [hq(0, 11, 11), city(0, 5, 5), city(null, 7, 7), hq(1, 0, 0)],
    funds: [450, 0],
  });
  const t = applyAction(s, { type: 'recruit', x: 11, y: 11, unitType: 'tank' });
  const made = t.units.at(-1);
  assert.deepEqual([made.type, made.owner, made.x, made.y, made.hp, made.done], ['tank', 0, 11, 11, 10, true]);
  assert.equal(t.funds[0], 50);
  assert.throws(() => applyAction(t, { type: 'recruit', x: 11, y: 11, unitType: 'infantry' })); // occupied
  assert.throws(() => applyAction(s, { type: 'recruit', x: 5, y: 5, unitType: 'infantry' })); // occupied
  assert.throws(() => applyAction(s, { type: 'recruit', x: 7, y: 7, unitType: 'infantry' })); // neutral
  assert.throws(() => applyAction(s, { type: 'recruit', x: 0, y: 0, unitType: 'infantry' })); // enemy
  assert.throws(() => applyAction(t, { type: 'recruit', x: 11, y: 11, unitType: 'scout' })); // funds
  assert.throws(() => applyAction(s, { type: 'recruit', x: 11, y: 11, unitType: 'dragon' }));

  const full = stateWith({
    units: [...Array.from({ length: 8 }, (_, i) => unit(i + 1, 'infantry', 0, i, 5)), unit(20, 'infantry', 1, 9, 9)],
    buildings: [hq(0, 11, 11)],
    funds: [1000, 0],
  });
  assert.throws(() => applyAction(full, { type: 'recruit', x: 11, y: 11, unitType: 'infantry' }));
  assert.ok(!legalActions(full).some((a) => a.type === 'recruit'));
});

test('every legal action applies without throwing', () => {
  let s = createGame({ seed: 7 });
  for (let step = 0; step < 3; step++) {
    const actions = legalActions(s);
    assert.ok(actions.some((a) => a.type === 'endTurn'));
    for (const a of actions) assert.doesNotThrow(() => applyAction(s, a), JSON.stringify(a));
    s = applyAction(s, { type: 'endTurn' });
  }
});

test('a new game has the expected starting position and survives JSON', () => {
  const s = createGame({ seed: 42, mode: 'ai', fog: true });
  assert.deepEqual(s.units, [], 'nobody starts with units: each side recruits its own');
  assert.equal(s.nextId, 1);
  assert.deepEqual(s.funds, [100, 0]);
  assert.deepEqual(legalActions(s), [{ type: 'recruit', x: 10, y: 10, unitType: 'infantry' }, { type: 'endTurn' }]);
  assert.equal(s.current, 0);
  assert.equal(s.winner, null);
  assert.deepEqual(s.options, { mode: 'ai', fog: true, difficulty: 'normal' });
  const copy = JSON.parse(JSON.stringify(s));
  assert.deepEqual(copy, s);
  assert.deepEqual(legalActions(copy), legalActions(s));
});

test('visibility covers unit vision and owned buildings only', () => {
  const s = stateWith({
    units: [unit(1, 'infantry', 0, 2, 2), unit(2, 'scout', 1, 9, 9)],
    buildings: [city(0, 6, 0)],
  });
  const v = visibleTiles(s, 0);
  assert.ok(v.has(idx(2, 5)));
  assert.ok(!v.has(idx(2, 6)));
  assert.ok(v.has(idx(8, 0)));
  assert.ok(!v.has(idx(9, 9)));
  assert.ok(visibleTiles(s, 1).has(idx(9, 4))); // scout sees 5
});
