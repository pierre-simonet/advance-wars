import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, legalActions } from '../src/logic.js';
import { aiNextAction, evaluate } from '../src/ai.js';
import { actionKey, unit, stateWith } from './helpers.js';

const MAX_ACTIONS_PER_TURN = 60;

/** Plays one AI turn, checking each action against legalActions. */
function playTurn(state, check = true) {
  const player = state.current;
  let s = state;
  let actions = 0;
  while (s.winner === null && s.current === player) {
    const action = aiNextAction(s);
    if (check) {
      const legal = new Set(legalActions(s).map(actionKey));
      assert.ok(legal.has(actionKey(action)), `illegal action ${JSON.stringify(action)} on day ${s.day}`);
    }
    s = applyAction(s, action);
    actions++;
    assert.ok(actions <= MAX_ACTIONS_PER_TURN, 'the AI did not finish its turn');
  }
  return s;
}

test('the AI only makes legal moves and always finishes its turn', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    let s = createGame({ seed });
    for (let turn = 0; turn < 40 && s.winner === null; turn++) {
      const before = s.current;
      s = playTurn(s);
      if (s.winner === null) assert.equal(s.current, 1 - before);
    }
  }
});

test('the AI does not mutate the state it is given', () => {
  const s = createGame({ seed: 11 });
  const snapshot = JSON.stringify(s);
  aiNextAction(s);
  assert.equal(JSON.stringify(s), snapshot);
});

test('the AI is deterministic', () => {
  const run = () => {
    let s = createGame({ seed: 9 });
    for (let i = 0; i < 10; i++) s = playTurn(s, false);
    return JSON.stringify(s);
  };
  assert.equal(run(), run());
});

test('a full AI-vs-AI game with a fixed seed ends within the turn cap', () => {
  const DAY_CAP = 150;
  let s = createGame({ seed: 2024 });
  while (s.winner === null && s.day <= DAY_CAP) s = playTurn(s);
  assert.notEqual(s.winner, null, `no winner after ${DAY_CAP} days`);
  assert.ok(s.winner === 0 || s.winner === 1);
  assert.deepEqual(legalActions(s), []);
});

test('AI-vs-AI games end on several other seeds too', () => {
  for (const seed of [1, 7, 31, 500]) {
    let s = createGame({ seed });
    while (s.winner === null && s.day <= 150) s = playTurn(s, false);
    assert.notEqual(s.winner, null, `seed ${seed}: no winner after 150 days`);
  }
});

// ---------- difficulty levels ----------

import { mulberry32 } from '../src/rng.js';
import { DIFFICULTIES } from '../src/ai.js';

function playMatch({ seed, levels, dayCap = 120, check = false }) {
  const rnd = mulberry32(seed * 7919 + 13);
  let s = createGame({ seed, mode: 'ai' });
  while (s.winner === null && s.day <= dayCap) {
    const player = s.current;
    s = { ...s, options: { ...s.options, difficulty: levels[player] } };
    let actions = 0;
    while (s.winner === null && s.current === player) {
      const action = aiNextAction(s, rnd);
      if (check) {
        const legal = new Set(legalActions(s).map(actionKey));
        assert.ok(legal.has(actionKey(action)), `illegal ${levels[player]} action ${JSON.stringify(action)} on day ${s.day}`);
      }
      s = applyAction(s, action);
      actions++;
      assert.ok(actions <= MAX_ACTIONS_PER_TURN, `${levels[player]} AI did not finish its turn`);
    }
  }
  return s;
}

test('there are three difficulty levels', () => {
  assert.deepEqual(DIFFICULTIES, ['easy', 'normal', 'hard']);
});

test('every level only makes legal moves and always finishes its turn', () => {
  for (const level of DIFFICULTIES) {
    for (const seed of [3, 8]) playMatch({ seed, levels: [level, level], dayCap: 30, check: true });
  }
});

