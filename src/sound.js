'use strict';
// Mini Poker audio engine v5.
// Everything is synthesized from scratch (no samples): modal resonators for chips,
// coins and wood, filtered noise for cards and felt, FM for bells and electric piano.
// Sounds are rendered in STEREO with a decorrelated room reverb and a soft limiter,
// written once to WAV files by a background child process (so the game starts
// instantly), then played through the OS audio player
// (afplay / paplay / pw-play / aplay / ffplay / PowerShell).
//
// There is also a background music system: two original, procedurally composed
// loops ("lounge" for poker and menus, "floor" for the casino) that play on repeat.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { DIR } = require('./config');

const FS = 44100;
const SDIR = path.join(DIR, 'sounds', 'v6');
let settings = { sound: true, volume: 70, music: true, musicVolume: 35 };
let player = null, inFlight = 0, rendering = null, track = null, musicProc = null, musicWanted = null;
const lastPlayed = {};

// ── tiny DSP kit (mono generators) ─────────────────────────────
let seed = 1234567;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const noise = () => rnd() * 2 - 1;
const N = s => Math.max(1, Math.floor(s * FS));
const buf = s => new Float32Array(N(s));
const semis = (f, n) => f * Math.pow(2, n / 12);
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

function biquad(type, f, q = 0.707, gainDb = 0) {
  const w = 2 * Math.PI * Math.min(f, FS * 0.45) / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'peak') { const A = Math.pow(10, gainDb / 40); b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } // band-pass
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function filt(b, type, f, q, g) { const F = biquad(type, f, q, g); for (let i = 0; i < b.length; i++) b[i] = F(b[i]); return b; }
function add(dst, src, at = 0, g = 1) { const o = Math.floor(at * FS); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] += src[i] * g; return dst; }
function env(b, attack, decay) { for (let i = 0; i < b.length; i++) { const t = i / FS; b[i] *= Math.min(1, t / Math.max(1e-4, attack)) * Math.exp(-decay * t); } return b; }
function noiseBurst(dur, attack, decay) { const b = buf(dur); for (let i = 0; i < b.length; i++) b[i] = noise(); return env(b, attack, decay); }

// Modal resonator bank excited by a short impulse: hard objects (chips, coins, wood).
function modal(modes, dur, { excite = 0.0015, bright = 1 } = {}) {
  const b = buf(dur);
  const ex = N(excite);
  const exc = new Float32Array(ex);
  for (let i = 0; i < ex; i++) exc[i] = noise() * (1 - i / ex) * bright;
  for (const [f, decay, amp] of modes) {
    if (f >= FS * 0.45) continue;
    const r = Math.exp(-decay / FS), w = 2 * Math.PI * f / FS;
    const a1 = 2 * r * Math.cos(w), a2 = -r * r;
    let y1 = 0, y2 = 0;
    for (let i = 0; i < b.length; i++) {
      const y = a1 * y1 + a2 * y2 + (i < ex ? exc[i] : 0);
      y2 = y1; y1 = y;
      b[i] += y * amp * 0.02;
    }
  }
  return b;
}
function tone(f, dur, { decay = 4, attack = 0.004, partials = [[1, 1]], detune = 0 } = {}) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS; let v = 0;
    for (const [m, a, dk] of partials) v += Math.sin(2 * Math.PI * f * m * (1 + detune) * t) * a * Math.exp(-(dk || decay) * m * 0.35 * t);
    b[i] = v * Math.min(1, t / attack) * Math.exp(-decay * t);
  }
  return b;
}
function sweep(f0, f1, dur, { decay = 0, attack = 0.01, curve = 1 } = {}) {
  const b = buf(dur); let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, k = Math.pow(t / dur, curve), f = f0 + (f1 - f0) * k;
    ph += 2 * Math.PI * f / FS;
    b[i] = Math.sin(ph) * Math.min(1, t / attack) * Math.exp(-decay * t);
  }
  return b;
}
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

// ── stereo bus ────────────────────────────────────────────────
// A stereo buffer is { L, R }. put() places a mono layer with equal-power panning
// (-1 = hard left, +1 = hard right) and an optional tiny inter-channel delay
// (Haas effect) that makes things feel physically placed on the table.
const stereo = s => ({ L: buf(s), R: buf(s) });
function put(st, mono, at = 0, g = 1, pan = 0) {
  const a = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4;
  const gl = Math.cos(a) * g * 1.414, gr = Math.sin(a) * g * 1.414;
  const haas = pan * 0.0006; // up to 0.6 ms
  add(st.L, mono, at + Math.max(0, haas), gl);
  add(st.R, mono, at + Math.max(0, -haas), gr);
  return st;
}
// Freeverb-style room, rendered per channel with offset delay lines (the classic
// "stereo spread"), plus a short pre-delay so the dry hit stays crisp.
function reverb1(dry, len, wet, size, spread, damp) {
  const out = new Float32Array(len);
  const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map(d => Math.floor((d + spread) * size));
  const pre = N(0.012);
  for (const d of combs) {
    const line = new Float32Array(d); let idx = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const y = line[idx];
      lp = y * (1 - damp) + lp * damp;
      const x = i - pre >= 0 && i - pre < dry.length ? dry[i - pre] : 0;
      line[idx] = x + lp * 0.82;
      idx = (idx + 1) % d;
      out[i] += y / combs.length;
    }
  }
  for (const d of [556, 441, 341, 225].map(x => x + Math.floor(spread / 2))) {
    const line = new Float32Array(d); let idx = 0;
    for (let i = 0; i < len; i++) { const b = line[idx]; const x = out[i]; line[idx] = x + b * 0.5; out[i] = b - x * 0.5; idx = (idx + 1) % d; }
  }
  const res = new Float32Array(len);
  res.set(dry.subarray(0, Math.min(dry.length, len)));
  for (let i = 0; i < len; i++) res[i] += out[i] * wet * 3;
  return res;
}
function reverb(st, wet = 0.16, size = 1, tail = 0.7, damp = 0.4) {
  const len = st.L.length + N(tail);
  return { L: reverb1(st.L, len, wet, size, 0, damp), R: reverb1(st.R, len, wet, size, 23, damp) };
}
// Soft-knee limiter + normalise + click-free fade. Much more transparent than the old
// tanh saturation: transients survive, so chips actually "click".
function master(st, peak = 0.8, { fadeIn = 0.0015, fadeOut = 0.03 } = {}) {
  const { L, R } = st, n = L.length;
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const pre = m ? 1.25 / m : 1;
  const knee = x => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); };
  let m2 = 0;
  for (let i = 0; i < n; i++) { L[i] = knee(L[i] * pre); R[i] = knee(R[i] * pre); m2 = Math.max(m2, Math.abs(L[i]), Math.abs(R[i])); }
  // trim trailing silence FIRST, then fade the real end of the sound. (Fading the buffer's end and
  // trimming after left a hard cut wherever a sound stopped before its buffer did: a click.)
  const g = m2 ? peak / m2 : 1, quiet = 1e-4 / (g || 1);
  let end = n; while (end > N(0.05) && Math.abs(L[end - 1]) < quiet && Math.abs(R[end - 1]) < quiet) end--;
  const fade = Math.min(end, N(fadeOut)), fin = Math.max(1, Math.min(end, N(fadeIn)));
  // raised-cosine edges: no click at the start, the end, or where a loop restarts
  const ease = x => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
  for (let i = 0; i < end; i++) { const f = (i < fin ? ease(i / fin) : 1) * (i > end - fade ? ease((end - i) / fade) : 1); L[i] *= g * f; R[i] *= g * f; }
  return { L: L.subarray(0, end), R: R.subarray(0, end) };
}

