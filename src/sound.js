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
const SDIR = path.join(DIR, 'sounds', 'v3');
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
  check() { const b = buf(0.35); add(b, knock()); add(b, knock(), 0.12, 0.85); return finish(reverb(b, 0.1, 0.8), 0.85); },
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
  levelup() {
    const b = buf(2);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) => add(b, bell(f, 1.5), k * 0.06, 0.5));
    add(b, bell(2093, 1.6), 0.4, 0.4);
    return finish(reverb(b, 0.3, 1.4), 0.65);
  },
};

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
      const f = path.join(SDIR, name + '.wav');
      if (!fs.existsSync(f)) { seed = 1234567 + name.length * 977; fs.writeFileSync(f, wav(gen())); }
    }
    return true;
  } catch { return false; }
}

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

function play(name, { gain = 1, minGap = 60 } = {}) {
  if (!settings.sound || settings.volume <= 0 || process.env.HOLDEM_REMOTE) return;
  if (ready === null) init(settings);
  if (!player || !ready) return;
  const now = Date.now();
  if (lastPlayed[name] && now - lastPlayed[name] < minGap) return;
  if (inFlight >= 6) return;
  lastPlayed[name] = now;
  const f = path.join(SDIR, name + '.wav');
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
