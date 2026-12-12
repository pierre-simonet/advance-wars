import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facingFor, isBack, isFlipped } from '../src/facing.js';

test('a step along each board axis picks one of the four views', () => {
  assert.equal(facingFor(1, 1, 0), 1); // +x: down-right, front
  assert.equal(facingFor(1, 0, 1), -1); // +y: down-left, front mirrored
  assert.equal(facingFor(1, -1, 0), -2); // -x: up-left, back mirrored
  assert.equal(facingFor(1, 0, -1), 2); // -y: up-right, back
});

test('a direction with no sideways or no vertical part keeps that part', () => {
  assert.equal(facingFor(-2, 1, 1), -1); // straight down the screen: stays mirrored, turns to front
  assert.equal(facingFor(-1, -1, -1), -2); // straight up: stays mirrored, turns to back
  assert.equal(facingFor(2, 1, -1), 2); // straight right: stays back
  assert.equal(facingFor(-1, -1, 1), -1); // straight left: stays front
  assert.equal(facingFor(2, 0, 0), 2);
});

test('helpers read the two parts of a facing', () => {
  assert.equal(isBack(2), true);
  assert.equal(isBack(-2), true);
  assert.equal(isBack(1), false);
  assert.equal(isFlipped(-1), true);
  assert.equal(isFlipped(-2), true);
  assert.equal(isFlipped(2), false);
});

test('a unit that has not moved looks toward the enemy HQ', async () => {
  const { defaultFacing } = await import('../src/facing.js');
  // Blue starts at the bottom of the board and looks up it, seen from behind
  assert.equal(Math.abs(defaultFacing(0, { x: 10, y: 10 }, { x: 1, y: 1 })), 2);
  // Red starts at the top and looks down it, seen from the front
  assert.equal(Math.abs(defaultFacing(1, { x: 1, y: 1 }, { x: 10, y: 10 })), 1);
  // off the diagonal the sideways part follows the target
  assert.equal(defaultFacing(0, { x: 10, y: 4 }, { x: 1, y: 1 }), -2);
  assert.equal(defaultFacing(1, { x: 1, y: 6 }, { x: 10, y: 10 }), 1);
  assert.equal(defaultFacing(0, { x: 3, y: 3 }, null), 1);
});
