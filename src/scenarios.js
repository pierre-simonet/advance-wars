// Campaign missions: hand-made maps that each teach one idea. Pure data plus
// the function that turns a mission into a starting state.
//
// Map rows use one character per tile:
//   . plains   f forest   m mountain   w water   r road   b bridge
//   c neutral city   B Blue city   R Red city   H Blue HQ   Q Red HQ

import { CAPTURE_POINTS, MAX_HP, UNIT_CAP, hqPositions } from './data.js';
import { emptyState, createGame } from './logic.js';

const TILE = { '.': 'plains', f: 'forest', m: 'mountain', w: 'water', r: 'road', b: 'bridge', c: 'city', B: 'city', R: 'city', H: 'hq', Q: 'hq' };
const OWNER = { c: null, B: 0, R: 1, H: 0, Q: 1 };

export const MISSIONS = [
  {
    name: 'First steps',
    teaches: 'Moving and attacking',
    brief: [
      'Red scouts have reached the valley. Destroy them all.',
      'Tap a unit, tap a blue tile twice to move, then choose Fire. The unit that strikes first takes less damage back.',
    ],
    difficulty: 'easy',
    theme: 'summer',
    funds: [0, 0],
    rows: [
      'Q..f....',
      '...f..m.',
      '.r......',
      '.rr..f..',
      '..rr....',
      '...rr...',
      '.m..rr..',
      '.....rH.',
    ],
    units: [
      ['tank', 0, 5, 7], ['tank', 0, 6, 6], ['infantry', 0, 7, 7],
      ['infantry', 1, 1, 0], ['infantry', 1, 0, 1], ['scout', 1, 2, 1],
    ],
  },
  {
    name: 'Take the town',
    teaches: 'Capturing, income and recruiting',
    brief: [
      'Whoever holds the cities pays for the bigger army.',
      'Move infantry onto a city and choose Capture. Each building you own pays every turn; tap your HQ or a city to recruit.',
    ],
    difficulty: 'easy',
    theme: 'summer',
    funds: [100, 0],
    rows: [
      'Qrr.....f.',
      '..r..c..f.',
      '..rr...m..',
      'f..r...m..',
      '...rr.....',
      '.m..rr..c.',
      '.m...r....',
      '..c..rr.f.',
      '.....cr...',
      '.f....rrH.',
    ],
    units: [
      ['infantry', 0, 8, 8], ['infantry', 0, 7, 8], ['tank', 0, 9, 9],
      ['infantry', 1, 1, 1], ['infantry', 1, 0, 1], ['scout', 1, 1, 0],
    ],
  },
  {
    name: 'High ground',
    teaches: 'Terrain defense',
    brief: [
      'Two Red tanks are coming through the pass, and you have mostly infantry.',
      'Mountains and forests cut the damage a unit takes, and only infantry can climb mountains. Hold the ridge and let them come to you.',
    ],
    difficulty: 'normal',
    theme: 'autumn',
    funds: [100, 0],
    rows: [
      'Q.r......f',
      '..r..f....',
      '..rr......',
      'mmmrmmm.mm',
      '..frr.f...',
      '...mrr....',
      'mm.mmrmmmm',
      '....frr...',
      '.c....rr..',
      '......frH.',
    ],
    units: [
      ['infantry', 0, 8, 8], ['infantry', 0, 9, 9], ['infantry', 0, 7, 7], ['tank', 0, 9, 8],
      ['tank', 1, 1, 1], ['tank', 1, 0, 1], ['infantry', 1, 1, 0], ['infantry', 1, 3, 1],
    ],
  },
  {
    name: 'Big guns',
    teaches: 'Artillery',
    brief: [
      'Red armour must cross the river on two bridges. Your guns can reach them first.',
      'Artillery hits 2 to 3 tiles away and is never hit back, but it cannot fire after moving. Set up, then shoot.',
    ],
    difficulty: 'normal',
    theme: 'summer',
    funds: [100, 0],
    rows: [
      'Q.r.....f...',
      '..r...c.....',
      '..rr....m...',
      '...r..f.....',
      'wwwbwwwwwbww',
      '...r.....r..',
      '...rrrrrrr..',
      '..f...m..r..',
      '.c.......rr.',
      '....f.....r.',
      '..m.......rH',
      '............',
    ],
    units: [
      ['artillery', 0, 9, 9], ['artillery', 0, 11, 9], ['infantry', 0, 10, 11], ['infantry', 0, 11, 11], ['tank', 0, 10, 8],
      ['tank', 1, 1, 1], ['tank', 1, 0, 1], ['tank', 1, 3, 1], ['infantry', 1, 1, 0], ['scout', 1, 2, 1],
    ],
  },
  {
    name: 'Final push',
    teaches: 'Everything, against the Hard AI',
    brief: [
      'A full battle on open ground. Red plays at its best.',
      'Take cities early, keep damaged units on your buildings to repair them, and join two weak units into one.',
    ],
    difficulty: 'hard',
    seed: 2025,
    field: 'summer', // with this seed: open ground, as the briefing says
  },
];

/**
 * The army each side fields in a mission played on a generated map, as offsets
 * from the Blue HQ. Red's is mirrored. A skirmish starts without units.
 */
const FIELD_ARMY = [
  { type: 'infantry', dx: -1, dy: 0 },
  { type: 'infantry', dx: 0, dy: -1 },
  { type: 'scout', dx: -1, dy: -1 },
  { type: 'tank', dx: -1, dy: 1 },
  { type: 'artillery', dx: 1, dy: -1 },
];

function fieldArmies(size) {
  const blueHq = hqPositions(size)[0];
  const units = [];
  for (const owner of [0, 1]) {
    for (const { type, dx, dy } of FIELD_ARMY) {
      const bx = blueHq.x + dx;
      const by = blueHq.y + dy;
      const x = owner === 0 ? bx : size - 1 - bx;
      const y = owner === 0 ? by : size - 1 - by;
      units.push({ id: units.length + 1, type, owner, x, y, hp: MAX_HP, moved: false, done: false });
    }
  }
  return units;
}

/** The starting state of mission `index` (0-based). The player is always Blue. */
export function createMission(index) {
  const m = MISSIONS[index];
  if (!m) throw new Error(`no mission ${index}`);
  if (m.seed !== undefined) {
    const s = createGame({ seed: m.seed, field: m.field, mode: 'ai', difficulty: m.difficulty });
    const units = fieldArmies(s.size);
    return { ...s, units, nextId: units.length + 1, options: { ...s.options, mission: index } };
  }
  const size = m.rows.length;
  const tiles = [];
  const buildings = [];
  m.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const type = TILE[ch];
      if (!type || row.length !== size) throw new Error(`mission ${index}: bad map at ${x},${y}`);
      tiles.push(type);
      if (type === 'city' || type === 'hq') buildings.push({ type, owner: OWNER[ch], x, y, capture: CAPTURE_POINTS });
    });
  });
  const units = m.units.map(([type, owner, x, y], i) => ({ id: i + 1, type, owner, x, y, hp: MAX_HP, moved: false, done: false }));
  return emptyState({
    seed: 0,
    size,
    tiles,
    buildings,
    units,
    nextId: units.length + 1,
    unitCap: UNIT_CAP,
    theme: m.theme,
    funds: [...m.funds],
    options: { mode: 'ai', fog: false, difficulty: m.difficulty, mission: index },
  });
}
