'use strict';
// Physically-inspired synthesized sound effects (44.1 kHz). Chips use modal
// resonators (clay/ceramic ring), cards use band-passed noise snaps, and
// everything goes through a small room reverb. Rendered once to WAV files and
// played via the OS audio player (afplay / paplay / aplay / ffplay / PowerShell).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { DIR } = require('./config');

const FS = 44100;
const SDIR = path.join(DIR, 'sounds', 'v4');
let settings = { sound: true, volume: 70 };
let player = null, ready = null, inFlight = 0;
const lastPlayed = {};

// ── tiny DSP kit ──────────────────────────────────────────────
let seed = 1234567;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const noise = () => rnd() * 2 - 1;
const N = s => Math.max(1, Math.floor(s * FS));
const buf = s => new Float32Array(N(s));

function biquad(type, f, q = 0.707) {
  const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; } // band-pass (0 dB peak)
  a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function filt(b, type, f, q) { const F = biquad(type, f, q); for (let i = 0; i < b.length; i++) b[i] = F(b[i]); return b; }
function add(dst, src, at = 0, g = 1) { const o = Math.floor(at * FS); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] += src[i] * g; return dst; }

// Modal resonator bank excited by a short impulse: great for hard objects.
function modal(modes, dur, { excite = 0.0015, bright = 1 } = {}) {
  const b = buf(dur);
  const ex = N(excite);
  for (const [f, decay, amp] of modes) {
    const r = Math.exp(-decay / FS), w = 2 * Math.PI * f / FS;
    const a1 = 2 * r * Math.cos(w), a2 = -r * r;
    let y1 = 0, y2 = 0;
    for (let i = 0; i < b.length; i++) {
      const x = i < ex ? noise() * (1 - i / ex) * bright : 0;
      const y = a1 * y1 + a2 * y2 + x;
      y2 = y1; y1 = y;
      b[i] += y * amp * 0.02;
    }
  }
  return b;
}
function env(b, attack, decay) { for (let i = 0; i < b.length; i++) { const t = i / FS; b[i] *= Math.min(1, t / Math.max(1e-4, attack)) * Math.exp(-decay * t); } return b; }
function noiseBurst(dur, attack, decay) { const b = buf(dur); for (let i = 0; i < b.length; i++) b[i] = noise(); return env(b, attack, decay); }
function tone(f, dur, { decay = 4, attack = 0.004, partials = [[1, 1]], detune = 0 } = {}) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS; let v = 0;
    for (const [m, a, dk] of partials) v += Math.sin(2 * Math.PI * f * m * (1 + detune) * t) * a * Math.exp(-(dk || decay) * m * 0.35 * t);
    b[i] = v * Math.min(1, t / attack) * Math.exp(-decay * t);
  }
  return b;
}
// sine sweep (glide from f0 to f1), optional exponential shape
function sweep(f0, f1, dur, { decay = 0, attack = 0.01, curve = 1 } = {}) {
  const b = buf(dur); let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, k = Math.pow(t / dur, curve), f = f0 + (f1 - f0) * k;
    ph += 2 * Math.PI * f / FS;
    b[i] = Math.sin(ph) * Math.min(1, t / attack) * Math.exp(-decay * t);
  }
  return b;
}
// time-varying band-pass noise (a "whoosh" whose centre glides from f0 to f1)
function whoosh(dur, f0, f1, q = 1.2, { attack = 0.2, release = 0.3 } = {}) {
  const b = buf(dur);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, f = f0 * Math.pow(f1 / f0, t / dur);
    const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    const x = noise();
    const y = (al * x - al * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    b[i] = y * Math.min(1, t / attack) * Math.min(1, (dur - t) / release);
  }
  return b;
}
const semis = (f, n) => f * Math.pow(2, n / 12);
// Schroeder/Freeverb-style room
function reverb(dry, wet = 0.16, size = 1) {
  const out = new Float32Array(dry.length + N(0.6));
  out.set(dry);
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map(d => Math.floor(d * size));
  const tmp = new Float32Array(out.length);
  for (const d of combs) {
    const line = new Float32Array(d); let idx = 0, lp = 0;
    for (let i = 0; i < out.length; i++) {
      const y = line[idx];
      lp = y * 0.6 + lp * 0.4;
      line[idx] = (i < dry.length ? dry[i] : 0) + lp * 0.8;
      idx = (idx + 1) % d;
      tmp[i] += y / combs.length;
    }
  }
  for (const d of [556, 441, 341, 225]) {
    const line = new Float32Array(d); let idx = 0;
    for (let i = 0; i < tmp.length; i++) { const b = line[idx]; const x = tmp[i]; line[idx] = x + b * 0.5; tmp[i] = b - x * 0.5; idx = (idx + 1) % d; }
  }
  for (let i = 0; i < out.length; i++) out[i] += tmp[i] * wet * 3;
  return out;
}
function finish(b, peak = 0.8) {
  // gentle tape-style saturation glues layered sounds together
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * 1.4);
  let m = 0; for (const v of b) m = Math.max(m, Math.abs(v));
  const g = m ? peak / m : 1;
  // gentle fade-out tail to avoid clicks
  const fade = Math.min(b.length, N(0.02));
  for (let i = 0; i < b.length; i++) { b[i] *= g; if (i > b.length - fade) b[i] *= (b.length - i) / fade; }
  return b;
}