test('createGame stores the difficulty, and a save without one plays as normal', () => {
  assert.equal(createGame({ seed: 4, difficulty: 'hard' }).options.difficulty, 'hard');
  assert.equal(createGame({ seed: 4 }).options.difficulty, 'normal');
  const s = createGame({ seed: 4 });
  const old = { ...s, options: { mode: 'ai', fog: false } };
  assert.deepEqual(aiNextAction(old), aiNextAction({ ...s, options: { ...s.options, difficulty: 'normal' } }));
  assert.deepEqual(aiNextAction({ ...s, options: { ...s.options, difficulty: 'nonsense' } }), aiNextAction(old));
});

test('hard beats easy in most matches, from either side', () => {
  let hardWins = 0;
  let games = 0;
  for (const seed of [11, 12]) {
    for (const hardSide of [0, 1]) {
      const levels = hardSide === 0 ? ['hard', 'easy'] : ['easy', 'hard'];
      const s = playMatch({ seed, levels });
      games++;
      if (s.winner === hardSide) hardWins++;
    }
  }
  assert.ok(hardWins >= 3, `hard won ${hardWins} of ${games}`);
});

test('hard beats normal more often than it loses', () => {
  let hard = 0;
  let normal = 0;
  for (const seed of [21, 22, 23]) {
    for (const hardSide of [0, 1]) {
      const levels = hardSide === 0 ? ['hard', 'normal'] : ['normal', 'hard'];
      const s = playMatch({ seed, levels });
      if (s.winner === hardSide) hard++;
      else if (s.winner === 1 - hardSide) normal++;
    }
  }
  assert.ok(hard > normal, `hard ${hard}, normal ${normal}`);
});

// --- fog of war ---

/** An open board: a Red tank at (5,5) and a Blue infantry four tiles away, outside the tank's vision of 3. */
function fogDuel(fog, { hidden = true, scout = false } = {}) {
  const s = createGame({ seed: 1, mode: 'ai', fog });
  s.tiles = s.tiles.map(() => 'road');
  s.buildings = [
    { x: 10, y: 10, type: 'hq', owner: 0, capture: 20 },
    { x: 1, y: 1, type: 'hq', owner: 1, capture: 20 },
  ];
  s.units = [{ id: 1, type: 'tank', owner: 1, x: 5, y: 5, hp: 10, moved: false, done: false }];
  if (hidden) s.units.push({ id: 2, type: 'infantry', owner: 0, x: 5, y: 9, hp: 10, moved: true, done: true });
  // a scout sees 5 tiles, enough to spot the infantry
  if (scout) s.units.push({ id: 3, type: 'scout', owner: 1, x: 5, y: 4, hp: 10, moved: true, done: true });
  s.current = 1;
  return s;
}

const nextTo = (action, x, y) => action.type === 'move' && Math.abs(action.x - x) + Math.abs(action.y - y) === 1;

test('without fog the AI drives at a unit in reach', () => {
  assert.ok(nextTo(aiNextAction(fogDuel(false)), 5, 9));
});

test('with fog the AI plays as if a unit it cannot see were not there', () => {
  const action = aiNextAction(fogDuel(true));
  assert.deepEqual(action, aiNextAction(fogDuel(true, { hidden: false })));
  assert.ok(!nextTo(action, 5, 9));
});

test('with fog the AI goes for a unit that one of its scouts has spotted', () => {
  assert.ok(nextTo(aiNextAction(fogDuel(true, { scout: true })), 5, 9));
});

test('with fog a hard AI does not react to a hidden unit either', () => {
  const hard = (st) => ({ ...st, options: { ...st.options, difficulty: 'hard' } });
  assert.deepEqual(aiNextAction(hard(fogDuel(true))), aiNextAction(hard(fogDuel(true, { hidden: false }))));
});

test('with fog every level still plays only legal moves', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    let s = createGame({ seed: 7, mode: 'ai', fog: true, difficulty });
    for (let turn = 0; turn < 24 && s.winner === null; turn++) s = playTurn(s);
  }
});

