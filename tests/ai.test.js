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
