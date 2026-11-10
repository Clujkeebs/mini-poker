'use strict';
// Procedurally synthesized sound effects, written once as WAV files and played
// through the OS audio player (afplay / paplay / aplay / PowerShell).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { DIR } = require('./config');

const RATE = 22050;
const SDIR = path.join(DIR, 'sounds', 'v2');
let settings = { sound: true, volume: 70 };
let player = null;
let inFlight = 0;
const lastPlayed = {};

function wav(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-1, Math.min(1, samples[i])) * 32000 | 0, 44 + i * 2);
  return buf;
}

// tiny DSP helpers
let seed = 12345;
const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
const len = s => Math.floor(s * RATE);
function mixInto(out, at, src, gain = 1) { const o = len(at); for (let i = 0; i < src.length && o + i < out.length; i++) out[o + i] += src[i] * gain; }
function tone(freq, dur, { decay = 8, attack = 0.002, harmonics = [1], vib = 0 } = {}) {
  const n = len(dur), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const env = Math.min(1, t / attack) * Math.exp(-decay * t);
    let v = 0;
    harmonics.forEach((h, k) => { v += Math.sin(2 * Math.PI * freq * (k + 1) * t * (1 + vib * Math.sin(t * 30))) * h; });
    out[i] = v * env;
  }
  return out;
}
function burst(dur, { decay = 60, lp = 0.5, hp = 0 } = {}) {
  const n = len(dur), out = new Float32Array(n);
  let y = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const x = noise();
    y = y + lp * (x - y);           // one-pole lowpass
    const h = y - prev * hp; prev = y; // crude highpass
    out[i] = h * Math.exp(-decay * t);
  }
  return out;
}
function buffer(dur) { return new Float32Array(len(dur)); }
function normalize(b, peak = 0.9) { let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < b.length; i++) b[i] *= peak / m; return b; }

const SOUNDS = {
  card() { const b = buffer(0.09); mixInto(b, 0, burst(0.08, { decay: 70, lp: 0.55, hp: 0.9 })); mixInto(b, 0, tone(1800, 0.03, { decay: 120 }), 0.15); return normalize(b, 0.55); },
  shuffle() { const b = buffer(0.55); for (let k = 0; k < 9; k++) mixInto(b, k * 0.05 + Math.random() * 0.01, burst(0.06, { decay: 80, lp: 0.6, hp: 0.9 }), 0.6 + Math.random() * 0.4); return normalize(b, 0.5); },
  chip() {
    const b = buffer(0.22);
    const hits = [0, 0.045, 0.085];
    hits.forEach((at, k) => { mixInto(b, at, tone(3200 + k * 410, 0.08, { decay: 70, harmonics: [1, 0.5, 0.3] }), 0.7 - k * 0.15); mixInto(b, at, burst(0.02, { decay: 300, lp: 0.9 }), 0.4); });
    return normalize(b, 0.6);
  },
  bet() {
    const b = buffer(0.42);
    for (let k = 0; k < 6; k++) { const at = k * 0.05 + Math.random() * 0.012; mixInto(b, at, tone(2900 + Math.random() * 900, 0.08, { decay: 75, harmonics: [1, 0.4, 0.25] }), 0.6); mixInto(b, at, burst(0.02, { decay: 300, lp: 0.9 }), 0.35); }
    return normalize(b, 0.65);
  },
  check() { const b = buffer(0.25); [0, 0.11].forEach(at => { mixInto(b, at, tone(170, 0.1, { decay: 45, harmonics: [1, 0.5, 0.2] })); mixInto(b, at, burst(0.03, { decay: 160, lp: 0.15 }), 0.8); }); return normalize(b, 0.8); },
  fold() { const b = buffer(0.25); const s = burst(0.25, { decay: 14, lp: 0.25 }); for (let i = 0; i < s.length; i++) s[i] *= Math.min(1, i / (RATE * 0.05)); mixInto(b, 0, s); return normalize(b, 0.35); },
  turn() { const b = buffer(0.6); mixInto(b, 0, tone(1318.5, 0.5, { decay: 6, harmonics: [1, 0.2] })); mixInto(b, 0.12, tone(1975.5, 0.45, { decay: 6, harmonics: [1, 0.2] })); return normalize(b, 0.45); },
  win() {
    const b = buffer(1.3);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => mixInto(b, k * 0.09, tone(f, 1, { decay: 3.5, harmonics: [1, 0.35, 0.15, 0.08] }), 0.5));
    for (let k = 0; k < 10; k++) mixInto(b, 0.35 + k * 0.06, tone(3000 + Math.random() * 1500, 0.08, { decay: 60 }), 0.25);
    return normalize(b, 0.7);
  },
  bigwin() {
    const b = buffer(2.0);
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) => mixInto(b, k * 0.1, tone(f, 1.4, { decay: 2.5, harmonics: [1, 0.4, 0.2, 0.1], vib: 0.002 }), 0.45));
    for (let k = 0; k < 24; k++) mixInto(b, 0.5 + k * 0.045, tone(2600 + Math.random() * 2200, 0.08, { decay: 55, harmonics: [1, 0.4] }), 0.22);
    return normalize(b, 0.75);
  },
  lose() { const b = buffer(0.9); [392, 349.23, 293.66].forEach((f, k) => mixInto(b, k * 0.16, tone(f, 0.5, { decay: 5, harmonics: [1, 0.3] }), 0.5)); return normalize(b, 0.45); },
  allin() {
    const b = buffer(1.1);
    const n = len(1.0);
    const swell = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / RATE; swell[i] = Math.sin(2 * Math.PI * (60 + t * 50) * t) * Math.min(1, t * 2) * Math.exp(-2 * t); }
    mixInto(b, 0, swell, 0.9);
    mixInto(b, 0.02, burst(0.4, { decay: 9, lp: 0.08 }), 0.9);
    mixInto(b, 0, tone(110, 0.8, { decay: 4, harmonics: [1, 0.6, 0.3] }), 0.6);
    return normalize(b, 0.85);
  },
  achievement() {
    const b = buffer(1.2);
    [987.77, 1318.5, 1567.98, 1975.53].forEach((f, k) => mixInto(b, k * 0.07, tone(f, 0.9, { decay: 4, harmonics: [1, 0.25, 0.1] }), 0.45));
    mixInto(b, 0.3, tone(2637, 0.7, { decay: 5, vib: 0.004 }), 0.3);
    return normalize(b, 0.6);
  },
  click() { return normalize(tone(1400, 0.03, { decay: 160 }), 0.3); },
  select() { const b = buffer(0.12); mixInto(b, 0, tone(880, 0.1, { decay: 30 })); mixInto(b, 0.04, tone(1320, 0.08, { decay: 35 }), 0.7); return normalize(b, 0.35); },
};

