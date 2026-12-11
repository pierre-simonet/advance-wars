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

test('a save with a nonsense size or stats is rejected', async () => {
  const { loadGame } = await import('../src/storage.js');
  const { createGame } = await import('../src/logic.js');
  const good = createGame({ seed: 3 });
  let stored = null;
  globalThis.localStorage = { getItem: () => stored, setItem: () => {} };
  stored = JSON.stringify(good);
  assert.ok(loadGame());
  stored = JSON.stringify({ ...good, size: 0, tiles: [] });
  assert.equal(loadGame(), null);
  stored = JSON.stringify({ ...good, size: '12' });
  assert.equal(loadGame(), null);
  stored = JSON.stringify({ ...good, stats: 'x' });
  assert.equal(loadGame(), null);
  const { size, stats, unitCap, theme, ...old } = good;
  stored = JSON.stringify(old);
  assert.ok(loadGame(), 'a save from before these fields existed still loads');
  delete globalThis.localStorage;
});