// ── instruments ───────────────────────────────────────────────
const chipHit = (vel = 1, pitch = 1) => {
  const p = pitch * (0.96 + rnd() * 0.08);
  const b = modal([[2900 * p, 38, 1], [4350 * p, 55, 0.7], [5900 * p, 75, 0.45], [7800 * p, 95, 0.3], [1250 * p, 60, 0.25]], 0.16, { bright: vel });
  add(b, filt(noiseBurst(0.012, 0.0003, 380), 'hp', 2500), 0, 0.35 * vel); // contact click
  return b;
};
const cardSnap = (bright = 1) => {
  const b = filt(noiseBurst(0.05, 0.0006, 85), 'bp', 3400 * bright, 0.9);
  add(b, filt(noiseBurst(0.04, 0.001, 70), 'bp', 900, 1.2), 0.002, 0.6); // card body flap
  return b;
};
const knock = () => {
  const b = modal([[115, 30, 1], [240, 45, 0.6], [520, 80, 0.3]], 0.18, { excite: 0.004 });
  add(b, filt(noiseBurst(0.03, 0.0005, 160), 'lp', 900), 0, 0.5);
  return b;
};
const marimba = (f, dur = 0.8) => tone(f, dur, { decay: 5, attack: 0.002, partials: [[1, 1], [3.9, 0.25, 14], [9.2, 0.06, 30]] });
const glass = (f, dur = 0.9) => tone(f, dur, { decay: 3.2, attack: 0.001, partials: [[1, 1], [2.0, 0.3, 6], [3.01, 0.22, 9], [4.17, 0.12, 14], [6.3, 0.05, 20]] });
const brass = (f, dur = 0.35) => {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 6);
    let v = 0; for (let h = 1; h <= 7; h++) v += Math.sin(2 * Math.PI * f * h * vib * t) / Math.pow(h, 1.1) * (h === 1 ? 1 : Math.min(1, t / (0.02 + h * 0.006)));
    b[i] = v * Math.min(1, t / 0.025) * Math.min(1, (dur - t) / 0.05) * 0.5;
  }
  return filt(b, 'lp', 3200);
};
const coinHit = (vel = 1, p = 1) => modal([[4100 * p, 18, 1], [6050 * p, 24, 0.6], [8900 * p, 34, 0.35], [11800 * p, 45, 0.15]], 0.5, { bright: vel, excite: 0.0008 });
const wood = (p = 1) => modal([[1700 * p, 120, 1], [2950 * p, 170, 0.45], [4800 * p, 260, 0.2]], 0.06, { excite: 0.0007 });
const thud = (p = 1) => { const b = modal([[90 * p, 35, 1], [170 * p, 55, 0.5]], 0.2, { excite: 0.006 }); add(b, filt(noiseBurst(0.04, 0.001, 120), 'lp', 600), 0, 0.6); return b; };
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
const bell = (f, dur = 1.4) => tone(f, dur, { decay: 2.6, attack: 0.002, partials: [[1, 1], [2.76, 0.35, 5], [5.4, 0.18, 9], [8.9, 0.08, 14]] });