function ensureFiles() {
  try {
    fs.mkdirSync(SDIR, { recursive: true });
    for (const [name, gen] of Object.entries(SOUNDS)) {
      const f = path.join(SDIR, name + '.wav');
      if (!fs.existsSync(f)) fs.writeFileSync(f, wav(gen()));
    }
    return true;
  } catch { return false; }
}

function detectPlayer() {
  const { execSync } = require('child_process');
  const has = cmd => { try { execSync(`command -v ${cmd}`, { stdio: 'ignore', shell: '/bin/sh' }); return true; } catch { return false; } };
  if (process.platform === 'darwin') return 'afplay';
  if (process.platform === 'win32') return 'powershell';
  if (has('paplay')) return 'paplay';
  if (has('aplay')) return 'aplay';
  if (has('ffplay')) return 'ffplay';
  return null;
}

let ready = null;
function init(cfg) {
  settings = cfg;
  if (ready === null) {
    ready = ensureFiles();
    player = ready ? detectPlayer() : null;
  }
}

function play(name, { gain = 1, minGap = 60 } = {}) {
  if (!settings.sound || !player || !ready || settings.volume <= 0) return;
  const now = Date.now();
  if (lastPlayed[name] && now - lastPlayed[name] < minGap) return;
  if (inFlight >= 5) return;
  lastPlayed[name] = now;
  const f = path.join(SDIR, name + '.wav');
  const vol = Math.max(0, Math.min(1, (settings.volume / 100) * gain));
  let cmd, args;
  switch (player) {
    case 'afplay': cmd = 'afplay'; args = ['-v', vol.toFixed(2), f]; break;
    case 'paplay': cmd = 'paplay'; args = [`--volume=${Math.round(vol * 65536)}`, f]; break;
    case 'aplay': cmd = 'aplay'; args = ['-q', f]; break;
    case 'ffplay': cmd = 'ffplay'; args = ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(Math.round(vol * 100)), f]; break;
    case 'powershell': cmd = 'powershell'; args = ['-NoProfile', '-c', `(New-Object Media.SoundPlayer '${f}').PlaySync()`]; break;
    default: return;
  }
  try {
    inFlight++;
    const p = spawn(cmd, args, { stdio: 'ignore', detached: false });
    p.on('exit', () => { inFlight--; });
    p.on('error', () => { inFlight--; });
  } catch { inFlight--; }
}

module.exports = { init, play, available: () => !!player, names: Object.keys(SOUNDS) };