// ── instruments ───────────────────────────────────────────────
// Clay/composite casino chip: a bright edge "clack" over a mid body ring, with the
// felt soaking up the low end. vel scales brightness, pitch nudges the chip size.
const chipHit = (vel = 1, pitch = 1) => {
  const p = pitch * (0.95 + rnd() * 0.1);
  const b = modal([[1850 * p, 70, 0.6], [3150 * p, 48, 1], [4700 * p, 62, 0.75], [6400 * p, 85, 0.45], [8600 * p, 110, 0.25], [980 * p, 90, 0.2]], 0.14, { bright: vel, excite: 0.0009 });
  add(b, filt(noiseBurst(0.008, 0.0002, 520), 'hp', 3500), 0, 0.45 * vel); // contact tick
  return filt(b, 'peak', 3300, 1.2, 3);
};
// a short stack of chips settling: 2–4 hits close together
const chipStack = (n = 3, vel = 1) => { const b = buf(0.3); let t = 0; for (let k = 0; k < n; k++) { add(b, chipHit(vel * (1 - k * 0.15), 1 + rnd() * 0.04), t); t += 0.018 + rnd() * 0.02; } return b; };
// Card: a crisp paper snap with a soft low flap of air
const cardSnap = (bright = 1) => {
  const b = filt(filt(noiseBurst(0.045, 0.0004, 95), 'bp', 3800 * bright, 0.8), 'peak', 6500, 1, 4);
  add(b, filt(noiseBurst(0.05, 0.002, 55), 'bp', 700, 1.0), 0.003, 0.7);
  return b;
};
// card sliding across felt
const cardSlide = (dur = 0.12) => { const b = filt(noiseBurst(dur, dur * 0.4, 4 / dur), 'bp', 2400, 0.6); return filt(b, 'hp', 900); };
const knock = (p = 1) => {
  const b = modal([[110 * p, 28, 1], [235 * p, 42, 0.6], [510 * p, 75, 0.35], [890 * p, 110, 0.15]], 0.2, { excite: 0.004 });
  add(b, filt(noiseBurst(0.025, 0.0004, 170), 'lp', 1100), 0, 0.55);
  return b;
};
// FM electric piano (Rhodes-ish): bell-like attack, warm sustain
function epiano(f, dur, vel = 1) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS;
    const I = (1.6 * vel) * Math.exp(-t * 3.5) + 0.25;
    const mod = Math.sin(2 * Math.PI * f * t) * I;
    const tine = Math.sin(2 * Math.PI * f * 14 * t) * 0.06 * vel * Math.exp(-t * 28);
    b[i] = (Math.sin(2 * Math.PI * f * t + mod) + tine) * Math.min(1, t / 0.003) * Math.exp(-t * (1.4 + f / 900)) * Math.min(1, (dur - t) / 0.08);
  }
  return b;
}
const marimba = (f, dur = 0.8) => tone(f, dur, { decay: 5, attack: 0.002, partials: [[1, 1], [3.9, 0.25, 14], [9.2, 0.06, 30]] });
const glass = (f, dur = 0.9) => tone(f, dur, { decay: 3.2, attack: 0.001, partials: [[1, 1], [2.0, 0.3, 6], [3.01, 0.22, 9], [4.17, 0.12, 14], [6.3, 0.05, 20]] });
const bell = (f, dur = 1.4) => tone(f, dur, { decay: 2.6, attack: 0.002, partials: [[1, 1], [2.76, 0.35, 5], [5.4, 0.18, 9], [8.9, 0.08, 14]] });
const brass = (f, dur = 0.35, bright = 1) => {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, vib = 1 + 0.005 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 4);
    let v = 0; for (let h = 1; h <= 9; h++) v += Math.sin(2 * Math.PI * f * h * vib * t) / Math.pow(h, 1.25 - 0.2 * bright) * (h === 1 ? 1 : Math.min(1, t / (0.015 + h * 0.007)));
    b[i] = v * Math.min(1, t / 0.02) * Math.min(1, (dur - t) / 0.06) * 0.45;
  }
  return filt(b, 'lp', 2600 + 1600 * bright);
};
// saw-ish synth pad (detuned)
function pad(f, dur, { attack = 0.3, release = 0.4 } = {}) {
  const b = buf(dur);
  const det = [0.996, 1, 1.004];
  for (let i = 0; i < b.length; i++) {
    const t = i / FS; let v = 0;
    for (const d of det) for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * d * h * t) / h;
    b[i] = v * 0.12 * Math.min(1, t / attack) * Math.min(1, (dur - t) / release);
  }
  return filt(b, 'lp', 1800);
}
const coinHit = (vel = 1, p = 1) => modal([[4100 * p, 16, 1], [6050 * p, 22, 0.6], [8900 * p, 32, 0.35], [11800 * p, 44, 0.15], [2300 * p, 30, 0.2]], 0.55, { bright: vel, excite: 0.0007 });
const wood = (p = 1) => modal([[1700 * p, 120, 1], [2950 * p, 170, 0.45], [4800 * p, 260, 0.2]], 0.06, { excite: 0.0007 });
const thud = (p = 1) => { const b = modal([[90 * p, 35, 1], [170 * p, 55, 0.5]], 0.22, { excite: 0.006 }); add(b, filt(noiseBurst(0.04, 0.001, 120), 'lp', 600), 0, 0.6); return b; };
const sub = (f0, f1, dur) => sweep(f0, f1, dur, { attack: 0.003, decay: 4, curve: 0.5 });
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
const sp = () => (rnd() - 0.5) * 0.6; // random pan for scattered things (chips, coins)

