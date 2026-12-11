import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, legalActions } from '../src/logic.js';
import { aiNextAction } from '../src/ai.js';
import { actionKey } from './helpers.js';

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
