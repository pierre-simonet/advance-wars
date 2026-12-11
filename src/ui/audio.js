// Synthesised sound effects. No audio files. Silent when Web Audio is missing
// or before the first user gesture.

import { getPref, setPref } from '../storage.js';

export function createSound() {
  const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  let ac = null;
  let noise = null;
  const s = { muted: !!getPref('muted', false) };

  const ctx = () => {
    if (!Ctx) return null;
    try {
      if (!ac) ac = new Ctx();
      if (ac.state === 'suspended') ac.resume();
      return ac;
    } catch {
      return null;
    }
  };

  const tone = (a, { type = 'square', from, to = from, at = 0, dur = 0.1, vol = 0.12 }) => {
    const o = a.createOscillator();
    const g = a.createGain();
    const t = a.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  };

  const hiss = (a, { at = 0, dur = 0.2, vol = 0.2, cutoff = 1200 }) => {
    if (!noise) {
      noise = a.createBuffer(1, a.sampleRate, a.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = a.createBufferSource();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    const t = a.currentTime + at;
    src.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, cutoff / 8), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(a.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  const SOUNDS = {
    select: (a) => tone(a, { from: 660, to: 880, dur: 0.07, vol: 0.08 }),
    menu: (a) => tone(a, { from: 520, dur: 0.05, vol: 0.07 }),
    deny: (a) => tone(a, { from: 180, to: 120, dur: 0.14, vol: 0.09, type: 'sawtooth' }),
    move: (a) => {
      tone(a, { from: 150, to: 110, dur: 0.06, vol: 0.06, type: 'triangle' });
      tone(a, { from: 150, to: 110, at: 0.09, dur: 0.06, vol: 0.06, type: 'triangle' });
    },
    shot: (a) => {
      hiss(a, { dur: 0.09, vol: 0.22, cutoff: 3000 });
      hiss(a, { at: 0.08, dur: 0.09, vol: 0.18, cutoff: 3000 });
    },
    cannon: (a) => {
      hiss(a, { dur: 0.3, vol: 0.3, cutoff: 900 });
      tone(a, { from: 140, to: 40, dur: 0.25, vol: 0.2, type: 'sine' });
    },
    hit: (a) => hiss(a, { dur: 0.16, vol: 0.24, cutoff: 1800 }),
    boom: (a) => {
      hiss(a, { dur: 0.55, vol: 0.34, cutoff: 700 });
      tone(a, { from: 110, to: 30, dur: 0.45, vol: 0.24, type: 'sine' });
    },
    capture: (a) => {
      tone(a, { from: 440, dur: 0.08, vol: 0.09 });
      tone(a, { from: 554, at: 0.09, dur: 0.1, vol: 0.09 });
    },
    taken: (a) => [523, 659, 784, 1047].forEach((f, i) => tone(a, { from: f, at: i * 0.09, dur: 0.14, vol: 0.1 })),
    recruit: (a) => {
      tone(a, { from: 330, to: 660, dur: 0.12, vol: 0.09, type: 'triangle' });
    },
    turn: (a) => {
      tone(a, { from: 392, dur: 0.1, vol: 0.09 });
      tone(a, { from: 587, at: 0.11, dur: 0.16, vol: 0.09 });
    },
    win: (a) => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(a, { from: f, at: i * 0.12, dur: 0.2, vol: 0.11 })),
    lose: (a) => [392, 330, 262, 196].forEach((f, i) => tone(a, { from: f, at: i * 0.16, dur: 0.26, vol: 0.11, type: 'triangle' })),
  };

  s.play = (name) => {
    if (s.muted || !SOUNDS[name]) return;
    const a = ctx();
    if (!a) return;
    try {
      SOUNDS[name](a);
    } catch {
      // audio is a nicety; never let it break a turn
    }
  };

  s.setMuted = (muted) => {
    s.muted = !!muted;
    setPref('muted', s.muted);
  };

  return s;
}