const SOUNDS = {
  card() { const b = buf(0.1); add(b, cardSnap()); return finish(reverb(b, 0.08), 0.55); },
  shuffle() {
    const b = buf(1.1);
    // riffle: accelerating micro-snaps, then the bridge
    let t = 0;
    for (let k = 0; k < 34; k++) { add(b, cardSnap(0.8 + rnd() * 0.5), t, 0.35 + rnd() * 0.25); t += 0.024 - k * 0.0004; }
    const bridge = filt(noiseBurst(0.28, 0.05, 9), 'bp', 1800, 0.6);
    add(b, bridge, t + 0.05, 0.5);
    return finish(reverb(b, 0.1), 0.5);
  },
  chip() { const b = buf(0.3); add(b, chipHit(1)); add(b, chipHit(0.7, 1.03), 0.055); return finish(reverb(b, 0.12), 0.6); },
  bet() {
    const b = buf(0.55);
    add(b, filt(noiseBurst(0.18, 0.02, 18), 'bp', 2200, 0.7), 0, 0.25); // slide across felt
    let t = 0.06;
    for (let k = 0; k < 6; k++) { add(b, chipHit(0.6 + rnd() * 0.5, 0.97 + rnd() * 0.08), t); t += 0.032 + rnd() * 0.03; }
    return finish(reverb(b, 0.14), 0.68);
  },
  check() { const b = buf(0.35); add(b, knock()); add(b, knock(), 0.12, 0.85); return finish(reverb(b, 0.1, 0.8), 0.62); },
  fold() {
    const b = buf(0.35);
    const s = filt(noiseBurst(0.3, 0.04, 10), 'bp', 2600, 0.5);
    add(b, s, 0, 0.6); add(b, cardSnap(0.7), 0.2, 0.3);
    return finish(reverb(b, 0.08), 0.35);
  },
  turn() { const b = buf(1); add(b, marimba(1046.5)); add(b, marimba(1568), 0.13, 0.8); return finish(reverb(b, 0.22, 1.1), 0.45); },
  win() {
    const b = buf(1.8);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => add(b, bell(f), k * 0.085, 0.55));
    let t = 0.3;
    for (let k = 0; k < 16; k++) { add(b, chipHit(0.4 + rnd() * 0.6, 0.95 + rnd() * 0.1), t, 0.7); t += 0.03 + rnd() * 0.04; }
    return finish(reverb(b, 0.24, 1.2), 0.72);
  },
  bigwin() {
    const b = buf(2.6);
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, k) => add(b, bell(f, 1.8), k * 0.09, 0.45));
    let t = 0.35;
    for (let k = 0; k < 40; k++) { add(b, chipHit(0.3 + rnd() * 0.7, 0.9 + rnd() * 0.2), t, 0.65); t += 0.02 + rnd() * 0.035; }
    return finish(reverb(b, 0.28, 1.3), 0.78);
  },
  lose() { const b = buf(1.2); [440, 392, 329.63].forEach((f, k) => add(b, marimba(f, 0.9), k * 0.17, 0.6)); return finish(reverb(b, 0.2), 0.45); },
  allin() {
    const b = buf(1.5);
    const boom = buf(1.2);
    for (let i = 0; i < boom.length; i++) { const t = i / FS; boom[i] = Math.sin(2 * Math.PI * (48 + 30 * Math.exp(-t * 6)) * t) * Math.exp(-2.6 * t); }
    add(b, boom, 0, 1);
    add(b, filt(noiseBurst(0.45, 0.03, 7), 'bp', 1700, 0.5), 0, 0.45); // big push across felt
    let t = 0.12;
    for (let k = 0; k < 22; k++) { add(b, chipHit(0.5 + rnd() * 0.5, 0.92 + rnd() * 0.12), t, 0.55); t += 0.018 + rnd() * 0.025; }
    return finish(reverb(b, 0.2, 1.2), 0.85);
  },
  achievement() {
    const b = buf(1.8);
    [1318.5, 1568, 1975.5, 2637].forEach((f, k) => add(b, bell(f, 1.3), k * 0.07, 0.5));
    for (let k = 0; k < 10; k++) add(b, bell(2637 + rnd() * 2000, 0.4), 0.35 + k * 0.05, 0.12);
    return finish(reverb(b, 0.3, 1.3), 0.6);
  },
  click() { return finish(filt(noiseBurst(0.012, 0.0002, 600), 'bp', 2800, 1.5), 0.25); },
  select() { const b = buf(0.3); add(b, marimba(1318.5, 0.25)); add(b, marimba(1975.5, 0.25), 0.05, 0.7); return finish(reverb(b, 0.12), 0.32); },
  deal() { const b = buf(0.12); add(b, cardSnap(1.15)); return finish(b, 0.4); },
  // ── casino / feature sounds ──
  tick() { const b = buf(0.07); add(b, wood(0.95 + rnd() * 0.1)); add(b, filt(noiseBurst(0.006, 0.0002, 900), 'hp', 3000), 0, 0.3); return finish(b, 0.5); },
  spin() { // slot reels spinning up: motor whirr + ratchet
    const b = buf(1.0);
    add(b, filt(whoosh(1.0, 300, 900, 0.8, { attack: 0.15, release: 0.25 }), 'lp', 1800), 0, 0.5);
    let t = 0.02, gap = 0.07;
    while (t < 0.9) { add(b, wood(1.4 + rnd() * 0.15), t, 0.35 * Math.min(1, t * 6)); t += gap; gap = Math.max(0.028, gap * 0.9); }
    return finish(reverb(b, 0.08), 0.5);
  },
  reelstop() { const b = buf(0.25); add(b, thud(1.5), 0, 0.9); add(b, modal([[1900, 60, 1], [3100, 90, 0.5]], 0.12), 0.004, 0.5); return finish(reverb(b, 0.08), 0.6); },
  wheel() { // big wheel: flapper clicking past pegs, slowing down
    const b = buf(2.6);
    let t = 0, gap = 0.035;
    while (t < 2.4) { add(b, wood(1 + rnd() * 0.06), t, 0.5); add(b, filt(noiseBurst(0.01, 0.0005, 300), 'bp', 2400, 2), t, 0.15); t += gap; gap *= 1.07; }
    return finish(reverb(b, 0.14), 0.55);
  },
  roulette() { // ball whirring round the rim, then clattering through the frets
    const b = buf(2.8);
    const roll = buf(1.9);
    for (let i = 0; i < roll.length; i++) { const t = i / FS, rate = 9 - t * 3; roll[i] = noise() * (0.6 + 0.4 * Math.sin(2 * Math.PI * rate * t)) * Math.min(1, t / 0.1) * Math.min(1, (1.9 - t) / 0.5); }
    add(b, filt(filt(roll, 'bp', 2600, 0.7), 'hp', 900), 0, 0.5);
    let t = 1.75;
    for (let k = 0; k < 9; k++) { add(b, modal([[3600 * (0.9 + rnd() * 0.3), 70, 1], [5900, 110, 0.4]], 0.08), t, 0.55 * (1 - k * 0.07)); t += 0.05 + rnd() * 0.08 + k * 0.012; }
    add(b, thud(1.6), t, 0.3);
    return finish(reverb(b, 0.12), 0.55);
  },
  dice() { // shaken in a cup, then tumbling on felt
    const b = buf(1.0);
    for (let k = 0; k < 14; k++) add(b, modal([[2600 * (0.85 + rnd() * 0.3), 90, 1], [4300 * (0.9 + rnd() * 0.2), 130, 0.5]], 0.05), 0.01 + k * 0.025 + rnd() * 0.01, 0.35 + rnd() * 0.3);
    let t = 0.45;
    for (let k = 0; k < 6; k++) { add(b, thud(2.2 + rnd()), t, 0.5); add(b, wood(1.6 + rnd() * 0.4), t + 0.002, 0.35); t += 0.09 - k * 0.006 + rnd() * 0.03; }
    return finish(reverb(b, 0.1), 0.6);
  },
  rocket() { // ignition rumble + rising whoosh
    const b = buf(1.6);
    add(b, filt(noiseBurst(1.5, 0.05, 1.4), 'lp', 260), 0, 1.4);
    add(b, whoosh(1.4, 400, 3200, 1.4, { attack: 0.3, release: 0.6 }), 0.1, 0.55);
    add(b, sweep(70, 160, 1.4, { attack: 0.08, decay: 1.6 }), 0, 0.6);
    return finish(reverb(b, 0.12, 1.2), 0.65);
  },
  boom() { // explosion: sub thump, crackle, falling debris
    const b = buf(2.0);
    add(b, sweep(110, 32, 0.9, { attack: 0.002, decay: 3.5, curve: 0.4 }), 0, 1.3);
    add(b, filt(noiseBurst(1.6, 0.003, 3.2), 'lp', 1400), 0, 1);
    add(b, filt(noiseBurst(0.25, 0.001, 18), 'hp', 2500), 0, 0.4);
    for (let k = 0; k < 14; k++) add(b, modal([[1200 + rnd() * 3000, 60, 1]], 0.06), 0.25 + rnd() * 1.1, 0.15 * rnd());
    return finish(reverb(b, 0.22, 1.4), 0.85);
  },
  cashout() { // "ka-ching": register bell + coin cascade
    const b = buf(1.4);
    add(b, thud(2.6), 0, 0.5);
    add(b, bell(2093, 1.0), 0.05, 0.55); add(b, bell(2637, 1.1), 0.12, 0.6);
    for (let k = 0; k < 10; k++) add(b, coinHit(0.5 + rnd() * 0.5, 0.9 + rnd() * 0.25), 0.18 + k * 0.035 + rnd() * 0.02, 0.35);
    return finish(reverb(b, 0.2, 1.1), 0.7);
  },
  gem(v = 0) { // crystal ping that climbs a pentatonic ladder as you go deeper
    const f = semis(880, PENTA[Math.min(v, PENTA.length - 1)]);
    const b = buf(1.0); add(b, glass(f)); add(b, glass(f * 2, 0.4), 0.03, 0.25);
    add(b, filt(noiseBurst(0.02, 0.0005, 200), 'hp', 6000), 0, 0.2);
    return finish(reverb(b, 0.25, 1.2), 0.42);
  },
  peg(v = 0) { const f = semis(1568, [0, 2, 4, 7, 9][v % 5]); const b = buf(0.18); add(b, tone(f, 0.15, { decay: 28, attack: 0.0008, partials: [[1, 1], [2.9, 0.3, 40]] })); return finish(b, 0.3); },
  scratch() { const b = buf(0.3); const n = filt(noiseBurst(0.28, 0.01, 6), 'bp', 4200, 0.8); for (let i = 0; i < n.length; i++) n[i] *= 0.4 + 0.6 * Math.abs(Math.sin(i / FS * 2 * Math.PI * 38 + Math.sin(i / FS * 13) * 3)); add(b, n); return finish(b, 0.4); },
  coin() { const b = buf(0.7); add(b, coinHit(1)); add(b, coinHit(0.5, 1.01), 0.14, 0.5); add(b, coinHit(0.3, 1.02), 0.23, 0.3); return finish(reverb(b, 0.12), 0.45); },
  jackpot() {
    const b = buf(4.0);
    const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
    arp.forEach((f, k) => add(b, bell(f, 1.6), k * 0.07, 0.4));
    arp.forEach((f, k) => add(b, bell(f * 1.5, 1.6), 0.6 + k * 0.07, 0.3));
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => add(b, brass(f / 2, 1.1), 1.2, 0.35 / (k + 1)));
    let t = 0.3;
    for (let k = 0; k < 90; k++) { add(b, coinHit(0.3 + rnd() * 0.7, 0.85 + rnd() * 0.35), t, 0.35); t += 0.012 + rnd() * 0.035; }
    return finish(reverb(b, 0.3, 1.4), 0.8);
  },
  unlock() { // sparkly rising shimmer
    const b = buf(1.6);
    add(b, filt(whoosh(0.7, 2000, 9000, 1, { attack: 0.5, release: 0.15 }), 'hp', 1500), 0, 0.25);
    [0, 4, 7, 12, 16, 19, 24].forEach((n, k) => add(b, glass(semis(1046.5, n), 0.8), 0.25 + k * 0.045, 0.4));
    return finish(reverb(b, 0.32, 1.4), 0.55);
  },
  error() { const b = buf(0.4); add(b, marimba(196, 0.3)); add(b, marimba(185, 0.3), 0.09, 0.8); add(b, thud(1.2), 0, 0.3); return finish(reverb(b, 0.08), 0.4); },
  bugle() { // "call to the post"
    const b = buf(1.7);
    const G = 392, C = 523.25, E = 659.25, G5 = 783.99;
    [[G, 0, 0.16], [C, 0.18, 0.16], [E, 0.36, 0.16], [G5, 0.54, 0.34], [E, 0.92, 0.14], [G5, 1.08, 0.5]].forEach(([f, at, d]) => add(b, brass(f, d), at, 0.7));
    return finish(reverb(b, 0.25, 1.3), 0.55);
  },
  gallop() { // hooves on turf: da-da-dum, da-da-dum…
    const b = buf(1.5);
    for (let s = 0; s < 5; s++) [0, 0.07, 0.13, 0.2].forEach((o, k) => add(b, thud(1.6 + rnd() * 0.5), s * 0.3 + o + rnd() * 0.01, k === 3 ? 0.8 : 0.5));
    return finish(reverb(b, 0.08), 0.32);
  },
  whoosh() { return finish(whoosh(0.35, 600, 4000, 1.5, { attack: 0.12, release: 0.15 }), 0.3); },
  levelup() {
    const b = buf(2);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) => add(b, bell(f, 1.5), k * 0.06, 0.5));
    add(b, bell(2093, 1.6), 0.4, 0.4);
    return finish(reverb(b, 0.3, 1.4), 0.65);
  },
};