// Each sound returns a finished stereo buffer.
const SOUNDS = {
  card() { const s = stereo(0.12); put(s, cardSnap(), 0, 1, sp()); return master(reverb(s, 0.07, 0.8, 0.3), 0.55); },
  deal() { const s = stereo(0.2); put(s, cardSlide(0.08), 0, 0.6, -0.3); put(s, cardSnap(1.1), 0.07, 1, 0.2 + sp() * 0.5); return master(reverb(s, 0.06, 0.8, 0.3), 0.45); },
  flop() { // three cards fanned out and flipped, left to right
    const s = stereo(0.6);
    put(s, cardSlide(0.18), 0, 0.5, 0);
    [-0.5, 0, 0.5].forEach((p, k) => put(s, cardSnap(1 + k * 0.05), 0.12 + k * 0.09, 0.9, p));
    return master(reverb(s, 0.1, 1, 0.4), 0.55);
  },
  shuffle() {
    const s = stereo(1.3);
    let t = 0;
    // riffle: the two halves interleave, so snaps alternate between left and right hands
    for (let k = 0; k < 40; k++) { put(s, cardSnap(0.75 + rnd() * 0.5), t, 0.3 + rnd() * 0.25, (k % 2 ? 0.45 : -0.45) * (1 - k / 50)); t += 0.022 - k * 0.00025; }
    put(s, filt(noiseBurst(0.3, 0.06, 8), 'bp', 1700, 0.6), t + 0.05, 0.55, 0); // bridge
    put(s, knock(2.2), t + 0.38, 0.35, 0); // squared on the table
    return master(reverb(s, 0.1, 0.9, 0.4), 0.5);
  },
  chip() { const s = stereo(0.3); const p = sp(); put(s, chipHit(1), 0, 1, p); put(s, chipHit(0.65, 1.03), 0.05, 1, p + 0.1); return master(reverb(s, 0.1, 0.8, 0.35), 0.6); },
  bet() {
    const s = stereo(0.6);
    put(s, filt(noiseBurst(0.16, 0.02, 20), 'bp', 2000, 0.7), 0, 0.3, -0.2); // slide across felt
    let t = 0.07;
    for (let k = 0; k < 5; k++) { put(s, chipHit(0.6 + rnd() * 0.5, 0.97 + rnd() * 0.08), t, 1, sp() * 0.6); t += 0.028 + rnd() * 0.028; }
    return master(reverb(s, 0.12, 0.9, 0.4), 0.66);
  },
  raise() { // a bigger, more confident push: two stacks dropped in
    const s = stereo(0.75);
    put(s, filt(noiseBurst(0.22, 0.03, 14), 'bp', 1800, 0.6), 0, 0.35, 0);
    put(s, knock(1.6), 0.02, 0.25, 0);
    put(s, chipStack(4, 1), 0.09, 1, -0.25);
    put(s, chipStack(4, 0.9), 0.24, 1, 0.25);
    return master(reverb(s, 0.13, 1, 0.45), 0.72);
  },
  check() { const s = stereo(0.38); put(s, knock(), 0, 1, -0.1); put(s, knock(1.04), 0.11, 0.85, 0.1); return master(reverb(s, 0.09, 0.8, 0.3), 0.62); },
  fold() {
    const s = stereo(0.45);
    put(s, cardSlide(0.25), 0, 0.8, -0.2);
    put(s, cardSnap(0.6), 0.22, 0.35, 0.2);
    return master(reverb(s, 0.08, 0.8, 0.3), 0.36);
  },
  turn() { // "your move": soft two-note Rhodes chime
    const s = stereo(1.2);
    put(s, epiano(midi(84), 1, 0.8), 0, 0.8, -0.25);
    put(s, epiano(midi(91), 1, 0.7), 0.12, 0.7, 0.25);
    return master(reverb(s, 0.22, 1.1, 0.6), 0.45);
  },
  timer() { // time is running out: urgent double tick
    const s = stereo(0.35);
    put(s, wood(1.5), 0, 1, -0.2); put(s, wood(1.25), 0.14, 0.9, 0.2);
    put(s, tone(1760, 0.12, { decay: 30, partials: [[1, 1], [2, 0.3]] }), 0, 0.25, 0);
    return master(reverb(s, 0.08, 0.7, 0.2), 0.5);
  },
  win() {
    const s = stereo(2);
    [72, 76, 79, 84].forEach((n, k) => put(s, epiano(midi(n), 1.4, 0.9), k * 0.08, 0.55, -0.4 + k * 0.27));
    put(s, bell(midi(96), 1.2), 0.32, 0.18, 0.3);
    let t = 0.35;
    for (let k = 0; k < 18; k++) { put(s, chipHit(0.4 + rnd() * 0.6, 0.95 + rnd() * 0.1), t, 0.7, sp()); t += 0.025 + rnd() * 0.035; }
    return master(reverb(s, 0.22, 1.2, 0.8), 0.72);
  },
  bigwin() {
    const s = stereo(3);
    [67, 72, 76, 79, 84, 88, 91].forEach((n, k) => put(s, bell(midi(n), 1.8), k * 0.085, 0.42, -0.6 + k * 0.2));
    [60, 64, 67, 72].forEach((n, k) => put(s, brass(midi(n), 1.2, 0.8), 0.62, 0.3, -0.3 + k * 0.2));
    put(s, sub(90, 45, 0.6), 0.6, 0.6, 0);
    let t = 0.35;
    for (let k = 0; k < 45; k++) { put(s, chipHit(0.3 + rnd() * 0.7, 0.9 + rnd() * 0.2), t, 0.6, sp() * 1.4); t += 0.02 + rnd() * 0.03; }
    return master(reverb(s, 0.26, 1.3, 1), 0.78);
  },
  megawin() { // spin & go jackpot / champion: a full fanfare
    const s = stereo(4.6);
    const fan = [[67, 0, 0.18], [72, 0.2, 0.18], [76, 0.4, 0.18], [79, 0.6, 0.5], [76, 1.15, 0.16], [79, 1.33, 1.2]];
    fan.forEach(([n, at, d]) => { put(s, brass(midi(n), d + 0.05, 1), at, 0.55, -0.15); put(s, brass(midi(n - 12), d + 0.05, 0.6), at, 0.35, 0.15); });
    [60, 64, 67, 72, 76].forEach((n, k) => put(s, pad(midi(n), 2.6), 1.33, 0.22, -0.5 + k * 0.25));
    put(s, sub(70, 38, 1.2), 1.33, 0.9, 0);
    put(s, filt(noiseBurst(1.8, 0.002, 2.2), 'hp', 5000), 1.33, 0.25, 0); // crash cymbal
    let t = 1.4;
    for (let k = 0; k < 110; k++) { put(s, coinHit(0.3 + rnd() * 0.7, 0.85 + rnd() * 0.35), t, 0.28, sp() * 1.6); t += 0.01 + rnd() * 0.025; }
    return master(reverb(s, 0.3, 1.4, 1.4), 0.82);
  },
  lose() { const s = stereo(1.4); [69, 67, 64, 62].forEach((n, k) => put(s, epiano(midi(n - 12), 1, 0.7), k * 0.18, 0.6, 0.3 - k * 0.2)); return master(reverb(s, 0.2, 1, 0.6), 0.45); },
  bust() { // knocked out: low descending brass "wah-wah"
    const s = stereo(1.8);
    [[55, 0, 0.3], [54, 0.32, 0.3], [53, 0.64, 0.3], [52, 0.96, 0.75]].forEach(([n, at, d]) => put(s, brass(midi(n), d, 0.4), at, 0.6, 0));
    put(s, thud(0.8), 0.96, 0.4, 0);
    return master(reverb(s, 0.2, 1.1, 0.6), 0.5);
  },
  allin() {
    const s = stereo(1.8);
    const boom = buf(1.4);
    for (let i = 0; i < boom.length; i++) { const t = i / FS; boom[i] = Math.sin(2 * Math.PI * (44 + 34 * Math.exp(-t * 6)) * t) * Math.exp(-2.2 * t); }
    put(s, boom, 0, 1.1, 0);
    put(s, whoosh(0.5, 300, 2400, 0.9, { attack: 0.05, release: 0.3 }), 0, 0.35, 0);
    put(s, filt(noiseBurst(0.5, 0.03, 6), 'bp', 1600, 0.5), 0, 0.45, 0);
    let t = 0.1;
    for (let k = 0; k < 26; k++) { put(s, chipHit(0.5 + rnd() * 0.5, 0.92 + rnd() * 0.12), t, 0.55, sp() * 1.5); t += 0.015 + rnd() * 0.022; }
    return master(reverb(s, 0.2, 1.2, 0.8), 0.85);
  },
  achievement() {
    const s = stereo(2);
    [88, 91, 95, 100].forEach((n, k) => put(s, bell(midi(n), 1.3), k * 0.07, 0.5, -0.45 + k * 0.3));
    for (let k = 0; k < 12; k++) put(s, bell(2637 + rnd() * 2400, 0.4), 0.35 + k * 0.045, 0.1, sp() * 1.6);
    return master(reverb(s, 0.3, 1.3, 1), 0.6);
  },
  // UI: a soft, tactile tick (not a noise burst)
  click() { const s = stereo(0.05); put(s, modal([[2400 * (0.97 + rnd() * 0.06), 260, 1], [5200, 400, 0.3]], 0.04, { excite: 0.0004 }), 0, 1, 0); return master(s, 0.22); },
  select() { const s = stereo(0.35); put(s, epiano(midi(88), 0.3, 0.6), 0, 0.8, -0.15); put(s, epiano(midi(95), 0.3, 0.5), 0.045, 0.6, 0.15); return master(reverb(s, 0.12, 0.8, 0.3), 0.3); },
  back() { const s = stereo(0.3); put(s, epiano(midi(83), 0.25, 0.5), 0, 0.8, 0.15); put(s, epiano(midi(76), 0.25, 0.5), 0.045, 0.6, -0.15); return master(reverb(s, 0.1, 0.8, 0.3), 0.26); },
  notify() { const s = stereo(1); put(s, glass(midi(86), 0.8), 0, 0.6, -0.2); put(s, glass(midi(93), 0.8), 0.09, 0.5, 0.2); return master(reverb(s, 0.25, 1.1, 0.6), 0.4); },
  // ── casino / feature sounds ──
  tick() { const s = stereo(0.07); put(s, wood(0.95 + rnd() * 0.1), 0, 1, sp()); put(s, filt(noiseBurst(0.006, 0.0002, 900), 'hp', 3000), 0, 0.3, 0); return master(s, 0.5); },
  spin() {
    const s = stereo(1.0);
    put(s, filt(whoosh(1.0, 300, 900, 0.8, { attack: 0.15, release: 0.25 }), 'lp', 1800), 0, 0.45, 0);
    let t = 0.02, gap = 0.07, k = 0;
    while (t < 0.9) { put(s, wood(1.4 + rnd() * 0.15), t, 0.35 * Math.min(1, t * 6), [-0.5, 0, 0.5][k++ % 3]); t += gap; gap = Math.max(0.028, gap * 0.9); }
    return master(reverb(s, 0.08, 0.8, 0.3), 0.5);
  },
  reelstop() { const s = stereo(0.25); const p = sp() * 1.4; put(s, thud(1.5), 0, 0.9, p); put(s, modal([[1900, 60, 1], [3100, 90, 0.5]], 0.12), 0.004, 0.5, p); return master(reverb(s, 0.08, 0.8, 0.25), 0.6); },
  wheel() {
    const s = stereo(2.7);
    let t = 0, gap = 0.035, k = 0;
    while (t < 2.4) { const p = Math.sin(k++ * 0.5) * 0.5; put(s, wood(1 + rnd() * 0.06), t, 0.5, p); put(s, filt(noiseBurst(0.01, 0.0005, 300), 'bp', 2400, 2), t, 0.15, p); t += gap; gap *= 1.07; }
    return master(reverb(s, 0.14, 1, 0.5), 0.55);
  },
  roulette() { // ball circles the rim (pans round), then clatters through the frets
    const s = stereo(3);
    const roll = buf(1.9), panL = buf(1.9), panR = buf(1.9);
    for (let i = 0; i < roll.length; i++) { const t = i / FS, rate = 9 - t * 3; roll[i] = noise() * (0.6 + 0.4 * Math.sin(2 * Math.PI * rate * t)) * Math.min(1, t / 0.1) * Math.min(1, (1.9 - t) / 0.5); }
    filt(filt(roll, 'bp', 2600, 0.7), 'hp', 900);
    for (let i = 0; i < roll.length; i++) { const t = i / FS, a = (Math.sin(2 * Math.PI * (1.6 - t * 0.4) * t) + 1) * Math.PI / 4; panL[i] = roll[i] * Math.cos(a); panR[i] = roll[i] * Math.sin(a); }
    add(s.L, panL, 0, 0.6); add(s.R, panR, 0, 0.6);
    let t = 1.75;
    for (let k = 0; k < 9; k++) { put(s, modal([[3600 * (0.9 + rnd() * 0.3), 70, 1], [5900, 110, 0.4]], 0.08), t, 0.55 * (1 - k * 0.07), sp()); t += 0.05 + rnd() * 0.08 + k * 0.012; }
    put(s, thud(1.6), t, 0.3, 0);
    return master(reverb(s, 0.12, 1, 0.5), 0.55);
  },
  dice() {
    const s = stereo(1.0);
    for (let k = 0; k < 14; k++) put(s, modal([[2600 * (0.85 + rnd() * 0.3), 90, 1], [4300 * (0.9 + rnd() * 0.2), 130, 0.5]], 0.05), 0.01 + k * 0.025 + rnd() * 0.01, 0.35 + rnd() * 0.3, -0.3 + sp() * 0.3);
    let t = 0.45;
    for (let k = 0; k < 6; k++) { const p = -0.2 + k * 0.12; put(s, thud(2.2 + rnd()), t, 0.5, p); put(s, wood(1.6 + rnd() * 0.4), t + 0.002, 0.35, p); t += 0.09 - k * 0.006 + rnd() * 0.03; }
    return master(reverb(s, 0.1, 0.9, 0.35), 0.6);
  },
  rocket() {
    const s = stereo(1.7);
    put(s, filt(noiseBurst(1.5, 0.05, 1.4), 'lp', 260), 0, 1.4, 0);
    put(s, whoosh(1.4, 400, 3200, 1.4, { attack: 0.3, release: 0.6 }), 0.1, 0.4, -0.3);
    put(s, whoosh(1.4, 420, 3400, 1.4, { attack: 0.3, release: 0.6 }), 0.1, 0.4, 0.3);
    put(s, sweep(70, 160, 1.4, { attack: 0.08, decay: 1.6 }), 0, 0.6, 0);
    return master(reverb(s, 0.12, 1.2, 0.6), 0.65);
  },
  boom() {
    const s = stereo(2.2);
    put(s, sweep(110, 30, 0.9, { attack: 0.002, decay: 3.5, curve: 0.4 }), 0, 1.3, 0);
    put(s, filt(noiseBurst(1.6, 0.003, 3.2), 'lp', 1400), 0, 0.7, -0.3);
    put(s, filt(noiseBurst(1.6, 0.003, 3.0), 'lp', 1300), 0.01, 0.7, 0.3);
    put(s, filt(noiseBurst(0.25, 0.001, 18), 'hp', 2500), 0, 0.4, 0);
    for (let k = 0; k < 16; k++) put(s, modal([[1200 + rnd() * 3000, 60, 1]], 0.06), 0.25 + rnd() * 1.1, 0.15 * rnd(), sp() * 1.6);
    return master(reverb(s, 0.22, 1.4, 1), 0.85);
  },
  cashout() {
    const s = stereo(1.5);
    put(s, thud(2.6), 0, 0.5, 0);
    put(s, bell(2093, 1.0), 0.05, 0.55, -0.2); put(s, bell(2637, 1.1), 0.12, 0.6, 0.2);
    for (let k = 0; k < 12; k++) put(s, coinHit(0.5 + rnd() * 0.5, 0.9 + rnd() * 0.25), 0.18 + k * 0.032 + rnd() * 0.02, 0.33, sp() * 1.4);
    return master(reverb(s, 0.2, 1.1, 0.6), 0.7);
  },
  gem(v = 0) {
    const f = semis(880, PENTA[Math.min(v, PENTA.length - 1)]);
    const s = stereo(1.0); const p = -0.5 + (v / 11);
    put(s, glass(f), 0, 1, p); put(s, glass(f * 2, 0.4), 0.03, 0.25, -p);
    put(s, filt(noiseBurst(0.02, 0.0005, 200), 'hp', 6000), 0, 0.2, 0);
    return master(reverb(s, 0.25, 1.2, 0.6), 0.42);
  },
  peg(v = 0) { const f = semis(1568, [0, 2, 4, 7, 9][v % 5]); const s = stereo(0.18); put(s, tone(f, 0.15, { decay: 28, attack: 0.0008, partials: [[1, 1], [2.9, 0.3, 40]] }), 0, 1, [-0.6, -0.3, 0, 0.3, 0.6][v % 5]); return master(s, 0.3); },
  scratch() { const s = stereo(0.3); const n = filt(noiseBurst(0.28, 0.01, 6), 'bp', 4200, 0.8); for (let i = 0; i < n.length; i++) n[i] *= 0.4 + 0.6 * Math.abs(Math.sin(i / FS * 2 * Math.PI * 38 + Math.sin(i / FS * 13) * 3)); put(s, n, 0, 1, sp()); return master(s, 0.4); },
  coin() { const s = stereo(0.75); const p = sp(); put(s, coinHit(1), 0, 1, p); put(s, coinHit(0.5, 1.01), 0.14, 0.5, p); put(s, coinHit(0.3, 1.02), 0.23, 0.3, p); return master(reverb(s, 0.12, 1, 0.4), 0.45); },
  jackpot() {
    const s = stereo(4.2);
    const arp = [72, 76, 79, 84, 88, 91, 96];
    arp.forEach((n, k) => put(s, bell(midi(n), 1.6), k * 0.07, 0.4, -0.6 + k * 0.2));
    arp.forEach((n, k) => put(s, bell(midi(n + 7), 1.6), 0.6 + k * 0.07, 0.3, 0.6 - k * 0.2));
    [60, 64, 67, 72].forEach((n, k) => put(s, brass(midi(n - 12), 1.1), 1.2, 0.35 / (k + 1), 0));
    let t = 0.3;
    for (let k = 0; k < 95; k++) { put(s, coinHit(0.3 + rnd() * 0.7, 0.85 + rnd() * 0.35), t, 0.33, sp() * 1.6); t += 0.012 + rnd() * 0.033; }
    return master(reverb(s, 0.3, 1.4, 1.2), 0.8);
  },
  unlock() {
    const s = stereo(1.7);
    put(s, filt(whoosh(0.7, 2000, 9000, 1, { attack: 0.5, release: 0.15 }), 'hp', 1500), 0, 0.25, 0);
    [0, 4, 7, 12, 16, 19, 24].forEach((n, k) => put(s, glass(semis(1046.5, n), 0.8), 0.25 + k * 0.045, 0.4, -0.6 + k * 0.2));
    return master(reverb(s, 0.32, 1.4, 1), 0.55);
  },
  error() { const s = stereo(0.45); put(s, epiano(midi(55), 0.35, 0.6), 0, 0.8, 0); put(s, epiano(midi(54), 0.35, 0.6), 0.09, 0.7, 0); put(s, thud(1.2), 0, 0.3, 0); return master(reverb(s, 0.08, 0.8, 0.3), 0.4); },
  bugle() {
    const s = stereo(1.8);
    const G = 392, C = 523.25, E = 659.25, G5 = 783.99;
    [[G, 0, 0.16], [C, 0.18, 0.16], [E, 0.36, 0.16], [G5, 0.54, 0.34], [E, 0.92, 0.14], [G5, 1.08, 0.5]].forEach(([f, at, d]) => put(s, brass(f, d, 1), at, 0.7, -0.2));
    return master(reverb(s, 0.28, 1.4, 0.8), 0.55);
  },
  gallop() {
    const s = stereo(1.5);
    for (let k = 0; k < 5; k++) [0, 0.07, 0.13, 0.2].forEach((o, j) => put(s, thud(1.6 + rnd() * 0.5), k * 0.3 + o + rnd() * 0.01, j === 3 ? 0.8 : 0.5, -0.7 + k * 0.35));
    return master(reverb(s, 0.08, 1, 0.3), 0.32);
  },
  whoosh() { const s = stereo(0.5); const w = filt(whoosh(0.45, 250, 1800, 0.9, { attack: 0.18, release: 0.25 }), 'lp', 2500); put(s, w, 0, 0.6, -0.5); put(s, w, 0.03, 0.6, 0.5); return master(s, 0.18, { fadeIn: 0.02, fadeOut: 0.08 }); },
  levelup() {
    const s = stereo(2.2);
    [72, 76, 79, 84, 88].forEach((n, k) => put(s, bell(midi(n), 1.5), k * 0.06, 0.5, -0.5 + k * 0.25));
    put(s, bell(midi(96), 1.6), 0.4, 0.4, 0);
    [60, 67, 72].forEach(n => put(s, pad(midi(n), 1.6, { attack: 0.05, release: 0.8 }), 0.3, 0.2, 0));
    return master(reverb(s, 0.3, 1.4, 1), 0.65);
  },
};

