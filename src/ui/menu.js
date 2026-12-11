// The command menu and the attack forecast: HTML panels pinned next to a tile.

import { UNITS } from '../data.js';
import { unitIcon } from '../render/units.js';
import { $, el } from './dom.js';

let open = null; // the panel currently shown

function place(panel, anchor) {
  const stage = $('stage');
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const m = 6;
  // First spot that fits without covering the tile: right, left, below, above.
  const midY = anchor.y - h / 2 - 8;
  const midX = anchor.x - w / 2;
  const spots = [
    [anchor.x + 30, midY],
    [anchor.x - 30 - w, midY],
    [midX, anchor.y + 26],
    [midX, anchor.y - 44 - h],
  ];
  const clampX = (v) => Math.min(Math.max(v, m), Math.max(m, sw - w - m));
  const clampY = (v) => Math.min(Math.max(v, m), Math.max(m, sh - h - m));
  let [x, y] = spots[0];
  for (const [sx, sy] of spots) {
    const horizontal = sy === midY;
    const fits = horizontal ? sx >= m && sx + w <= sw - m : sy >= m && sy + h <= sh - m;
    if (fits) {
      [x, y] = [sx, sy];
      break;
    }
  }
  x = clampX(x);
  y = clampY(y);
  panel.style.left = `${Math.round(x)}px`;
  panel.style.top = `${Math.round(y)}px`;
}

function show(panel, anchor) {
  hideMenus();
  panel.hidden = false;
  open = panel;
  place(panel, anchor);
}

/** items: [{ id, label, primary?, quiet? }] */
export function showCommands(anchor, items, onPick) {
  const panel = $('cmd-menu');
  panel.textContent = '';
  for (const it of items) {
    panel.append(el('button', { type: 'button', class: it.primary ? 'primary' : it.quiet ? 'quiet' : '', text: it.label, onclick: () => onPick(it.id) }));
  }
  show(panel, anchor);
}

function forecastRow(unit, after) {
  const hp = after <= 0
    ? el('span', { class: 'fc-hp dead', text: 'Destroyed' })
    : el('span', { class: `fc-hp${after < unit.hp ? ' loss' : ''}`, text: `${unit.hp} → ${after} HP` });
  return el('div', { class: 'fc-row' }, unitIcon(unit.type, unit.owner, 34), el('span', { class: 'fc-name', text: UNITS[unit.type].name }), hp);
}

export function showForecast(anchor, { attacker, target, damage, counter }, onAttack, onBack) {
  const panel = $('forecast');
  panel.textContent = '';
  panel.append(
    forecastRow(target, target.hp - damage),
    forecastRow(attacker, attacker.hp - counter),
    el('div', { class: 'fc-buttons' },
      el('button', { type: 'button', class: 'primary', text: 'Attack', onclick: onAttack }),
      el('button', { type: 'button', text: 'Back', onclick: onBack }),
    ),
  );
  show(panel, anchor);
}

export function hideMenus() {
  $('cmd-menu').hidden = true;
  $('forecast').hidden = true;
  open = null;
}

export const menuOpen = () => open !== null;

export function repositionMenus(anchor) {
  if (open) place(open, anchor);
}