// how many takes to render: random round-robin keeps repeated sounds from sounding
// robotic; laddered sounds (gem, peg) are picked by step
const VARIANTS = { chip: 4, card: 3, deal: 4, click: 3, tick: 3, gem: 12, peg: 5, coin: 3, reelstop: 3, scratch: 3, check: 2 };

function wav(samples) {
  const n = samples.length;
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(FS, 24); out.writeUInt32LE(FS * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32000), 44 + i * 2);
  return out;
}

function ensureFiles() {
  try {
    fs.mkdirSync(SDIR, { recursive: true });
    for (const [name, gen] of Object.entries(SOUNDS)) {
      for (let v = 0; v < (VARIANTS[name] || 1); v++) {
        const f = path.join(SDIR, fileName(name, v));
        if (!fs.existsSync(f)) { seed = 1234567 + name.length * 977 + v * 7919; fs.writeFileSync(f, wav(gen(v))); }
      }
    }
    return true;
  } catch { return false; }
}

const fileName = (name, v) => (v ? `${name}_${v}` : name) + '.wav';

function detectPlayer() {
  const { execSync } = require('child_process');
  const has = cmd => { try { execSync(`command -v ${cmd}`, { stdio: 'ignore', shell: '/bin/sh' }); return true; } catch { return false; } };
  if (process.platform === 'darwin') return 'afplay';
  if (process.platform === 'win32') return 'powershell';
  for (const p of ['paplay', 'pw-play', 'aplay', 'ffplay']) if (has(p)) return p;
  return null;
}