// how many takes to render: random round-robin keeps repeated sounds natural;
// laddered sounds (gem, peg) are picked by step
const VARIANTS = { chip: 5, card: 4, deal: 5, click: 3, tick: 3, gem: 12, peg: 5, coin: 3, reelstop: 3, scratch: 3, check: 3, bet: 3, fold: 2 };

// ── background music ──────────────────────────────────────────
// Original procedurally composed songs, 32 bars each with sections (intro, groove,
// melody, breakdown) so the loop doesn't feel like a 20-second repeat.
//   lounge: jazzy walking bass, Rhodes, brushes, vibraphone melody (menus, poker)
//   floor:  four-on-the-floor house with pads, arp and a hooky lead (casino floor)
//   lofi:   swung boom-bap, dusty keys, vinyl crackle (Academy)
//   neon:   driving synthwave with gated pads and a saw lead (hidden casinos, tournaments)
const MUSIC_BARS = 32;
// a melody that follows the chords: phrase A, answer B, then A again with a twist
function melody(chordAt, bars, beatsPerBar, { density = 0.6, range = [67, 84], scale = [0, 2, 3, 5, 7, 9, 10] } = {}) {
  const ev = [], phrase = [];
  const rhythms = [[0, 1.5, 2, 3], [0, 0.5, 1, 2.5], [0, 2, 2.5, 3.5], [0.5, 1, 1.5, 3], [0, 1, 2, 3], [0, 3]];
  let last = Math.round((range[0] + range[1]) / 2);
  const near = (target, pool) => pool.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  for (let b = 0; b < bars; b++) {
    const half = Math.floor(bars / 2);
    if (b >= half && b < half + 4 && phrase[b - half]) { for (const e of phrase[b - half]) ev.push({ ...e, at: e.at + half * beatsPerBar, n: e.n + (b === half + 3 ? 2 : 0) }); continue; }
    const [root, voicing] = chordAt(b);
    const tones = [];
    for (let o = -24; o <= 24; o += 12) for (const v of voicing) { const n = v + o; if (n >= range[0] && n <= range[1]) tones.push(n); }
    const passing = []; for (let o = 36; o <= 96; o += 12) for (const s of scale) { const n = (root % 12) + o + s; if (n >= range[0] && n <= range[1]) passing.push(n); }
    if (rnd() > density && b % 4 !== 0) { phrase.push([]); continue; }
    const r = rhythms[Math.floor(rnd() * rhythms.length)], bar = [];
    r.forEach((pos, k) => {
      const strong = pos % 1 === 0;
      const target = last + Math.round((rnd() - 0.5) * 7);
      const n = near(target, strong || !passing.length ? tones : passing);
      const d = (r[k + 1] != null ? r[k + 1] : beatsPerBar) - pos;
      last = n; bar.push({ at: b * beatsPerBar + pos, n, d: Math.max(0.4, d) });
    });
    phrase.push(bar.map(e => ({ ...e, at: e.at - b * beatsPerBar + (b % 4) * beatsPerBar })));
    ev.push(...bar);
  }
  return ev;
}
function lead(f, dur, { bright = 1 } = {}) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS, vib = 1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t * 2.5);
    let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * f * vib * h * t + h) / h * (h % 2 ? 1 : 0.6);
    b[i] = v * 0.4 * Math.min(1, t / 0.01) * Math.min(1, (dur - t) / 0.08) * (0.75 + 0.25 * Math.exp(-t * 3));
  }
  return filt(b, 'lp', 2200 + 2200 * bright);
}
function snare(v = 1) { const b = buf(0.3); add(b, filt(noiseBurst(0.28, 0.001, 18), 'bp', 2200, 0.6), 0, 0.9 * v); add(b, sweep(240, 170, 0.12, { attack: 0.001, decay: 30 }), 0, 0.5 * v); return b; }
function vinyl(len) { const b = buf(len); for (let i = 0; i < b.length; i++) { const r = rnd(); b[i] = (r > 0.9993 ? noise() * 0.9 : 0) + noise() * 0.012; } return filt(b, 'bp', 3000, 0.4); }
function renderMusic(name) {
  if (SONG_DEFS[name]) return renderSong(SONG_DEFS[name], name);
  seed = 4242 + name.length * 31 + name.charCodeAt(0);
  const T = {
    lounge: { bpm: 92, prog: [[50, [65, 69, 72, 76]], [55, [65, 69, 71, 76]], [48, [64, 67, 71, 74]], [57, [64, 67, 72, 73]], [50, [65, 69, 72, 76]], [55, [65, 70, 71, 76]], [52, [62, 67, 71, 74]], [57, [61, 67, 70, 76]]], per: 2 },
    floor: { bpm: 118, prog: [[45, [60, 64, 69, 72]], [41, [60, 65, 69, 72]], [48, [60, 64, 67, 71]], [43, [59, 62, 67, 71]]], per: 4 },
    lofi: { bpm: 78, prog: [[41, [64, 67, 69, 72]], [40, [62, 67, 71, 74]], [38, [60, 65, 69, 72]], [43, [59, 62, 65, 69]]], per: 2 },
    neon: { bpm: 104, prog: [[48, [60, 63, 67, 70]], [44, [60, 63, 68, 72]], [51, [58, 63, 67, 70]], [46, [58, 62, 65, 70]]], per: 2 },
  }[name] || null;
  const cfgT = T || { bpm: 92, prog: [[50, [65, 69, 72, 76]]], per: 2 };
  const beat = 60 / cfgT.bpm, bars = MUSIC_BARS, bar = beat * 4, len = bar * bars;
  const D = stereo(len + 0.01), B = stereo(len + 0.01), M = stereo(len + 0.01), kicks = [];
  const putK = (k, at, g, pan) => { put(D, k, at, g, pan); if (g >= 0.4) kicks.push(at); };
  const chordAt = b => cfgT.prog[Math.floor(b / cfgT.per) % cfgT.prog.length];
  const sw = name === 'lofi' ? 0.17 : name === 'lounge' ? 0.16 : 0; // swing
  const at8 = (t0, e) => t0 + e * beat / 2 + (e % 2 ? beat * sw : 0);
  const section = b => b < 4 ? 'intro' : b < 16 ? 'groove' : b < 24 ? 'lift' : b < 28 ? 'break' : 'build';
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, [root, voicing] = chordAt(b), sec = section(b), next = chordAt(b + 1)[0];
    if (name === 'lounge') {
      const walk = [root, root + (b % 2 ? 4 : 3), root + 7, next + (next > root ? -1 : 1)];
      if (sec !== 'intro') walk.forEach((n, k) => put(B, bassPluck(midi(n - 12), beat * 0.95), t0 + k * beat, 0.9, -0.05));
      else put(B, bassPluck(midi(root - 12), bar * 0.9), t0, 0.8, 0);
      const hits = b % 2 ? [[0, 1.4], [2.5, 1.2]] : [[0.5, 1.0], [2, 1.6]];
      for (const [pos, d] of hits) voicing.forEach((n, k) => put(M, epiano(midi(n - 12), d * beat + 0.3, 0.55), t0 + pos * beat + (pos % 1 ? beat * sw : 0) + k * 0.006, sec === 'break' ? 0.1 : 0.15, -0.3 + k * 0.2));
      for (let q = 0; q < 4 && sec !== 'intro'; q++) { put(D, ride(), t0 + q * beat, 0.15, 0.4); if (q % 2) put(D, ride(0.6), t0 + q * beat + beat * 0.66, 0.1, 0.4); }
      if (sec !== 'intro' && sec !== 'break') { put(D, brush(), t0 + beat, 0.22, -0.2); put(D, brush(), t0 + 3 * beat, 0.22, -0.2); putK(kick(0.6), t0, 0.33, 0); }
      if (sec === 'build' && b === bars - 1) [0, 0.66, 1.33, 2, 2.66, 3.33].forEach(p => put(D, brush(), t0 + p * beat, 0.18, 0.1));
    } else if (name === 'floor') {
      const kickOn = sec !== 'break';
      for (let q = 0; q < 4; q++) {
        if (kickOn) putK(kick(1), t0 + q * beat, 0.55, 0);
        if (sec !== 'intro') put(D, hat(), t0 + q * beat + beat / 2, 0.14, 0.3);
        if (q % 2 && sec !== 'intro' && sec !== 'break') put(D, clap(), t0 + q * beat, 0.25, -0.1);
      }
      if (sec === 'lift') for (let e = 0; e < 16; e += 2) put(D, hat(), t0 + e * beat / 4 + beat / 4, 0.06, -0.3);
      if (b % cfgT.per === 0) voicing.forEach((n, k) => put(M, pad(midi(n - 12), bar * cfgT.per + 0.2, { attack: sec === 'break' ? 1.5 : 0.6, release: 0.8 }), t0, sec === 'break' ? 0.14 : 0.1, -0.4 + k * 0.27));
      if (kickOn) for (let e = 0; e < 8; e++) put(B, bassPluck(midi(root - 12 + (e === 7 ? 7 : 0)), beat * 0.45), t0 + e * beat / 2, e % 2 ? 0.6 : 0.75, 0);
      const arp = [voicing[0], voicing[1], voicing[2], voicing[3], voicing[2], voicing[1]];
      for (let e = 0; e < 16; e++) put(M, pluck(midi(arp[e % arp.length] + 12), 0.3), t0 + e * beat / 4, sec === 'break' ? 0.05 : 0.08, Math.sin(e * 0.7) * 0.5);
      if (sec === 'build') for (let e = 0; e < (b === bars - 1 ? 16 : 8); e++) put(D, snare(0.4 + e / 30), t0 + e * beat / (b === bars - 1 ? 4 : 2), 0.12, 0);
    } else if (name === 'lofi') {
      const pat = [[0, 'k'], [1, 's'], [1.75, 'k'], [2.5, 'k'], [3, 's']];
      if (sec !== 'intro') for (const [p, w] of pat) w === 'k' ? putK(kick(0.7), t0 + p * beat, 0.45, 0) : put(D, filt(snare(0.8), 'lp', 4000), t0 + p * beat, 0.22, 0.05);
      for (let e = 0; e < 8; e++) if (sec !== 'break') put(D, filt(hat(), 'lp', 9000), at8(t0, e), e % 2 ? 0.05 : 0.08, 0.25);
      voicing.forEach((n, k) => put(M, filt(epiano(midi(n - 12), bar * 0.95, 0.4), 'lp', 2400), t0 + k * 0.018 + (b % 2 ? beat * 0.5 : 0), 0.16, -0.3 + k * 0.2));
      if (sec !== 'intro') { put(B, bassPluck(midi(root - 12), beat * 1.8), t0, 0.85, 0); put(B, bassPluck(midi(root - 12 + 7), beat * 0.9), t0 + 2.5 * beat, 0.6, 0); }
    } else if (name === 'neon') {
      const drums = sec !== 'intro' && sec !== 'break';
      for (let q = 0; q < 4; q++) {
        if (drums && q % 2 === 0) putK(kick(1.1), t0 + q * beat, 0.55, 0);
        if (drums && q % 2) put(D, snare(1), t0 + q * beat, 0.3, 0);
      }
      if (drums && b % 2) putK(kick(1.1), t0 + 2.5 * beat, 0.4, 0);
      for (let e = 0; e < 8; e++) { if (sec !== 'intro') put(D, hat(), t0 + e * beat / 2, e % 2 ? 0.1 : 0.05, 0.3); put(B, bassPluck(midi(root - 12 + (e % 2 ? 12 : 0)), beat * 0.42), t0 + e * beat / 2, sec === 'break' ? 0.4 : 0.7, 0); }
      // gated pad: chord retriggered every 8th
      for (let e = 0; e < 8; e++) voicing.forEach((n, k) => put(M, pad(midi(n), beat * 0.42, { attack: 0.01, release: 0.08 }), t0 + e * beat / 2, 0.05, -0.5 + k * 0.33));
      if (sec === 'build' && b === bars - 1) for (let e = 0; e < 16; e++) put(D, snare(0.3 + e / 20), t0 + e * beat / 4, 0.12, 0);
    }
  }
  // melody on top: enters after the intro, rests in the break
  const melInst = { lounge: (f, d) => bell(f, d + 0.6), floor: (f, d) => lead(f, d, { bright: 0.6 }), lofi: (f, d) => marimba(f, d + 0.4), neon: (f, d) => lead(f, d, { bright: 1 }) }[name];
  const melGain = { lounge: 0.09, floor: 0.06, lofi: 0.1, neon: 0.065 }[name] || 0;
  if (melInst) {
    const range = name === 'lounge' ? [69, 86] : name === 'lofi' ? [72, 88] : [67, 84];
    for (const e of melody(chordAt, bars, 4, { density: name === 'lofi' ? 0.45 : 0.7, range })) {
      const b = Math.floor(e.at / 4), sec = section(b);
      if (sec === 'intro' || sec === 'break' || (sec === 'groove' && name !== 'lounge' && b < 8)) continue;
      put(M, melInst(midi(e.n), Math.min(e.d, 2) * beat), e.at * beat + ((e.at % 1) ? beat * sw : 0), melGain, 0.15);
    }
  }
  if (name === 'lofi') put(D, vinyl(len), 0, 1, 0);
  return mixBuses({ D, B, M, kicks, len, soft: name === 'lounge' || name === 'lofi' });
}
// ── the big playlist: data-driven songs (src/songs.js) ─────────
const { SONGS: SONG_DEFS, PLAYLIST } = require('./songs');
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10] };
function square(f, dur, { decay = 3, bright = 1 } = {}) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) { const t = i / FS; let v = 0; for (let h = 1; h <= 11 && h * f < 15000; h += 2) v += Math.sin(2 * Math.PI * f * h * t) / h; b[i] = v * 0.7 * Math.min(1, t / 0.003) * Math.exp(-t * decay) * Math.min(1, (dur - t) / 0.02); }
  return filt(b, 'lp', 3000 + 3000 * bright);
}
function saw(f, dur, { cut = 3200, attack = 0.01, decay = 1.2, voices = 3 } = {}) {
  const b = buf(dur), det = [1, 1.006, 0.994].slice(0, voices);
  for (let i = 0; i < b.length; i++) {
    const t = i / FS; let v = 0;
    for (const d of det) for (let h = 1; h <= 12 && h * f * d < 15000; h++) v += Math.sin(2 * Math.PI * f * d * h * t + h * d) / h;
    b[i] = v * 0.3 / det.length * Math.min(1, t / attack) * (0.6 + 0.4 * Math.exp(-t * decay)) * Math.min(1, (dur - t) / 0.05);
  }
  return filt(b, 'lp', cut);
}
function sub808(f, dur) {
  const b = buf(dur); let ph = 0;
  for (let i = 0; i < b.length; i++) { const t = i / FS, ff = f * (1 + 0.6 * Math.exp(-t * 40)); ph += 2 * Math.PI * ff / FS; b[i] = Math.tanh(Math.sin(ph) * 1.6) * 0.8 * Math.min(1, t / 0.003) * Math.exp(-t * 1.2) * Math.min(1, (dur - t) / 0.05); }
  return b;
}
function whistle(f, dur) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) { const t = i / FS, vib = 1 + 0.008 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 3); b[i] = (Math.sin(2 * Math.PI * f * vib * t) + 0.12 * Math.sin(4 * Math.PI * f * vib * t)) * 0.6 * Math.min(1, t / 0.03) * Math.min(1, (dur - t) / 0.06); }
  add(b, filt(noiseBurst(dur, 0.02, 3), 'bp', f * 2, 2), 0, 0.03);
  return b;
}
function horn(f, dur) { const b = saw(f, dur, { cut: 2600, attack: 0.035, decay: 2.5, voices: 2 }); return filt(b, 'peak', 1200, 0.8, 4); }
function voice(name, f, dur) {
  switch (name) {
    case 'whistle': return whistle(f, dur);
    case 'square': return square(f, dur, { decay: 2 });
    case 'saw': return saw(f, dur);
    case 'brass': return horn(f, dur);
    case 'bell': return bell(f, dur + 0.8);
    case 'marimba': return marimba(f, dur + 0.4);
    case 'clav': return filt(pluck(f, dur), 'hp', 300);
    case 'nylon': return filt(pluck(f, dur + 0.4), 'lp', 2600);
    case 'epiano': return epiano(f, dur + 0.3, 0.5);
    default: return lead(f, dur);
  }
}
function renderSong(d, name) {
  seed = 777 + name.length * 131 + name.charCodeAt(0) * 7;
  const sc = SCALES[d.mode] || SCALES.major;
  const note = deg => d.key + 12 * Math.floor(deg / 7) + sc[((deg % 7) + 7) % 7];
  const beat = 60 / d.bpm, step = beat / 4, bars = MUSIC_BARS, bar = beat * 4, len = bar * bars;
  // three buses mixed separately: drums (small room), bass (dry), music (reverb, ducked by the kick)
  const D = stereo(len + 0.01), B = stereo(len + 0.01), M = stereo(len + 0.01), sw = d.swing || 0, kicks = [];
  const at16 = (t0, e) => t0 + e * step + (e % 2 ? step * sw * 2 : 0);
  // the final chorus goes up a whole step (the classic key-change lift)
  const lift = b => (b >= 24 ? 2 : 0);
  const chordAt = b => { const [deg, sev] = d.prog[b % d.prog.length]; const ns = [0, 2, 4].concat(sev ? [6] : []).map(k => note(deg + k) + lift(b)); return { root: note(deg) + lift(b), ns }; };
  // form: intro 4 · verse 8 · chorus 8 · break 4 · final chorus 8
  const section = b => b < 4 ? 'intro' : b < 12 ? 'verse' : b < 20 ? 'chorus' : b < 24 ? 'break' : 'final';
  const hit = (ch, i) => ch && ch[i] !== '.' && ch[i] !== undefined ? (ch[i] === 'x' ? 1 : 0.55) : 0;
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, sec = section(b), { root, ns } = chordAt(b), big = sec === 'chorus' || sec === 'final';
    const drumsOn = sec !== 'break' && !(sec === 'intro' && b < 2), dr = d.drums;
    // drums
    for (let e = 0; e < 16; e++) {
      const at = at16(t0, e);
      if (drumsOn && sec !== 'intro' && hit(dr.k, e)) { put(D, d.bassTone === '808' ? kick(1.15) : kick(1), at, 0.5 * hit(dr.k, e), 0); if (hit(dr.k, e) === 1) kicks.push(at); }
      if (drumsOn && sec !== 'intro' && hit(dr.s, e)) put(D, d.chip ? filt(noiseBurst(0.12, 0.001, 25), 'bp', 2500, 0.7) : snare(1), at, 0.28 * hit(dr.s, e), 0.05);
      if (drumsOn && sec !== 'intro' && hit(dr.c, e)) put(D, clap(), at, 0.24 * hit(dr.c, e), -0.1);
      if (drumsOn && hit(dr.h, e)) put(D, hat(), at, (big ? 0.11 : 0.08) * hit(dr.h, e), 0.3);
      if (drumsOn && hit(dr.o, e)) put(D, filt(noiseBurst(0.25, 0.001, 12), 'hp', 6000), at, 0.06 * hit(dr.o, e), -0.3);
      if (drumsOn && hit(dr.r, e)) put(D, filt(sweep(900, 700, 0.05, { attack: 0.001, decay: 60 }), 'hp', 400), at, 0.18 * hit(dr.r, e), 0.2);
      if (drumsOn && hit(dr.ride, e)) put(D, ride(), at, 0.13 * hit(dr.ride, e), 0.35);
    }
    // a roll into each big section
    if (b === 11 || b === 23 || b === bars - 1) for (let e = 8; e < 16; e++) put(D, d.chip ? filt(noiseBurst(0.1, 0.001, 30), 'bp', 2500, 0.7) : snare(0.4 + e / 30), at16(t0, e), 0.09 + e * 0.004, 0);
    // bass
    if (sec !== 'intro' && sec !== 'break') for (const [st, iv, l] of d.bass) {
      const f = midi(root - 24 + iv), dur = l * step * 0.95;
      const v = d.bassTone === '808' ? sub808(midi(root - 24 + iv), dur + step * 2) : d.bassTone === 'square' ? square(f * 2, dur, { decay: 4, bright: 0.2 }) : d.bassTone === 'synth' ? filt(saw(f, dur, { cut: 700, voices: 1, decay: 3 }), 'lp', 600) : bassPluck(f, dur);
      put(B, v, at16(t0, st), d.bassTone === '808' ? 0.7 : 0.75, 0);
    }
    // chords
    const cg = sec === 'break' ? 0.07 : big ? 0.09 : 0.075;
    if (d.chords === 'pad' || d.pad) ns.forEach((n, k) => put(M, pad(midi(n - 12), bar + 0.3, { attack: sec === 'intro' ? 1.2 : 0.4, release: 0.6 }), t0, cg * (d.chords === 'pad' ? 1 : 0.6), -0.45 + k * 0.3));
    if (d.chords === 'epiano') for (const [pos, l] of b % 2 ? [[0, 1.5], [2.5, 1.2]] : [[0.5, 1], [2, 1.8]]) ns.forEach((n, k) => put(M, epiano(midi(n - 12), l * beat + 0.3, 0.55), t0 + pos * beat + k * 0.006, 0.13, -0.3 + k * 0.2));
    if (d.chords === 'arp') for (let e = 0; e < 16; e++) put(M, square(midi(ns[[0, 1, 2, 1][e % 4]] + (e >= 8 ? 12 : 0)), step * 0.9, { decay: 8, bright: 0.5 }), t0 + e * step, sec === 'break' ? 0.05 : 0.07, Math.sin(e) * 0.4);
    if (d.stabSteps && sec !== 'intro') for (const st of d.stabSteps) ns.forEach((n, k) => put(M, voice(d.stabTone || 'clav', midi(n), step * 1.6), at16(t0, st) + k * 0.004, (d.stabTone === 'saw' ? 0.035 : 0.06) * (sec === 'break' ? 0.5 : 1), -0.35 + k * 0.25));
    if (d.chords === 'stab' && sec === 'intro') ns.forEach((n, k) => put(M, voice(d.stabTone || 'clav', midi(n), beat), t0 + k * 0.01, 0.05, -0.3 + k * 0.2));
    // riser into the choruses
    if (b === 11 || b === 23) put(D, whoosh(bar, 300, 6000, 1.5, { attack: bar * 0.9, release: 0.05 }), t0, 0.08, 0);
    if (b === 12 || b === 24) put(D, filt(noiseBurst(1.6, 0.001, 2.2), 'hp', 3000), t0, 0.08, 0.2); // crash
  }
  // the hook: verse = hook, answer, hook, answer; chorus = same an octave up, doubled by a bell
  const gain = d.soft ? 0.07 : d.lead === 'saw' || d.lead === 'brass' ? 0.07 : 0.1;
  for (let b = 4; b < bars; b += 2) {
    const sec = section(b), phrase = (Math.floor((b - 4) / 2) % 2 ? d.answer : d.hook) || d.hook;
    if (sec === 'intro') continue;
    const t0 = b * bar, up = sec === 'chorus' || sec === 'final' ? 12 : 0;
    for (const [at, deg, l] of phrase) {
      // a player, not a sequencer: a few ms of timing and a little level drift on every note
      const t = t0 + at * beat + ((at * 2) % 2 ? beat * sw : 0) + (rnd() - 0.5) * 0.012, n = note(deg) + 12 + up - (d.key > 62 ? 12 : 0) + lift(b), hv = 0.88 + rnd() * 0.24;
      if (sec === 'break') { put(M, bell(midi(n), l * beat + 0.8), t, 0.07, 0.1); continue; }
      put(M, voice(d.lead, midi(n), Math.min(l, 2) * beat * 0.95), t, gain * hv, 0.12);
      if (up) put(M, bell(midi(n + 12), l * beat + 0.5), t, 0.025, -0.25);
    }
  }
  return mixBuses({ D, B, M, kicks, len, soft: !!d.soft || sw > 0.1 });
}
// Mix the three buses: the kick ducks the bass and music a touch (the "pump" that makes a
// groove breathe), the music loses its low rumble so the bass is clear, the drums get a
// small room and the music a bigger hall. The reverb tail wraps to the start so loops are seamless.
function mixBuses({ D, B, M, kicks, len, soft }) {
  const n = N(len), depth = soft ? 0.12 : 0.3, bassDepth = soft ? 0.08 : 0.22;
  const duck = new Float32Array(D.L.length).fill(1);
  for (const at of kicks) {
    const i0 = Math.floor(at * FS), rel = N(soft ? 0.16 : 0.2), att = N(0.004);
    for (let i = 0; i < att + rel && i0 + i < duck.length; i++) {
      const env = i < att ? i / att : Math.exp(-(i - att) / (rel / 3.2));
      duck[i0 + i] = Math.min(duck[i0 + i], 1 - env);
    }
  }
  for (const ch of ['L', 'R']) {
    filt(M[ch], 'hp', 150, 0.7);
    for (let i = 0; i < M[ch].length; i++) { const k = duck[i]; M[ch][i] *= 1 - depth * (1 - k); B[ch][i] *= 1 - bassDepth * (1 - k); }
  }
  const mv = reverb(M, soft ? 0.26 : 0.21, 1.25, 0.01, 0.45), dv = reverb(D, 0.08, 0.7, 0.01, 0.55);
  const out = { L: new Float32Array(mv.L.length), R: new Float32Array(mv.R.length) };
  for (const ch of ['L', 'R']) { add(out[ch], mv[ch], 0, 1); add(out[ch], dv[ch], 0, 1); add(out[ch], B[ch], 0, 1); }
  for (const ch of ['L', 'R']) { const a = out[ch]; for (let i = n; i < a.length; i++) a[i - n] += a[i]; out[ch] = a.subarray(0, n); }
  return master(out, 0.7, { fadeIn: 0.04, fadeOut: 0.06 });
}
function bassPluck(f, dur) {
  const b = buf(dur);
  for (let i = 0; i < b.length; i++) { const t = i / FS; b[i] = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 8)) * Math.min(1, t / 0.006) * Math.exp(-t * 2.6) * Math.min(1, (dur - t) / 0.04); }
  return filt(b, 'lp', 900);
}
function pluck(f, dur) { const b = buf(dur); for (let i = 0; i < b.length; i++) { const t = i / FS; let v = 0; for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * t) / h * Math.exp(-t * (6 + h * 4)); b[i] = v * Math.min(1, t / 0.002); } return b; }
function kick(p = 1) { return sweep(150 * p, 45, 0.35, { attack: 0.002, decay: 9, curve: 0.3 }); }
function hat() { return filt(noiseBurst(0.06, 0.001, 70), 'hp', 7500); }
function clap() { const b = buf(0.2); for (const o of [0, 0.01, 0.02]) add(b, filt(noiseBurst(0.15, 0.001, 30), 'bp', 1500, 0.8), o, 0.6); return b; }
function ride(v = 1) { const b = modal([[3150, 6, 0.6], [4800, 8, 0.5], [6720, 10, 0.4], [8400, 13, 0.3]], 0.5, { excite: 0.0005, bright: v }); add(b, filt(noiseBurst(0.4, 0.001, 9), 'hp', 6000), 0, 0.15 * v); return b; }
function brush() { return filt(noiseBurst(0.18, 0.02, 16), 'bp', 3000, 0.5); }

