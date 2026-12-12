// Ghost clicks. On a touch screen the browser sends a `click` shortly after the
// finger lifts, aimed at whatever is under the finger at that moment. A tap on
// the board can open a panel right there (the recruit list, a command menu), so
// that click lands on the new panel and presses a button the player never
// touched. A real press on a panel always starts with the finger going down on
// the panel, which is how the two are told apart.

/** True if a click on `clickTarget` is the tail of a press that began on `surface`. */
export function isGhostClick({ surface, downTarget, clickTarget, detail }) {
  if (detail === 0) return false; // keyboard or script, not a pointer
  return downTarget === surface && clickTarget !== surface;
}

/** Swallows ghost clicks that follow a press on `surface` (the board canvas). */
export function blockGhostClicks(surface, root = document) {
  let downTarget = null;
  root.addEventListener('pointerdown', (e) => { downTarget = e.target; }, true);
  root.addEventListener('click', (e) => {
    if (!isGhostClick({ surface, downTarget, clickTarget: e.target, detail: e.detail })) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
