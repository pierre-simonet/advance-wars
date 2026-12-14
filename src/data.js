// The board is square. SIZE is the side of the board in play: it follows the
// match being played (see useBoard in logic.js), so every module that imports
// it sees the current value.
export let SIZE = 12;
export const DEFAULT_SIZE = 12;
export const BOARD_SIZES = { small: 10, medium: 12, large: 16 };
export function setBoardSize(n) {
  SIZE = n;
}

export const MAX_HP = 10;
export const UNIT_CAP = 8;
export const UNIT_CAP_LARGE = 12;
export const unitCapFor = (size) => (size >= BOARD_SIZES.large ? UNIT_CAP_LARGE : UNIT_CAP);
export const REPAIR_HP = 2; // healed at the start of your turn on a building you own
/**
 * The fields a skirmish can be played on. A field decides how the map looks and
 * what it is made of (see the recipes in map.js). It never changes the rules: a
 * palm grove is a forest and a mesa is a mountain.
 */
export const FIELDS = {
  summer: { name: 'Grassland' },
  autumn: { name: 'Autumn' },
  winter: { name: 'Snow' },
  desert: { name: 'Desert' },
  tropical: { name: 'Islands' },
};
export const FIELD_KEYS = Object.keys(FIELDS);
export const CAPTURE_POINTS = 20;
export const INCOME_PER_BUILDING = 100;
export const BUILDING_VISION = 2;

const NO = Infinity;

/** Move cost per movement class, and defense for a unit standing on the tile. */
export const TERRAIN = {
  road: { name: 'Road', foot: 1, wheeled: 1, defense: 0 },
  bridge: { name: 'Bridge', foot: 1, wheeled: 1, defense: 0 },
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

/** Where the generator puts the HQs: Blue near the bottom corner, Red near the top. */
export const hqPositions = (size) => [{ x: size - 2, y: size - 2 }, { x: 1, y: 1 }];