// ── WAV files ─────────────────────────────────────────────────
function wav({ L, R }) {
  const n = L.length;
  const out = Buffer.alloc(44 + n * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
  out.writeUInt32LE(FS, 24); out.writeUInt32LE(FS * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32000), 44 + i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32000), 46 + i * 4);
  }
  return out;
}
// fx2_: effects re-rendered after the end-of-sound click fix (music files keep their names)
const fileName = (name, v) => 'fx2_' + (v ? `${name}_${v}` : name) + '.wav';
const CORE = ['lounge', 'floor', 'lofi', 'neon'];
const MUSIC = Object.keys(PLAYLIST); // the four originals, then the big playlist
const musicFile = m => `music3_${m}.wav`; // bump the name when the songs change so old caches re-render
function missing() {
  const list = [];
  for (const name of Object.keys(SOUNDS)) for (let v = 0; v < (VARIANTS[name] || 1); v++) if (!fs.existsSync(path.join(SDIR, fileName(name, v)))) list.push([name, v]);
  return list;
}
// Render everything (called in a child process). Writes via a temp file so a
// half-written WAV is never played.
function renderAll(which = 'core') {
  fs.mkdirSync(SDIR, { recursive: true });
  const write = (f, data) => { const tmp = f + '.tmp'; fs.writeFileSync(tmp, wav(data)); fs.renameSync(tmp, f); };
  for (const [name, v] of missing()) { seed = 1234567 + name.length * 977 + v * 7919; write(path.join(SDIR, fileName(name, v)), SOUNDS[name](v)); }
  const list = which === 'all' ? MUSIC : which === 'core' ? CORE : [which].filter(m => MUSIC.includes(m));
  for (const m of list) { const f = path.join(SDIR, musicFile(m)); if (!fs.existsSync(f)) write(f, renderMusic(m)); }
}

