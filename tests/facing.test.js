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
