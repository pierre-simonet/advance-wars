import test from 'node:test';
import assert from 'node:assert/strict';
import { getPref, setPref } from '../src/storage.js';

test('prefs fall back when storage is missing', () => {
  delete globalThis.localStorage;
  assert.equal(getPref('x', 5), 5);
  assert.doesNotThrow(() => setPref('x', 1));
});

test('prefs fall back when storage throws', () => {
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  assert.equal(getPref('x', 'd'), 'd');
  assert.doesNotThrow(() => setPref('x', 1));
  delete globalThis.localStorage;
});

test('prefs round trip and survive garbage', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  setPref('muted', true);
  assert.equal(getPref('muted', false), true);
  store.set('iso-tactics.pref.bad', '{not json');
  assert.equal(getPref('bad', 3), 3);
  delete globalThis.localStorage;
});