function detectPlayer() {
  const { execSync } = require('child_process');
  const has = cmd => { try { execSync(`command -v ${cmd}`, { stdio: 'ignore', shell: '/bin/sh' }); return true; } catch { return false; } };
  if (process.platform === 'darwin') return 'afplay';
  if (process.platform === 'win32') return 'powershell';
  for (const p of ['paplay', 'pw-play', 'aplay', 'ffplay']) if (has(p)) return p;
  return null;
}

// Renders in a child process. 'core' = sound effects + the four original songs (first launch);
// a song id renders just that song the first time it is picked; 'all' = everything (the web server).
const renderingNow = new Set();
const hasSong = m => fs.existsSync(path.join(SDIR, musicFile(m)));
function startRender(which = 'core') {
  if (renderingNow.has(which)) return;
  const main = which === 'core' || which === 'all';
  const need = main ? missing().length || (which === 'all' ? MUSIC : CORE).some(m => !hasSong(m)) : !hasSong(which);
  if (!need) { if (main) rendering = 'done'; return; }
  renderingNow.add(which);
  if (main) rendering = 'busy';
  const done = () => { renderingNow.delete(which); if (main) rendering = 'done'; if (musicWanted) setTrack(musicWanted, true); };
  try {
    const p = spawn(process.execPath, [__filename, '--render', which], { stdio: 'ignore', detached: false });
    p.on('exit', done); p.on('error', done);
  } catch { done(); }
}

