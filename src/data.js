export const SIZE = 12;
export const MAX_HP = 10;
export const UNIT_CAP = 8;
export const CAPTURE_POINTS = 20;
export const INCOME_PER_BUILDING = 100;
export const BUILDING_VISION = 2;

const NO = Infinity;

/** Move cost per movement class, and defense for a unit standing on the tile. */
export const TERRAIN = {
  road: { name: 'Road', foot: 1, wheeled: 1, defense: 0 },
  plains: { name: 'Plains', foot: 1, wheeled: 2, defense: 1 },
  forest: { name: 'Forest', foot: 2, wheeled: 3, defense: 2 },
  mountain: { name: 'Mountain', foot: 3, wheeled: NO, defense: 3 },
  water: { name: 'Water', foot: NO, wheeled: NO, defense: 0 },
  city: { name: 'City', foot: 1, wheeled: 1, defense: 2 },
  hq: { name: 'HQ', foot: 1, wheeled: 1, defense: 3 },
};

export const UNITS = {
  infantry: { name: 'Infantry', letter: 'I', cost: 100, move: 3, cls: 'foot', minRange: 1, maxRange: 1, vision: 3, captures: true, indirect: false },
  scout: { name: 'Scout', letter: 'S', cost: 200, move: 8, cls: 'wheeled', minRange: 1, maxRange: 1, vision: 5, captures: false, indirect: false },
  tank: { name: 'Tank', letter: 'T', cost: 400, move: 6, cls: 'wheeled', minRange: 1, maxRange: 1, vision: 3, captures: false, indirect: false },
  artillery: { name: 'Artillery', letter: 'A', cost: 350, move: 5, cls: 'wheeled', minRange: 2, maxRange: 3, vision: 3, captures: false, indirect: true },
};

export const UNIT_TYPES = Object.keys(UNITS);

/** BASE_DAMAGE[attacker][defender]: HP removed at full strength on 0 defense. */
export const BASE_DAMAGE = {
  infantry: { infantry: 5, scout: 4, tank: 2, artillery: 5 },
  scout: { infantry: 4, scout: 3, tank: 1, artillery: 4 },
  tank: { infantry: 8, scout: 8, tank: 5, artillery: 8 },
  artillery: { infantry: 8, scout: 7, tank: 6, artillery: 7 },
};

export const HQ_POS = [{ x: 10, y: 10 }, { x: 1, y: 1 }];

/** Starting units as offsets from the Blue HQ. Red's are mirrored. */
export const START_UNITS = [
  { type: 'infantry', dx: -1, dy: 0 },
  { type: 'infantry', dx: 0, dy: -1 },
  { type: 'scout', dx: -1, dy: -1 },
  { type: 'tank', dx: -1, dy: 1 },
  { type: 'artillery', dx: 1, dy: -1 },
];
