import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, UNIT_TYPES, CAPTURE_POINTS, INCOME_PER_BUILDING, REPAIR_HP, FIELDS } from '../src/data.js';
import { unitFacts, terrainFacts, damageTable, howToPlay, STRONG_THRESHOLD } from '../src/help-content.js';

const fact = (type) => unitFacts().find((f) => f.type === type);

test('unit facts mirror data.js', () => {
  assert.deepEqual(unitFacts().map((f) => f.type), UNIT_TYPES);
  for (const f of unitFacts()) {
    assert.equal(f.cost, UNITS[f.type].cost);
    assert.equal(f.move, UNITS[f.type].move);
    assert.equal(f.vision, UNITS[f.type].vision);
  }
  assert.equal(fact('artillery').range, '2-3');
  assert.equal(fact('tank').range, '1');
});

test('matchups come from the damage table at the threshold', () => {
  assert.equal(STRONG_THRESHOLD, 7);
  assert.deepEqual(fact('tank').strong, ['Infantry', 'Scout', 'Artillery']);
  assert.deepEqual(fact('infantry').vulnerable, ['Tank', 'Artillery']);
  assert.deepEqual(fact('tank').vulnerable, []);
});

test('the scout is described as a non-fighter, infantry is not', () => {
  assert.deepEqual(fact('scout').strong, []);
  assert.equal(fact('scout').role, 'Not a fighter: use it for speed and vision');
  assert.notEqual(fact('infantry').role, fact('scout').role);
});

test('terrain facts mark impassable as null', () => {
  const t = Object.fromEntries(terrainFacts().map((f) => [f.type, f]));
  assert.deepEqual(terrainFacts().map((f) => f.type), ['road', 'bridge', 'plains', 'forest', 'mountain', 'water', 'city', 'hq']);
  assert.equal(t.mountain.wheeled, null);
  assert.equal(t.mountain.foot, 3);
  assert.equal(t.water.foot, null);
  assert.equal(t.water.wheeled, null);
  assert.equal(t.hq.defense, 3);
});

test('damage table is square and matches', () => {
  const d = damageTable();
  assert.equal(d.rows.length, UNIT_TYPES.length);
  assert.deepEqual(d.rows[2], { name: 'Tank', values: [8, 8, 5, 8] });
});

test('how-to-play text carries the rule numbers', () => {
  const text = howToPlay().flatMap((s) => [s.title, ...s.lines]).join('\n');
  assert.ok(text.includes(String(CAPTURE_POINTS)));
  assert.ok(text.includes(String(INCOME_PER_BUILDING)));
  assert.ok(text.includes(`${REPAIR_HP} HP back`));
  assert.deepEqual(howToPlay().map((s) => s.title), ['Goal', 'Your turn', 'Zones', 'Capturing', 'Repair and joining', 'Income and recruiting', 'Fields', 'Fog of war', 'Controls']);
  for (const f of Object.values(FIELDS)) assert.ok(text.includes(f.name.toLowerCase()), f.name);
});