function init(cfg) {
  settings = cfg;
  if (process.env.HOLDEM_WEB) { if (musicWanted) setTrack(musicWanted, true); return; }
  if (process.env.HOLDEM_REMOTE) return;
  if (!player) player = detectPlayer();
  if ((cfg.sound || cfg.music) && player) startRender();
  if (!cfg.music || !cfg.musicVolume) stopMusic();
  else if (musicWanted) setTrack(musicWanted, true);
}

function cmdFor(f, vol) {
  return {
    afplay: ['afplay', ['-v', vol.toFixed(2), f]],
    paplay: ['paplay', [`--volume=${Math.round(vol * 65536)}`, f]],
    'pw-play': ['pw-play', ['--volume', vol.toFixed(2), f]],
    aplay: ['aplay', ['-q', f]],
    ffplay: ['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(Math.round(vol * 100)), f]],
    powershell: ['powershell', ['-NoProfile', '-c', `(New-Object Media.SoundPlayer '${f}').PlaySync()`]],
  }[player];
}

// In the browser version (HOLDEM_WEB) the page plays the sounds: we send a private
// OSC escape the web terminal picks up (and other terminals ignore).
const webCue = (...parts) => { try { process.stdout.write(`\x1b]7771;${parts.join(';')}\x07`); } catch {} };
// Busy moments (turbo speed, fast-forwarding a folded hand, turbo reels) fire lots of
// small sounds at once. Those get spaced out, thinned and turned down so it never
// turns into a rattle; big moments (wins, level ups) always play.
const SMALL = new Set(['card', 'deal', 'chip', 'bet', 'check', 'fold', 'click', 'tick', 'reelstop', 'peg', 'coin', 'gem', 'scratch', 'select', 'back', 'dice', 'flop', 'turn', 'timer', 'whoosh']);
const recent = [];
let pace = 1;
function setPace(x) { pace = Math.max(0.2, Math.min(2, Number(x) || 1)); }
function govern(name, gain, minGap) {
  const now = Date.now();
  while (recent.length && now - recent[0] > 500) recent.shift();
  if (!SMALL.has(name)) { recent.push(now); return { gain, minGap }; }
  const sp = { relaxed: 1.6, normal: 1, fast: 0.55, turbo: 0.25 }[settings && settings.speed] || 1;
  const p = Math.min(pace, sp), fast = p < 0.8, busy = recent.length;
  const gap = Math.max(minGap, fast ? 110 / Math.max(p, 0.35) : 70);
  if (busy >= (fast ? 3 : 5)) return null;           // too much going on: skip this one
  recent.push(now);
  return { gain: gain * (fast ? 0.7 : 1) * (busy >= 2 ? 0.8 : 1), minGap: gap };
}
function play(name, { gain = 1, minGap = 60, step } = {}) {
  { const lp = lastPlayed[name]; if (lp && Date.now() - lp < minGap) return; }
  const gv = govern(name, gain, minGap); if (!gv) return; gain = gv.gain; minGap = gv.minGap;
  if (process.env.HOLDEM_WEB) {
    if (!settings.sound || settings.volume <= 0 || !SOUNDS[name]) return;
    const now = Date.now(); if (lastPlayed[name] && now - lastPlayed[name] < minGap) return; lastPlayed[name] = now;
    const n = VARIANTS[name] || 1, v = step != null ? Math.max(0, Math.min(n - 1, step | 0)) : n > 1 ? Math.floor(Math.random() * n) : 0;
    return webCue('sfx', fileName(name, v).replace('.wav', ''), ((settings.volume / 100) * gain).toFixed(2));
  }
  if (!settings.sound || settings.volume <= 0 || process.env.HOLDEM_REMOTE) return;
  if (!player) { init(settings); if (!player) return; }
  if (!SOUNDS[name]) return;
  const now = Date.now();
  if (lastPlayed[name] && now - lastPlayed[name] < minGap) return;
  if (inFlight >= 8) return;
  const n = VARIANTS[name] || 1;
  const v = step != null ? Math.max(0, Math.min(n - 1, step | 0)) : n > 1 ? Math.floor(Math.random() * n) : 0;
  const f = path.join(SDIR, fileName(name, v));
  if (!fs.existsSync(f)) { startRender(); return; } // still rendering on first launch
  lastPlayed[name] = now;
  const vol = Math.max(0, Math.min(1, (settings.volume / 100) * gain));
  const [cmd, args] = cmdFor(f, vol);
  try {
    inFlight++;
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('exit', () => { inFlight--; });
    p.on('error', () => { inFlight--; player = null; });
  } catch { inFlight--; }
}

// Music: one looping track at a time. setTrack('lounge' | 'floor').
// Menus ask for music softly: whatever is already playing keeps playing, so the song
// doesn't change or restart as you move between tabs. Only the game-only track (neon,
// for hidden casinos and online tables) hands back to the menu music.
function menuTrack(name) {
  if (name === 'shuffle' && musicWanted === 'shuffle' && track) return;
  if (track && track !== 'neon' && track !== 'off' && name !== 'shuffle') { musicWanted = track; return; }
  setTrack(name);
}
// Shuffle: play a random song from the playlist, then move on to another when it ends.
let shuffleTimer = null;
const songSecs = m => { try { return (fs.statSync(path.join(SDIR, musicFile(m))).size - 44) / (FS * 4); } catch { return 75; } };
function shufflePick() {
  const ready = process.env.HOLDEM_WEB ? MUSIC : MUSIC.filter(hasSong);
  const pool = (ready.length ? ready : CORE).filter(m => m !== track && m !== 'neon');
  if (!process.env.HOLDEM_WEB) { const later = MUSIC.find(m => !hasSong(m)); if (later && rendering === 'done') startRender(later); } // render the rest one by one
  return pool[Math.floor(Math.random() * pool.length)] || 'lounge';
}
function stopMusic() {
  track = null;
  if (musicProc) { const p = musicProc; musicProc = null; try { p.kill(); } catch {} }
}
function setTrack(name, force = false) {
  if (shuffleTimer && (name !== 'shuffle' || force)) { clearTimeout(shuffleTimer); shuffleTimer = null; }
  if (name === 'shuffle') {
    if (shuffleTimer && !force) return;
    const pick = shufflePick();
    setTrack(pick, true);
    musicWanted = 'shuffle';
    shuffleTimer = setTimeout(() => { shuffleTimer = null; if (musicWanted === 'shuffle') setTrack('shuffle', true); }, Math.max(30, songSecs(pick)) * 1000);
    if (shuffleTimer.unref) shuffleTimer.unref();
    return;
  }
  musicWanted = name;
  if (process.env.HOLDEM_WEB) { if (force || track !== name) { track = name; webCue('music', settings.music && settings.musicVolume ? name : 'off', (settings.musicVolume / 100).toFixed(2), (PLAYLIST[name] || '').replace(/;/g, ',')); } return; }
  if (process.env.HOLDEM_REMOTE || !settings.music || !settings.musicVolume) { stopMusic(); return; }
  if (!force && track === name && musicProc) return;
  stopMusic();
  if (!player) player = detectPlayer();
  if (!player) return;
  const f = path.join(SDIR, musicFile(name));
  if (!fs.existsSync(f)) { startRender(CORE.includes(name) ? 'core' : name); return; }
  track = name;
  const vol = Math.max(0, Math.min(1, settings.musicVolume / 100 * 0.6));
  const loop = () => {
    if (track !== name) return;
    let cmd, args;
    [cmd, args] = cmdFor(f, vol);
    try {
      const p = spawn(cmd, args, { stdio: 'ignore' });
      musicProc = p;
      p.on('exit', () => { if (musicProc === p) { musicProc = null; setTimeout(loop, 0); } });
      p.on('error', () => { if (musicProc === p) musicProc = null; });
    } catch {}
  };
  loop();
}
// never leave music playing after the game quits
process.on('exit', stopMusic);

if (require.main === module && process.argv[2] === '--render') {
  try { renderAll(process.argv[3] || 'core'); } catch (e) { process.exitCode = 1; }
}

module.exports = {
  init, play, setPace, setTrack, menuTrack, stopMusic, nowPlaying: () => track,
  available: () => !!process.env.HOLDEM_WEB || (!process.env.HOLDEM_REMOTE && (!!player || process.platform === 'darwin')),
  names: Object.keys(SOUNDS),
  _render: { SOUNDS, renderMusic, wav }, // for tests
  PLAYLIST,
  web: { SDIR, MUSIC, musicFile, fileName, startRender: () => startRender('all'), ready: () => rendering === 'done' }, // the website serves these to the browser version
};
