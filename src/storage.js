// Save and load through localStorage. Every access is guarded: storage can be
// missing, disabled, full, or throw on access (private mode, sandboxed frames).

const KEY = 'iso-tactics.save.v1';

function looksValid(s) {
  return (
    s !== null && typeof s === 'object' &&
    Array.isArray(s.tiles) && s.tiles.length === 144 &&
    Array.isArray(s.units) && Array.isArray(s.buildings) &&
    Array.isArray(s.funds) && s.funds.length === 2 &&
    (s.current === 0 || s.current === 1) &&
    s.options !== null && typeof s.options === 'object'
  );
}

export function saveGame(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    return looksValid(state) ? state : null;
  } catch {
    return null;
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
