// Recruit panel: one row per unit with what it is good for, before you pay.

import { unitIcon } from '../render/units.js';
import { $, el } from './dom.js';

const REASON = { funds: 'Not enough funds', cap: 'Unit limit reached' };
const SETTLE_MS = 300; // a second tap this soon after the panel opens is the same gesture, not a choice

/**
 * rows: [{ type, name, cost, move, range, vision, role, strong, vulnerable, reason }]
 * army: { count, cap, level } of the side that is recruiting
 */
export function showShop({ funds, owner, rows, army }, onBuy, onClose) {
  $('shop-funds').textContent = `$${funds}`;
  $('shop-army').textContent = `Units ${army.count} / ${army.cap}`;
  $('shop-army').className = `army-${army.level}`;
  const list = $('shop-rows');
  const openedAt = performance.now();
  const buy = (type) => {
    if (performance.now() - openedAt >= SETTLE_MS) onBuy(type);
  };
  list.textContent = '';
  for (const r of rows) {
    const matchup = el('div', { class: 's-role' });
    if (r.strong.length) matchup.append(el('span', { class: 'good', text: 'Strong vs ' }), r.strong.join(', '), '. ');
    if (r.vulnerable.length) matchup.append(el('span', { class: 'bad', text: 'Weak to ' }), r.vulnerable.join(', '), '.');
    list.append(el('button', { type: 'button', class: 'shop-row', disabled: r.reason !== null, onclick: () => buy(r.type) },
      unitIcon(r.type, owner, 52),
      el('span', { class: 's-name', text: r.name }),
      el('span', { class: 's-cost', text: r.reason ? `$${r.cost} · ${REASON[r.reason]}` : `$${r.cost}` }),
      el('span', { class: 's-stats', text: `Move ${r.move} · Range ${r.range} · Vision ${r.vision}` }),
      el('span', { class: 's-role' }, `${r.role}. `, matchup.childNodes.length ? [...matchup.childNodes] : null),
    ));
  }
  $('shop-close').onclick = onClose;
  $('shop').hidden = false;
}

export function hideShop() {
  $('shop').hidden = true;
}
