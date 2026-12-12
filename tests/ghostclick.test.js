import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGhostClick } from '../src/ui/ghostclick.js';

const board = { name: 'board' };
const row = { name: 'shop row' };

test('a click landing on a panel while the finger went down on the board is a ghost', () => {
  // tap the board, a panel opens under the finger, the browser then clicks the panel
  assert.equal(isGhostClick({ surface: board, downTarget: board, clickTarget: row, detail: 1 }), true);
});

test('a real tap on the panel is not a ghost', () => {
  assert.equal(isGhostClick({ surface: board, downTarget: row, clickTarget: row, detail: 1 }), false);
});

test('a click on the board itself is not a ghost', () => {
  assert.equal(isGhostClick({ surface: board, downTarget: board, clickTarget: board, detail: 1 }), false);
});

test('keyboard and scripted clicks are never ghosts', () => {
  assert.equal(isGhostClick({ surface: board, downTarget: board, clickTarget: row, detail: 0 }), false);
});

test('before any press there is nothing to compare with', () => {
  assert.equal(isGhostClick({ surface: board, downTarget: null, clickTarget: row, detail: 1 }), false);
});
