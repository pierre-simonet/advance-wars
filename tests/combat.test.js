import test from 'node:test';
import assert from 'node:assert/strict';
import { attackTargets, computeDamage, previewAttack, applyAction, legalActions } from '../src/logic.js';
import { unit, stateWith } from './helpers.js';

const ids = (list) => list.map((u) => u.id).sort((a, b) => a - b);

test('melee units attack at distance 1 only', () => {
  const tank = unit(1, 'tank', 0, 5, 5);
  const s = stateWith({
    units: [
      tank,
      unit(2, 'infantry', 1, 6, 5), // adjacent
      unit(3, 'infantry', 1, 6, 6), // diagonal = distance 2
      unit(4, 'infantry', 1, 5, 7), // distance 2
      unit(5, 'infantry', 0, 4, 5), // ally
    ],
  });
  assert.deepEqual(ids(attackTargets(s, tank)), [2]);
});

test('artillery range is 2 to 3, minimum range enforced', () => {
  const art = unit(1, 'artillery', 0, 5, 5);
  const s = stateWith({
    units: [
      art,
      unit(2, 'tank', 1, 6, 5), // 1: too close
      unit(3, 'tank', 1, 7, 5), // 2
      unit(4, 'tank', 1, 6, 6), // 2
      unit(5, 'tank', 1, 5, 8), // 3
      unit(6, 'tank', 1, 9, 5), // 4: too far
    ],
  });
  assert.deepEqual(ids(attackTargets(s, art)), [3, 4, 5]);
  assert.throws(() => applyAction(s, { type: 'attack', unitId: 1, targetId: 2 }));
  assert.throws(() => applyAction(s, { type: 'attack', unitId: 1, targetId: 6 }));
  assert.doesNotThrow(() => applyAction(s, { type: 'attack', unitId: 1, targetId: 3 }));
});

test('artillery cannot move and fire in the same turn', () => {
  const art = unit(1, 'artillery', 0, 5, 5);
  const s = stateWith({ units: [art, unit(2, 'tank', 1, 8, 5)] });
  const moved = applyAction(s, { type: 'move', unitId: 1, x: 5, y: 6 });
  assert.deepEqual(attackTargets(moved, moved.units[0]), []);
  assert.throws(() => applyAction(moved, { type: 'attack', unitId: 1, targetId: 2 }));
  assert.ok(!legalActions(moved).some((a) => a.type === 'attack'));
  // Without moving it can fire.
  assert.ok(legalActions(s).some((a) => a.type === 'attack' && a.targetId === 2));
});

test('a melee unit can move and then attack', () => {
  const s = stateWith({ units: [unit(1, 'tank', 0, 5, 5), unit(2, 'infantry', 1, 7, 5)] });
  const moved = applyAction(s, { type: 'move', unitId: 1, x: 6, y: 5 });
  const after = applyAction(moved, { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(after.units.find((u) => u.id === 2).hp, 3);
  assert.equal(after.units.find((u) => u.id === 1).done, true);
});

test('terrain defense reduces damage', () => {
  const tank = unit(1, 'tank', 0, 5, 5);
  const inf = unit(2, 'infantry', 1, 6, 5);
  const expected = { road: 8, plains: 7, forest: 6, city: 6, mountain: 5, hq: 5 };
  for (const [terrain, dmg] of Object.entries(expected)) {
    const s = stateWith({ units: [tank, inf], terrain: { '6,5': terrain } });
    assert.equal(computeDamage(s, tank, inf), dmg, terrain);
  }
});

test('damage scales with attacker HP and is at least 1', () => {
  const inf = unit(2, 'infantry', 1, 6, 5);
  const road = { '6,5': 'road' };
  const half = unit(1, 'tank', 0, 5, 5, { hp: 5 });
  assert.equal(computeDamage(stateWith({ units: [half, inf], terrain: road }), half, inf), 4);
  const weak = unit(3, 'scout', 0, 5, 5, { hp: 1 });
  const tank = unit(4, 'tank', 1, 6, 5);
  const s = stateWith({ units: [weak, tank], terrain: { '6,5': 'mountain' } });
  assert.equal(computeDamage(s, weak, tank), 1);
});

test('the attacker terrain does not affect the damage it deals', () => {
  const tank = unit(1, 'tank', 0, 5, 5);
  const inf = unit(2, 'infantry', 1, 6, 5);
  const a = stateWith({ units: [tank, inf] });
  const b = stateWith({ units: [tank, inf], terrain: { '5,5': 'forest' } });
  assert.equal(computeDamage(a, tank, inf), computeDamage(b, tank, inf));
});

test('a surviving melee defender counterattacks with its remaining HP', () => {
  const a = unit(1, 'infantry', 0, 5, 5);
  const d = unit(2, 'infantry', 1, 6, 5);
  const s = stateWith({ units: [a, d], terrain: { '5,5': 'road', '6,5': 'road' } });
  assert.deepEqual(previewAttack(s, a, d), { damage: 5, counter: 2 });
  const after = applyAction(s, { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(after.units.find((u) => u.id === 2).hp, 5);
  assert.equal(after.units.find((u) => u.id === 1).hp, 8); // floor(5 * 5 / 10) = 2
  assert.equal(s.units[1].hp, 10); // input untouched
});

test('artillery is not countered and does not counter', () => {
  const art = unit(1, 'artillery', 0, 5, 5);
  const tank = unit(2, 'tank', 1, 7, 5);
  const s = stateWith({ units: [art, tank] });
  const after = applyAction(s, { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(after.units.find((u) => u.id === 1).hp, 10);
  assert.equal(after.units.find((u) => u.id === 2).hp, 5); // floor(6 * 0.9)

  const s2 = stateWith({ units: [unit(1, 'infantry', 0, 5, 5), unit(2, 'artillery', 1, 6, 5), unit(3, 'tank', 1, 0, 0)] });
  const after2 = applyAction(s2, { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(after2.units.find((u) => u.id === 1).hp, 10);
});

test('a destroyed unit is removed and does not counter', () => {
  const tank = unit(1, 'tank', 0, 5, 5);
  const weak = unit(2, 'infantry', 1, 6, 5, { hp: 3 });
  const other = unit(3, 'infantry', 1, 0, 0);
  const after = applyAction(stateWith({ units: [tank, weak, other] }), { type: 'attack', unitId: 1, targetId: 2 });
  assert.equal(after.units.some((u) => u.id === 2), false);
  assert.equal(after.units.find((u) => u.id === 1).hp, 10);
  assert.equal(after.winner, null);
});

test('cannot attack allies, twice, or with the other side', () => {
  const s = stateWith({ units: [unit(1, 'tank', 0, 5, 5), unit(2, 'tank', 0, 6, 5), unit(3, 'tank', 1, 5, 6)] });
  assert.throws(() => applyAction(s, { type: 'attack', unitId: 1, targetId: 2 }));
  assert.throws(() => applyAction(s, { type: 'attack', unitId: 3, targetId: 1 }));
  const after = applyAction(s, { type: 'attack', unitId: 1, targetId: 3 });
  assert.throws(() => applyAction(after, { type: 'attack', unitId: 1, targetId: 3 }));
});
