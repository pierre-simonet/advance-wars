// The in-game guide. Read-only: it never touches the game state.

import { unitFacts, terrainFacts, damageTable, howToPlay, STRONG_THRESHOLD } from '../help-content.js';
import { unitIcon } from '../render/units.js';
import { terrainIcon } from '../render/terrain.js';
import { $, el } from './dom.js';

function playTab() {
  const zone = (bg, border) => el('span', { class: 'h-zone', style: `background:${bg};border-color:${border}` });
  return howToPlay().map((s) => {
    const card = el('div', { class: 'h-card' }, el('h2', { text: s.title }));
    s.lines.forEach((text, i) => {
      const p = el('p', {});
      if (s.title === 'Zones' && i === 0) p.append(zone('#6aa8ff', '#1a2030'));
      if (s.title === 'Zones' && i === 1) p.append(zone('#f6c9c4', '#e0453a'));
      p.append(text);
      card.append(p);
    });
    return card;
  });
}

function unitsTab() {
  const cards = unitFacts().map((f) => el('div', { class: 'h-card h-unit' },
    unitIcon(f.type, 0, 60),
    el('h2', {}, el('span', { text: f.name }), el('span', { text: `$${f.cost}` })),
    el('div', {},
      el('p', { text: `${f.role}.` }),
      el('div', { class: 'h-stats' },
        el('span', { text: `Move ${f.move}` }),
        el('span', { text: f.cls }),
        el('span', { text: `Range ${f.range}` }),
        el('span', { text: `Vision ${f.vision}` }),
      ),
      f.strong.length ? el('p', {}, el('span', { class: 'good', text: 'Strong against: ' }), f.strong.join(', ')) : null,
      el('p', {}, el('span', { class: 'bad', text: 'Vulnerable to: ' }), f.vulnerable.length ? f.vulnerable.join(', ') : 'nothing hits it hard'),
      f.notes.length ? el('ul', {}, f.notes.map((n) => el('li', { text: n }))) : null,
    ),
  ));

  const d = damageTable();
  const table = el('table', { class: 'h-table' },
    el('tr', {}, el('th', { text: 'Attacker ↓ hits →' }), d.types.map((t) => el('th', { text: t.slice(0, 3) }))),
    d.rows.map((r) => el('tr', {}, el('td', { text: r.name }), r.values.map((v) => el('td', { class: v >= STRONG_THRESHOLD ? 'hi' : v <= 2 ? 'lo' : '', text: String(v) })))),
  );
  cards.push(el('div', { class: 'h-card' },
    el('h2', { text: 'Damage table' }),
    el('p', { text: 'HP removed by a full-strength unit on open ground. Terrain defense and a damaged attacker both reduce it.' }),
    table,
  ));
  return cards;
}

function terrainTab() {
  const cost = (v) => (v === null ? '—' : String(v));
  const table = el('table', { class: 'h-table' },
    el('tr', {}, el('th', { text: 'Terrain' }), el('th', { text: 'On foot' }), el('th', { text: 'Wheels' }), el('th', { text: 'Defense' })),
    terrainFacts().map((t) => el('tr', {},
      el('td', {}, terrainIcon(t.type, 34), t.name),
      el('td', { text: cost(t.foot) }),
      el('td', { text: cost(t.wheeled) }),
      el('td', { text: t.type === 'water' ? '—' : '★'.repeat(t.defense) || '0' }),
    )),
  );
  return [
    el('div', { class: 'h-card' },
      el('h2', { text: 'Terrain' }),
      el('p', { text: 'Move cost is what a unit pays to enter the tile. Each defense star cuts the damage taken there by 10%.' }),
      table,
    ),
    el('div', { class: 'h-card' },
      el('h2', { text: 'Tips' }),
      el('p', { text: 'Fight from forests, cities and mountains. Roads are fast but give no cover.' }),
      el('p', { text: 'Only infantry can cross mountains: use them to slip around a tank.' }),
    ),
  ];
}

const TABS = { play: playTab, units: unitsTab, terrain: terrainTab };

export function openHelp(tab = 'play') {
  for (const b of $('help-tabs').children) b.classList.toggle('on', b.dataset.tab === tab);
  const body = $('help-body');
  body.textContent = '';
  body.append(...TABS[tab]());
  body.scrollTop = 0;
  $('overlay-help').hidden = false;
}

export function closeHelp() {
  $('overlay-help').hidden = true;
}

export function initHelp() {
  for (const b of $('help-tabs').children) b.addEventListener('click', () => openHelp(b.dataset.tab));
  $('help-close').addEventListener('click', closeHelp);
}
