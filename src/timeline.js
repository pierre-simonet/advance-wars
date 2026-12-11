// Turns a game action into the list of things to show for it. Pure.
// `visible` is the viewer's Set of seen tile indexes, or null when there is no
// fog. Each step says whether the viewer may see it, so nothing hidden leaks.

import { SIZE, UNITS } from './data.js';
import { idx, unitById, buildingAt, previewAttack } from './logic.js';

export function actionSteps(before, action, path, visible, viewer = 0) {
  const sees = (x, y) => visible === null || visible.has(idx(x, y));

  switch (action.type) {
    case 'move': {
      const u = unitById(before, action.unitId);
      const full = path ?? [idx(u.x, u.y), idx(action.x, action.y)];
      if (visible === null || u.owner === viewer) return [{ kind: 'move', unitId: u.id, path: full, seen: true }];
      let first = -1;
      let last = -1;
      full.forEach((t, i) => {
        if (!visible.has(t)) return;
        if (first < 0) first = i;
        last = i;
      });
      if (first < 0) return [{ kind: 'move', unitId: u.id, path: [], seen: false }];
      return [{ kind: 'move', unitId: u.id, path: full.slice(first, last + 1), seen: true }];
    }
    case 'attack': {
      const a = unitById(before, action.unitId);
      const t = unitById(before, action.targetId);
      const { damage, counter } = previewAttack(before, a, t);
      const strike = (from, to, dmg, kills) => ({
        kind: 'strike',
        from: { x: from.x, y: from.y },
        to: { x: to.x, y: to.y },
        attackerId: from.id,
        targetId: to.id,
        indirect: UNITS[from.type].indirect,
        damage: dmg,
        kills,
        attackerSeen: from.owner === viewer || sees(from.x, from.y),
        seen: to.owner === viewer || sees(to.x, to.y),
      });
      const steps = [strike(a, t, damage, t.hp - damage <= 0)];
      if (counter > 0) steps.push(strike(t, a, counter, a.hp - counter <= 0));
      return steps;
    }
    case 'capture': {
      const u = unitById(before, action.unitId);
      const b = buildingAt(before, u.x, u.y);
      return [{ kind: 'capture', x: u.x, y: u.y, flips: b.capture - u.hp <= 0, owner: u.owner, seen: sees(u.x, u.y) }];
    }
    case 'recruit':
      return [{ kind: 'spawn', x: action.x, y: action.y, seen: sees(action.x, action.y) }];
    case 'endTurn': {
      const player = 1 - before.current;
      return [{ kind: 'banner', player, day: before.day + (player === 0 ? 1 : 0), seen: true }];
    }
    default:
      return [];
  }
}

export const tileXY = (i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) });
