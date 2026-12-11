import test from 'node:test';
import assert from 'node:assert/strict';
import { actionSteps } from '../src/timeline.js';
import { idx } from '../src/logic.js';
import { unit, stateWith } from './helpers.js';

test('attack with counter: two strikes, roles swapped', () => {
  const a = unit(1, 'infantry', 0, 5, 5);
  const b = unit(2, 'infantry', 1, 5, 4);
  const steps = actionSteps(stateWith({ units: [a, b] }), { type: 'attack', unitId: 1, targetId: 2 }, null, null);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].from, { x: 5, y: 5 });
  assert.deepEqual(steps[0].to, { x: 5, y: 4 });
  assert.equal(steps[0].damage, 4);
  assert.equal(steps[0].kills, false);
  assert.deepEqual(steps[1].from, { x: 5, y: 4 });
  assert.deepEqual(steps[1].to, { x: 5, y: 5 });
  assert.equal(steps[1].damage, 2);
  assert.ok(steps.every((s) => s.kind === 'strike' && s.seen && s.attackerSeen && !s.indirect));
});

test('lethal attack: one strike that kills', () => {
  const a = unit(1, 'tank', 0, 5, 5);
  const b = unit(2, 'infantry', 1, 5, 4, { hp: 3 });
  const steps = actionSteps(stateWith({ units: [a, b] }), { type: 'attack', unitId: 1, targetId: 2 }, null, null);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].kills, true);
  assert.equal(steps[0].damage, 3);
});

test('artillery: indirect, no counter', () => {
  const a = unit(1, 'artillery', 0, 5, 5);
  const b = unit(2, 'tank', 1, 5, 3);
  const steps = actionSteps(stateWith({ units: [a, b] }), { type: 'attack', unitId: 1, targetId: 2 }, null, null);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].indirect, true);
});

test('fog: a hidden attacker is not revealed', () => {
  const a = unit(1, 'artillery', 1, 5, 2);
  const b = unit(2, 'tank', 0, 5, 5);
  const visible = new Set([idx(5, 5), idx(5, 4)]);
  const [s] = actionSteps(stateWith({ units: [a, b], current: 1 }), { type: 'attack', unitId: 1, targetId: 2 }, null, visible, 0);
  assert.equal(s.attackerSeen, false);
  assert.equal(s.seen, true);
});

test('fog: enemy moves are trimmed to what the viewer sees', () => {
  const a = unit(1, 'tank', 1, 2, 2);
  const s = stateWith({ units: [a], current: 1 });
  const path = [idx(2, 2), idx(3, 2), idx(4, 2), idx(5, 2)];
  const hidden = actionSteps(s, { type: 'move', unitId: 1, x: 5, y: 2 }, path, new Set([idx(9, 9)]), 0);
  assert.equal(hidden[0].seen, false);
  const partly = actionSteps(s, { type: 'move', unitId: 1, x: 5, y: 2 }, path, new Set([idx(4, 2), idx(5, 2)]), 0);
  assert.equal(partly[0].seen, true);
  assert.deepEqual(partly[0].path, [idx(4, 2), idx(5, 2)]);
  const own = actionSteps(s, { type: 'move', unitId: 1, x: 5, y: 2 }, path, new Set(), 1);
  assert.equal(own[0].seen, true);
  assert.deepEqual(own[0].path, path);
  const all = actionSteps(s, { type: 'move', unitId: 1, x: 5, y: 2 }, path, null, 0);
  assert.deepEqual(all[0].path, path);
});

test('capture, recruit, wait, end turn', () => {
  const a = unit(1, 'infantry', 0, 5, 5);
  const b = { type: 'city', owner: null, x: 5, y: 5, capture: 8 };
  const s = stateWith({ units: [a], buildings: [b] });
  assert.deepEqual(actionSteps(s, { type: 'capture', unitId: 1 }, null, null), [{ kind: 'capture', x: 5, y: 5, flips: true, owner: 0, seen: true }]);
  const b2 = { ...b, capture: 20 };
  assert.equal(actionSteps(stateWith({ units: [a], buildings: [b2] }), { type: 'capture', unitId: 1 }, null, null)[0].flips, false);
  assert.deepEqual(actionSteps(s, { type: 'recruit', x: 3, y: 3, unitType: 'tank' }, null, new Set()), [{ kind: 'spawn', x: 3, y: 3, seen: false }]);
  assert.deepEqual(actionSteps(s, { type: 'wait', unitId: 1 }, null, null), []);
  assert.deepEqual(actionSteps({ ...s, current: 1, day: 3 }, { type: 'endTurn' }, null, null), [{ kind: 'banner', player: 0, day: 4, seen: true }]);
  assert.deepEqual(actionSteps({ ...s, current: 0, day: 3 }, { type: 'endTurn' }, null, null), [{ kind: 'banner', player: 1, day: 3, seen: true }]);
});
