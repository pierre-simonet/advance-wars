import { emptyState, idx } from '../src/logic.js';

export function unit(id, type, owner, x, y, extra = {}) {
  return { id, type, owner, x, y, hp: 10, moved: false, done: false, ...extra };
}

/** All-plains state with the given units, buildings and terrain overrides. */
export function stateWith({ units = [], buildings = [], terrain = {}, ...rest } = {}) {
  const s = emptyState({ units, buildings, nextId: 100, ...rest });
  for (const [key, type] of Object.entries(terrain)) {
    const [x, y] = key.split(',').map(Number);
    s.tiles[idx(x, y)] = type;
  }
  for (const b of buildings) s.tiles[idx(b.x, b.y)] = b.type;
  return s;
}

export function actionKey(a) {
  return JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]]));
}
