// Which way a unit looks on screen. Pure, so it can be tested without a canvas.
//
// A facing is one of 1, -1, 2, -2:
//   magnitude 1 = seen from the front (heading down the screen),
//   magnitude 2 = seen from behind (heading up the screen),
//   negative    = mirrored (heading left).

export const isBack = (facing) => Math.abs(facing) === 2;
export const isFlipped = (facing) => facing < 0;

/** How a unit that has not moved yet stands: turned toward `target` (the enemy HQ). */
export function defaultFacing(owner, unit, target) {
  const base = owner === 0 ? 1 : -1;
  return target ? facingFor(base, target.x - unit.x, target.y - unit.y) : base;
}

/**
 * The facing after a step of (dx, dy) board tiles, starting from `prev`.
 * On the isometric board +x runs down-right and +y runs down-left.
 */
export function facingFor(prev, dx, dy) {
  const sideways = dx - dy;
  const down = dx + dy;
  const flipped = sideways === 0 ? isFlipped(prev) : sideways < 0;
  const back = down === 0 ? isBack(prev) : down < 0;
  return (flipped ? -1 : 1) * (back ? 2 : 1);
}