test('under fog, wiping out the units in sight is not scored as a win', () => {
  const s = fogDuel(false, { hidden: false }); // only Red units left on the board
  const wiped = { ...s, winner: 1 };
  assert.equal(evaluate(wiped, 1), 1e6); // full knowledge: it really is over
  assert.ok(Math.abs(evaluate(wiped, 1, true)) < 1e5); // partial knowledge: more may be out there
  assert.equal(evaluate({ ...s, winner: 0 }, 1, true), -1e6); // losing its own last unit is real
  const tookHq = { ...wiped, buildings: wiped.buildings.map((b) => ({ ...b, owner: 1 })) };
  assert.equal(evaluate(tookHq, 1, true), 1e6); // taking the HQ wins whatever is hidden
});

// --- leaving the enemy HQ free for the infantry ---

/** A Red tank and a Red infantry behind it on the road to the Blue HQ, whose defenders are away. */
function hqApproach(difficulty) {
  const s = createGame({ seed: 1, mode: 'ai', difficulty });
  s.tiles = s.tiles.map(() => 'road');
  s.buildings = [
    { x: 10, y: 10, type: 'hq', owner: 0, capture: 20 },
    { x: 1, y: 1, type: 'hq', owner: 1, capture: 20 },
  ];
  s.units = [
    { id: 1, type: 'tank', owner: 1, x: 8, y: 10, hp: 10, moved: false, done: false },
    { id: 2, type: 'infantry', owner: 1, x: 4, y: 10, hp: 10, moved: false, done: false },
    { id: 3, type: 'tank', owner: 0, x: 0, y: 5, hp: 10, moved: false, done: false },
  ];
  s.nextId = 10;
  s.funds = [0, 0];
  s.current = 1;
  return s;
}

test('a unit that cannot capture does not park on the enemy HQ', () => {
  for (const difficulty of ['normal', 'hard']) {
    const s = playTurn(hqApproach(difficulty));
    const tank = s.units.find((u) => u.id === 1);
    assert.notDeepEqual([tank.x, tank.y], [10, 10], `${difficulty}: the tank blocks its own infantry`);
  }
});

test('the infantry then takes the HQ its tank left free', () => {
  let s = hqApproach('normal');
  for (let turn = 0; turn < 5 && s.winner === null; turn++) {
    s = playTurn(s);
    if (s.winner === null) s = applyAction(s, { type: 'endTurn' }); // Blue stays put
  }
  assert.equal(s.winner, 1);
  assert.equal(s.buildings.find((b) => b.x === 10 && b.y === 10).owner, 1, 'won by taking the HQ');
});

// ---------- finishing a unit off ----------

test('a hard AI finishes off a weak unit even though that frees a slot for a rich enemy to recruit', () => {
  // Red is at the unit limit with money to spare: killing its 1 HP gun lets it
  // buy a fresh tank. That is no reason to leave the gun alive.
  const buildings = [
    { type: 'hq', owner: 0, x: 10, y: 10, capture: 20 },
    { type: 'hq', owner: 1, x: 1, y: 1, capture: 20 },
  ];
  const red = [unit(10, 'artillery', 1, 6, 4, { hp: 1 })];
  // The rest of Red's army is out of the tank's reach.
  [[0, 0], [2, 0], [3, 0], [0, 2], [0, 3], [2, 2], [3, 1]].forEach(([x, y], i) => red.push(unit(11 + i, 'infantry', 1, x, y, { hp: 1 })));
  const s = stateWith({
    buildings,
    units: [unit(7, 'tank', 0, 7, 4), ...red],
    funds: [0, 5000],
    options: { mode: 'ai', fog: false, difficulty: 'hard' },
  });
  assert.equal(red.length, 8);
  let after = s;
  for (let i = 0; i < 3 && !after.units.find((u) => u.id === 7).done; i++) after = applyAction(after, aiNextAction(after));
  assert.equal(after.units.some((u) => u.id === 10), false, 'the gun is still alive');
});
