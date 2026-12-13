// Top bar, funds box, hint line and the terrain/unit info box.

import { MAX_HP, CAPTURE_POINTS } from '../data.js';
import { FACTION, FACTION_NAME } from '../render/palette.js';
import { terrainIcon } from '../render/terrain.js';
import { unitIcon } from '../render/units.js';
import { $, el } from './dom.js';

let armyIconOf = -1;

/** `army` is { count, cap, level } for the side whose funds are shown; the enemy's is never shown. */
export function updateTopBar({ player, aiTurn, day, funds, income, fundsOwner, army }) {
  $('dot').style.background = FACTION[player];
  $('who').textContent = FACTION_NAME[player] + (aiTurn ? ' (AI)' : '');
  $('day').textContent = `Day ${day}`;
  $('funds').textContent = `$${funds}`;
  $('income').textContent = `+${income}`;
  $('funds-box').hidden = false;
  $('funds-box').style.borderColor = FACTION[fundsOwner];
  if (armyIconOf !== fundsOwner) {
    armyIconOf = fundsOwner;
    $('army-icon').replaceChildren(unitIcon('infantry', fundsOwner, 40));
  }
  $('army').textContent = `${army.count} / ${army.cap}`;
  $('army-box').className = `card army-${army.level}`;
  $('army-box').setAttribute('aria-label', `Units: ${army.count} of ${army.cap}`);
  $('army-box').style.borderColor = FACTION[fundsOwner];
  $('army-box').hidden = false;
}

export function setHint(text) {
  $('hint').textContent = text;
}

export function setAiNote(text) {
  $('ai-note').hidden = !text;
  $('ai-note').textContent = text ?? '';
}

function stars(n, max = 3) {
  const s = el('span', { class: 'stars', 'aria-label': `defense ${n}` });
  s.append('★'.repeat(n));
  if (n < max) s.append(el('i', { text: '★'.repeat(max - n) }));
  return s;
}

let lastKey = '';

/** info: null | { terrain:{type,name,defense}, building:{owner,capture}|null, unit:{type,owner,name,hp,move,range}|null } */
export function showInfo(info) {
  const box = $('info-box');
  const key = JSON.stringify(info);
  if (key === lastKey) return;
  lastKey = key;
  box.textContent = '';
  box.hidden = !info;
  if (!info) return;

  if (info.unit) {
    const u = info.unit;
    box.append(el('div', { class: 'info-card' },
      unitIcon(u.type, u.owner, 38),
      el('div', {},
        el('b', { class: `owner-${u.owner}`, text: u.name }),
        el('div', { text: `HP ${u.hp}/${MAX_HP}` }),
        el('div', { text: `Move ${u.move} · Range ${u.range}` }),
      ),
    ));
  }
  const t = info.terrain;
  const lines = [el('b', { text: t.name })];
  if (t.type === 'water') lines.push(el('div', { text: 'Impassable' }));
  else lines.push(el('div', {}, 'Def ', stars(t.defense)));
  if (info.building) {
    const b = info.building;
    const owner = b.owner === null ? 'Neutral' : FACTION_NAME[b.owner];
    lines.push(el('div', { class: b.owner === null ? '' : `owner-${b.owner}`, text: b.capture < CAPTURE_POINTS ? `${owner} · ${b.capture}/${CAPTURE_POINTS}` : owner }));
  }
  box.append(el('div', { class: 'info-card' }, terrainIcon(t.type, 38), el('div', {}, lines)));
}
