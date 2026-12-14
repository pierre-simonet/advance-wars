// Text and numbers for the in-game guide and the recruit panel. Pure: every
// figure is read from data.js so the guide cannot drift from the rules.

import {
  TERRAIN, UNITS, UNIT_TYPES, BASE_DAMAGE, CAPTURE_POINTS, INCOME_PER_BUILDING, UNIT_CAP, UNIT_CAP_LARGE, MAX_HP, BUILDING_VISION, REPAIR_HP, FIELDS,
} from './data.js';

/** Base damage at or above this counts as a strong matchup. */
export const STRONG_THRESHOLD = 7;

const ROLE = {
  infantry: 'Cheap foot soldier. Takes buildings and holds rough ground',
  scout: 'Not a fighter: use it for speed and vision',
  tank: 'Front-line armour. Wins most close fights',
  artillery: 'Long-range gun. Strikes from behind your line',
};

const NOTES = {
  infantry: ['The only unit that captures cities and the HQ', 'The only unit that crosses mountains'],
  scout: [],
  tank: [],
  artillery: ['Cannot fire after moving', 'Cannot hit adjacent units', 'Never counterattacks and is never countered at range'],
};

const CLASS_NAME = { foot: 'On foot', wheeled: 'Wheeled' };

export function unitFacts() {
  return UNIT_TYPES.map((type) => {
    const s = UNITS[type];
    const strong = UNIT_TYPES.filter((d) => BASE_DAMAGE[type][d] >= STRONG_THRESHOLD).map((d) => UNITS[d].name);
    const vulnerable = UNIT_TYPES.filter((a) => BASE_DAMAGE[a][type] >= STRONG_THRESHOLD).map((a) => UNITS[a].name);
    return {
      type,
      name: s.name,
      cost: s.cost,
      move: s.move,
      cls: CLASS_NAME[s.cls],
      range: s.minRange === s.maxRange ? String(s.maxRange) : `${s.minRange}-${s.maxRange}`,
      vision: s.vision,
      role: ROLE[type],
      strong,
      vulnerable,
      notes: NOTES[type] ?? [],
    };
  });
}

const TERRAIN_ORDER = ['road', 'bridge', 'plains', 'forest', 'mountain', 'water', 'city', 'hq'];

export function terrainFacts() {
  const cost = (v) => (Number.isFinite(v) ? v : null);
  return TERRAIN_ORDER.map((type) => {
    const t = TERRAIN[type];
    return { type, name: t.name, foot: cost(t.foot), wheeled: cost(t.wheeled), defense: t.defense };
  });
}

export function damageTable() {
  return {
    types: UNIT_TYPES.map((t) => UNITS[t].name),
    rows: UNIT_TYPES.map((a) => ({ name: UNITS[a].name, values: UNIT_TYPES.map((d) => BASE_DAMAGE[a][d]) })),
  };
}

export function howToPlay() {
  return [
    {
      title: 'Goal',
      lines: [
        'Capture the enemy HQ with infantry, or destroy every enemy unit.',
      ],
    },
    {
      title: 'Your turn',
      lines: [
        '1. Tap one of your units to select it.',
        '2. Tap a blue tile to preview the move: you see the path and what the unit could hit from there. Tap the same tile again to go.',
        '3. A command menu opens next to the unit. Choose Fire, Capture, Join or Wait. Cancel takes the move back.',
        '4. When every unit has acted, tap End turn.',
        'Each unit moves once and acts once per turn. Tap the selected unit again to act without moving. "Next unit" jumps to a unit that has not acted.',
      ],
    },
    {
      title: 'Zones',
      lines: [
        'Blue tiles: where the selected unit can move.',
        'Red outline: everything it could hit this turn, moving included.',
        'Crosshair: an enemy it can attack this turn.',
        'Tap an enemy unit to see its own zones and stay out of its reach.',
        `Before you attack you see the damage you deal and the damage you take back. Every unit has ${MAX_HP} HP; a damaged unit hits less hard.`,
      ],
    },
    {
      title: 'Capturing',
      lines: [
        `Move infantry onto a city or HQ you do not own and choose Capture. A building has ${CAPTURE_POINTS} points; each capture removes the unit's HP.`,
        'Progress is lost if the unit leaves or is destroyed.',
      ],
    },
    {
      title: 'Repair and joining',
      lines: [
        `A unit that starts your turn on a building you own gets ${REPAIR_HP} HP back.`,
        'Join: a unit next to a friendly unit of the same type can merge into it when either is damaged. Their HP add up, to a full unit at most.',
      ],
    },
    {
      title: 'Income and recruiting',
      lines: [
        'A skirmish starts with an empty board: tap your HQ to recruit your first unit.',
        `Each building you own pays ${INCOME_PER_BUILDING} at the start of your turn.`,
        `Tap your empty HQ or city to recruit. New units act next turn. At most ${UNIT_CAP} units per side (${UNIT_CAP_LARGE} on a large map): the counter under your funds shows how many you have.`,
      ],
    },
    {
      title: 'Fields',
      lines: [
        `A skirmish is played on one of these fields: ${Object.values(FIELDS).map((f) => f.name.toLowerCase()).join(', ')}. Choose one when you start a match, or leave it on Random.`,
        'A field changes how the map looks and what it is made of, never the rules: a cactus or palm grove is a forest, a mesa is a mountain.',
        'The seed decides the shape of the map: a river or a mountain ridge to get across, a lake, deep woods, open ground, or islands joined by bridges.',
      ],
    },
    {
      title: 'Fog of war',
      lines: [
        `Optional. You only see enemies near your units and within ${BUILDING_VISION} tiles of your buildings. Terrain is always visible.`,
      ],
    },
    {
      title: 'Controls',
      lines: [
        'Tap to select and command. Drag to move the map. Pinch or use the wheel to zoom.',
        'Tap the map during the enemy turn to fast-forward it.',
      ],
    },
  ];
}
