// Save and load through localStorage. Every access is guarded: storage can be
// missing, disabled, full, or throw on access (private mode, sandboxed frames).

const KEY = 'iso-tactics.save.v1';

function looksValid(s) {
  return (
    s !== null && typeof s === 'object' &&
    (s.size === undefined || (Number.isInteger(s.size) && s.size >= 6 && s.size <= 16)) &&
    Array.isArray(s.tiles) && s.tiles.length === (s.size ?? 12) ** 2 &&
    (s.stats === undefined || (Array.isArray(s.stats) && s.stats.length === 2 && s.stats.every((x) => x !== null && typeof x === 'object'))) &&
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

// Small device preferences (sound, guide seen). Same guarding as saves.
const PREF = 'iso-tactics.pref.';

export function getPref(key, fallback) {
  try {
    const raw = localStorage.getItem(PREF + key);
    return raw === null || raw === undefined ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setPref(key, value) {
  try {
    localStorage.setItem(PREF + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