function init(cfg) {
  settings = cfg;
  if (!cfg.sound || process.env.HOLDEM_REMOTE) return;
  if (ready === null) { ready = ensureFiles(); player = ready ? detectPlayer() : null; }
}

function play(name, { gain = 1, minGap = 60, step } = {}) {
  if (!settings.sound || settings.volume <= 0 || process.env.HOLDEM_REMOTE) return;
  if (ready === null) init(settings);
  if (!player || !ready) return;
  const now = Date.now();
  if (lastPlayed[name] && now - lastPlayed[name] < minGap) return;
  if (inFlight >= 8) return;
  lastPlayed[name] = now;
  const n = VARIANTS[name] || 1;
  // step picks a take (clamped, so a ladder tops out); otherwise round-robin at random
  const v = step != null ? Math.max(0, Math.min(n - 1, step | 0)) : n > 1 ? Math.floor(Math.random() * n) : 0;
  const f = path.join(SDIR, fileName(name, v));
  const vol = Math.max(0, Math.min(1, (settings.volume / 100) * gain));
  const cmds = {
    afplay: ['afplay', ['-v', vol.toFixed(2), f]],
    paplay: ['paplay', [`--volume=${Math.round(vol * 65536)}`, f]],
    'pw-play': ['pw-play', ['--volume', vol.toFixed(2), f]],
    aplay: ['aplay', ['-q', f]],
    ffplay: ['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(Math.round(vol * 100)), f]],
    powershell: ['powershell', ['-NoProfile', '-c', `(New-Object Media.SoundPlayer '${f}').PlaySync()`]],
  };
  const [cmd, args] = cmds[player];
  try {
    inFlight++;
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('exit', () => { inFlight--; });
    p.on('error', () => { inFlight--; player = null; });
  } catch { inFlight--; }
}

module.exports = { init, play, available: () => !!player || process.platform === 'darwin', names: Object.keys(SOUNDS) };
