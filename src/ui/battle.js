// The battle close-up: a short side view of an attack and its counter.
// Drawn on its own small canvas over the map; changes nothing in the game.

import { MAX_HP, TERRAIN, UNITS } from '../data.js';
import { FACTION, FACTION_DARK, INK } from '../render/palette.js';
import { paintUnitArt } from '../render/units.js';
import { fieldGround } from '../render/terrain.js';
import { $ } from './dom.js';

const W = 320;
const H = 150;
const BACKDROP = {
  plains: ['#9fd3f2', '#8ccb5e'], road: ['#9fd3f2', '#d9c9a0'], bridge: ['#9fd3f2', '#b98852'], forest: ['#8fc5e6', '#4f9a4c'],
  mountain: ['#b9cfe0', '#9a9482'], city: ['#a9c4dc', '#bdb59a'], hq: ['#a9c4dc', '#c9cfdb'], water: ['#9fd3f2', '#3f96de'],
};

function side(g, x0, terrain, owner, theme) {
  const [sky, ground] = BACKDROP[terrain] ?? BACKDROP.plains;
  g.fillStyle = sky;
  g.fillRect(x0, 0, W / 2, H);
  g.fillStyle = fieldGround(theme, terrain) ?? ground;
  g.fillRect(x0, 92, W / 2, H - 92);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(x0, 92, W / 2, 3);
  g.fillStyle = FACTION[owner];
  g.fillRect(x0, 0, W / 2, 26);
  g.fillStyle = FACTION_DARK[owner];
  g.fillRect(x0, 24, W / 2, 2);
}

function hpBar(g, x, hp, name, defense) {
  g.fillStyle = '#ffffff';
  g.font = '800 12px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillText(name, x, 13);
  g.textAlign = 'right';
  g.fillText(`${Math.max(0, Math.ceil(hp))}`, x + 144, 13);
  // bottom strip: HP bar and the cover the unit fights from
  g.fillStyle = 'rgba(10,14,22,0.78)';
  g.fillRect(x - 8, 124, W / 2, 26);
  g.fillStyle = '#39445a';
  g.fillRect(x, 130, 96, 9);
  g.fillStyle = hp > 6 ? '#7be07a' : hp > 3 ? '#ffd34d' : '#ff6b5a';
  g.fillRect(x + 1.5, 131.5, Math.max(0, (93 * hp) / MAX_HP), 6);
  g.fillStyle = '#ffd34d';
  g.font = '700 11px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.textAlign = 'right';
  g.fillText(defense ? '★'.repeat(defense) : 'no cover', x + 144, 135);
}

/**
 * Plays the scene and resolves when it is over. `tween(ms, fn)` comes from the
 * animation runner, so skipping and hidden tabs behave like every other step.
 * b: { attacker, target (units before the attack), damage, counter, terrainA, terrainT, theme }
 */
export async function playBattle({ tween, sound, reducedMotion, quiet = () => false }, b) {
  const box = $('battle');
  const canvas = $('battle-canvas');
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  const g = canvas.getContext('2d');
  const hasCounter = b.counter > 0;
  const total = (hasCounter ? 1750 : 1250) + (b.damage >= b.target.hp || b.counter >= b.attacker.hp ? 150 : 0);
  let firedA = false;
  let firedT = false;

  const draw = (ms) => {
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    side(g, 0, b.terrainA, b.attacker.owner, b.theme);
    side(g, W / 2, b.terrainT, b.target.owner, b.theme);
    g.fillStyle = INK;
    g.fillRect(W / 2 - 1.5, 0, 3, H);

    // attacker fires at 250, impact at 450; counter fires at 950, impact at 1150
    const k1 = Math.min(1, Math.max(0, (ms - 450) / 300));
    const k2 = hasCounter ? Math.min(1, Math.max(0, (ms - 1150) / 300)) : 0;
    const hpT = b.target.hp - b.damage * k1;
    const hpA = b.attacker.hp - b.counter * k2;
    const lunge = (at) => (reducedMotion ? 0 : Math.sin(Math.min(1, Math.max(0, (ms - at) / 200)) * Math.PI) * 16);
    const shake = (at) => (reducedMotion || ms < at || ms > at + 260 ? 0 : Math.sin((ms - at) / 18) * 5 * (1 - (ms - at) / 260));
    const deadT = hpT <= 0;
    const deadA = hpA <= 0;

    const ax = 80 + lunge(250) + shake(1150);
    const tx = 240 - lunge(950) + shake(450);
    paintUnitArt(g, b.attacker.type, b.attacker.owner, ax, 114, 2.3, false, deadA ? Math.max(0, 1 - (ms - 1450) / 250) : 1);
    paintUnitArt(g, b.target.type, b.target.owner, tx, 114, 2.3, true, deadT ? Math.max(0, 1 - (ms - 750) / 250) : 1);

    const flash = (at, x, dir) => {
      const f = (ms - at) / 180;
      if (f < 0 || f > 1) return;
      g.globalAlpha = 1 - f;
      g.fillStyle = '#fff4c2';
      g.beginPath();
      g.arc(x + dir * (40 + f * 36), 70, 8 + f * 7, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    };
    const hit = (at, x, text) => {
      const f = (ms - at) / 520;
      if (f < 0 || f > 1) return;
      g.globalAlpha = 1 - f * f;
      g.fillStyle = '#ffae3d';
      g.beginPath();
      g.arc(x, 82, 10 + f * 22, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = Math.max(0, 1 - f * f * f);
      g.fillStyle = '#b01e1e';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.font = '900 24px system-ui, -apple-system, "Segoe UI", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.strokeText(text, x, 64 - f * 16);
      g.fillText(text, x, 64 - f * 16);
      g.globalAlpha = 1;
    };
    flash(250, 80, 1);
    hit(450, 240, `-${b.damage}`);
    if (hasCounter) {
      flash(950, 240, -1);
      hit(1150, 80, `-${b.counter}`);
    }
    hpBar(g, 8, hpA, UNITS[b.attacker.type].name, TERRAIN[b.terrainA]?.defense ?? 0);
    hpBar(g, W / 2 + 8, hpT, UNITS[b.target.type].name, TERRAIN[b.terrainT]?.defense ?? 0);

    if (quiet()) return; // skipped or cancelled: finish silently
    if (!firedA && ms >= 250) {
      firedA = true;
      sound.play(UNITS[b.attacker.type].indirect ? 'cannon' : 'shot');
    }
    if (hasCounter && !firedT && ms >= 950) {
      firedT = true;
      sound.play('shot');
    }
  };

  box.hidden = false;
  try {
    await tween(total, (t) => draw(t * total));
  } finally {
    box.hidden = true;
  }
}
