'use strict';
// Every video slot gets its own world: an animated scene behind the reels, its own
// frame, and its own big-win effect. All original art, drawn with plain characters.
const T = require('../ui/theme');
const { mix, shade, clamp } = require('../ui/screen');

const hash = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
const lerp3 = (a, b, c, t) => (t < 0.5 ? mix(a, b, t * 2) : mix(b, c, (t - 0.5) * 2));
// particles that loop forever: k-th one, speed, drift → position at time t
const part = (k, t, W, H, vy, vx = 0, seed = 1) => {
  const x0 = hash(k, seed) * W, y0 = hash(seed, k) * H, sp = 0.6 + hash(k * 3, seed) * 0.8;
  return [((x0 + t * vx * sp) % W + W) % W, ((y0 + t * vy * sp) % H + H) % H];
};

// sky/ground painter + sprites, per machine. bg(x,y) returns a color; fx draws on top.
const SCENES = {
  dragon: {
    name: 'Dragon lair',
    bg(x, y, W, H, t) {
      const g = y / H, lava = Math.max(0, (g - 0.82) / 0.18);
      let c = lerp3([22, 4, 6], [50, 8, 8], [90, 20, 8], g);
      if (lava > 0) c = mix(c, [255, 90 + 60 * Math.sin(x / 5 + t * 2), 10], lava * (0.6 + 0.25 * Math.sin(x / 3 - t * 3)));
      // cave walls
      const wall = Math.min(x, W - 1 - x) / W;
      return shade(c, 0.55 + Math.min(1, wall * 6) * 0.45);
    },
    fx(cv, W, H, t, hype) {
      // gold hoard
      for (let x = 0; x < W; x++) { const h = Math.round(2 + 1.5 * Math.sin(x / 7) + hash(x, 4) * 1.4); for (let j = 0; j < h; j++) cv.set(x, H - 1 - j, j === h - 1 ? '▄' : '█', j === h - 1 ? [255, 210, 70] : [200 + 40 * hash(x, j), 150, 30], null); }
      // the dragon's eyes in the dark, blinking
      const blink = Math.floor(t * 1.3) % 7 === 0;
      for (const [ex, ey] of [[4, 3], [W - 9, 3]]) if (!blink) { cv.text(ex, ey, '◣ ◢', [255, 80 + 60 * Math.sin(t * 4), 20], null, true); }
      // embers
      for (let k = 0; k < 26 + hype * 30; k++) { const [x, y] = part(k, t, W, H, -3 - hype * 4, 0.6, 7); cv.set(x + Math.sin(t + k) * 1.2, y, k % 3 ? '·' : '•', mix([255, 200, 60], [255, 60, 10], hash(k, 2)), null); }
    },
    frame: (i, t) => [i % 2 ? '◆' : '▲', i % 2 ? [255, 200, 60] : [200, 30, 30]],
    rain: { ch: ['▲', '◆', '●'], col: [[255, 120, 20], [255, 210, 60], [255, 60, 20]], vy: -1 },
  },
  neon: {
    name: 'Neon city',
    bg(x, y, W, H, t) {
      const g = y / H, sky = lerp3([40, 6, 60], [20, 4, 40], [6, 2, 14], g);
      const bh = H * (0.35 + 0.35 * hash(Math.floor(x / 6), 1));
      if (H - y < bh) {
        const lit = (x % 3 === 1) && (y % 2 === 0) && hash(x, y) > 0.55 && Math.sin(t * 0.7 + hash(y, x) * 40) > -0.6;
        return lit ? mix([255, 220, 120], [120, 220, 255], hash(x, y + 1)) : [12, 8, 22];
      }
      return sky;
    },
    fx(cv, W, H, t, hype) {
      for (let k = 0; k < 40 + hype * 30; k++) { const [x, y] = part(k, t, W, H, 14, -4, 3); cv.set(x, y, '╲', [90, 110, 170], null); }
      // flickering signs
      const signs = [['OPEN 24H', 3, 5, [255, 60, 160]], ['★ LUCKY ★', W - 14, 7, [60, 240, 255]]];
      for (const [s, x, y, c] of signs) { const on = Math.sin(t * 9 + x) > -0.85; cv.text(x, y, s, on ? c : shade(c, 0.3), null, on); }
    },
    frame: (i, t) => { const on = Math.sin(t * 20 + i * 0.3) > -0.95; return [i % 2 ? '═' : '━', on ? (i % 8 < 4 ? [255, 60, 170] : [60, 240, 255]) : [60, 40, 70]]; },
    rain: { ch: ['✦', '·', '+'], col: [[255, 60, 170], [60, 240, 255], [255, 255, 255]], vy: 1 },
  },
  pharaoh: {
    name: 'Desert dusk',
    bg(x, y, W, H, t) {
      const g = y / H, horizon = 0.62;
      if (g < horizon) {
        const sun = Math.hypot((x - W * 0.87) / 2, y - H * 0.2);
        const sky = lerp3([30, 20, 70], [200, 90, 60], [255, 170, 80], g / horizon);
        if (sun < 6) return mix([255, 230, 150], sky, sun / 6 * 0.6);
        // pyramids
        for (const [px, ph] of [[0.2, 0.22], [0.78, 0.17], [0.32, 0.12]]) {
          const top = horizon - ph, dx = Math.abs(x - W * px) / (W * ph * 0.9);
          if (g > top + dx * ph && g < horizon) return x < W * px ? [150, 100, 50] : [110, 70, 35];
        }
        return sky;
      }
      const dune = Math.sin(x / 9 + t * 0.2) * 0.03;
      return mix([210, 150, 80], [120, 80, 40], (g - horizon + dune) / (1 - horizon));
    },
    fx(cv, W, H, t, hype) {
      for (let k = 0; k < 30 + hype * 20; k++) { const [x, y] = part(k, t, W, H, 0.3, 9, 5); if (y > H * 0.55) cv.set(x, y, '·', [255, 220, 150], null); }
    },
    frame: (i, t) => [i % 3 === 0 ? '◈' : '▲', i % 3 === 0 ? [60, 220, 220] : [255, 200, 60]],
    rain: { ch: ['◈', '●', '·'], col: [[255, 215, 80], [60, 220, 220], [255, 240, 170]], vy: 1 },
  },
  clover: {
    name: 'Rainbow hills',
    bg(x, y, W, H, t) {
      const g = y / H, hill = 0.62 + 0.08 * Math.sin(x / 11) + 0.04 * Math.sin(x / 5 + 1);
      if (g > hill) return mix([60, 170, 70], [20, 90, 35], (g - hill) * 3);
      const r = Math.hypot((x - W / 2) / 2.2, (y - H * 0.95)) / (H * 0.9);
      const bands = [[255, 80, 80], [255, 160, 60], [255, 230, 80], [90, 220, 110], [80, 160, 255], [160, 100, 255]];
      if (r > 0.78 && r < 1) return mix(bands[Math.min(5, Math.floor((r - 0.78) / 0.22 * 6))], [120, 190, 255], 0.35);
      return mix([150, 210, 255], [90, 160, 240], g);
    },
    fx(cv, W, H, t, hype) {
      for (let k = 0; k < 16 + hype * 20; k++) { const [x, y] = part(k, t, W, H, 1.2, 1.5, 9); cv.set(x + Math.sin(t * 2 + k) * 2, y, k % 4 ? '♣' : '✦', k % 4 ? [60, 200, 90] : [255, 230, 120], null, true); }
    },
    frame: (i, t) => [i % 2 ? '♣' : '●', i % 2 ? [90, 230, 110] : ((Math.floor(t * 6) + i) % 4 === 0 ? [255, 240, 140] : [200, 160, 40])],
    rain: { ch: ['♣', '●', '✦'], col: [[90, 230, 110], [255, 210, 60], [255, 255, 200]], vy: 1 },
  },
  cosmic: {
    name: 'Deep space',
    bg(x, y, W, H, t) {
      const n = Math.sin(x / 13 + t * 0.05) * Math.cos(y / 6 - t * 0.04) + Math.sin((x + y) / 17);
      const neb = clamp((n + 0.6) / 2.6, 0, 1);
      let c = mix([4, 4, 16], mix([90, 30, 140], [20, 120, 140], hash(Math.floor(x / 20), 3)), neb * 0.55);
      const pl = Math.hypot((x - W * 0.82) / 2, y - H * 0.25);
      if (pl < 5) c = mix([200, 140, 255], [60, 30, 120], pl / 5 + (x - W * 0.82) / 20);
      return c;
    },
    fx(cv, W, H, t, hype) {
      for (let k = 0; k < 90; k++) { const x = hash(k, 11) * W, y = hash(11, k) * H, tw = Math.sin(t * (1 + hash(k, 5) * 3) + k); if (tw > 0.2) cv.set(x, y, tw > 0.85 ? '✦' : '·', mix([150, 150, 200], [255, 255, 255], tw), null); }
      // ring around the planet
      for (let a = 0; a < 40; a++) { const ang = a / 40 * Math.PI * 2, rx = W * 0.82 + Math.cos(ang) * 14, ry = H * 0.25 + Math.sin(ang) * 2.2; if (Math.sin(ang) > -0.2 || Math.abs(Math.cos(ang)) > 0.6) cv.set(rx, ry, '─', [220, 200, 160], null); }
      for (let k = 0; k < hype * 30; k++) { const [x, y] = part(k, t, W, H, 0, 30, 2); cv.set(x, y, '━', [200, 220, 255], null); }
    },
    frame: (i, t) => ['✦', mix([120, 80, 255], [80, 255, 230], (Math.sin(t * 2 + i / 4) + 1) / 2)],
    rain: { ch: ['✦', '★', '·'], col: [[200, 160, 255], [80, 255, 230], [255, 255, 255]], vy: 1 },
  },
  viking: {
    name: 'Storm sea',
    bg(x, y, W, H, t) {
      const g = y / H, wave = 0.68 + 0.04 * Math.sin(x / 6 + t * 1.5) + 0.02 * Math.sin(x / 2.5 - t * 2);
      const flash = Math.max(0, Math.sin(t * 0.9) ** 40) * 0.8;
      if (g > wave) return mix([30, 60, 90], [8, 20, 34], (g - wave) * 3);
      return mix(mix([40, 44, 60], [16, 20, 32], g), [220, 230, 255], flash);
    },
    fx(cv, W, H, t, hype) {
      for (let x = 0; x < W; x++) { const y = Math.round(H * (0.68 + 0.04 * Math.sin(x / 6 + t * 1.5) + 0.02 * Math.sin(x / 2.5 - t * 2))); if (hash(x, Math.floor(t * 3)) > 0.6) cv.set(x, y, '~', [200, 230, 255], null); }
      // longship
      const sx = 3 + Math.round((Math.sin(t * 0.15) + 1) * 7), sy = Math.round(H * 0.66 + Math.sin(t * 1.5) * 0.6);
      cv.text(sx, sy - 3, '  ▐▌  ', [200, 60, 50], null); cv.text(sx, sy - 2, ' ▐██▌ ', [230, 220, 200], null); cv.text(sx, sy - 1, '▙▄▄▄▄▟', [120, 80, 40], null);
      if (Math.sin(t * 0.9) ** 40 > 0.3) { let bx = W * 0.3 + hash(Math.floor(t), 1) * W * 0.4; for (let y = 0; y < H * 0.5; y++) { bx += hash(y, Math.floor(t)) > 0.5 ? 1 : -1; cv.set(bx, y, y % 2 ? '╲' : '╱', [255, 255, 220], null, true); } }
      for (let k = 0; k < 30 + hype * 20; k++) { const [x, y] = part(k, t, W, H, 10, -3, 4); cv.set(x, y, '│', [110, 130, 160], null); }
    },
    frame: (i, t) => [i % 2 ? '▣' : '■', i % 2 ? [180, 180, 190] : [120, 80, 40]],
    rain: { ch: ['╱', '╲', '●'], col: [[255, 255, 220], [200, 230, 255], [255, 210, 60]], vy: 1 },
  },
  candy: {
    name: 'Candy land',
    bg(x, y, W, H, t) {
      const stripe = Math.floor((x + y * 2 + t * 4) / 6) % 2;
      return mix(stripe ? [255, 190, 220] : [255, 220, 235], [190, 120, 200], y / H * 0.5);
    },
    fx(cv, W, H, t, hype) {
      const cols = [[255, 80, 120], [80, 200, 255], [255, 230, 80], [120, 230, 120], [190, 120, 255]];
      for (let k = 0; k < 50 + hype * 40; k++) { const [x, y] = part(k, t, W, H, 4, 0, 6); cv.set(x, y, k % 2 ? '▪' : '▬', cols[k % 5], null); }
      // lollipops on the sides
      for (const lx of [3, W - 8]) { cv.text(lx, H - 9, ' ▄█▄ ', [255, 90, 150], null); cv.text(lx, H - 8, '▐@@@▌', [255, 255, 255], null); cv.text(lx, H - 7, ' ▀█▀ ', [255, 90, 150], null); for (let j = 6; j > 0; j--) cv.set(lx + 2, H - j, '│', [250, 250, 250], null); }
    },
    frame: (i, t) => ['●', [[255, 80, 120], [80, 200, 255], [255, 230, 80], [120, 230, 120]][(i + Math.floor(t * 5)) % 4]],
    rain: { ch: ['▪', '●', '♥'], col: [[255, 80, 120], [80, 200, 255], [255, 230, 80]], vy: 1 },
  },
  ocean: {
    name: 'Ocean floor',
    bg(x, y, W, H, t) {
      const g = y / H;
      let c = lerp3([20, 110, 150], [8, 50, 90], [4, 18, 40], g);
      const caus = Math.sin(x / 3 + t * 1.3) * Math.sin(y / 2 - t) + Math.sin((x - y) / 4 + t * 0.7);
      if (caus > 1.1) c = mix(c, [150, 240, 255], (caus - 1.1) * (1 - g) * 0.7);
      if (g > 0.9) c = mix([190, 170, 110], [120, 100, 60], (g - 0.9) * 10);
      return c;
    },
    fx(cv, W, H, t, hype) {
      for (let x = 2; x < W; x += 7) for (let j = 1; j < 6 + (x % 4); j++) cv.set(x + Math.round(Math.sin(t * 1.5 + j / 2 + x) * j / 3), H - 2 - j, ')', [40, 160 + j * 8, 90], null);
      for (let k = 0; k < 20 + hype * 30; k++) { const [x, y] = part(k, t, W, H, -4, 0, 8); cv.set(x + Math.sin(t * 3 + k), y, k % 3 ? '°' : 'o', [180, 240, 255], null); }
      const fish = [['><>', 5], ['<><', -4], ['><((°>', 3]];
      fish.forEach(([f, v], k) => { const x = ((t * v + k * 40) % (W + 10) + W + 10) % (W + 10) - 5, y = H * (0.2 + k * 0.18); cv.text(x, y, f, [[255, 170, 60], [255, 220, 90], [120, 220, 255]][k], null, true); });
    },
    frame: (i, t) => [i % 2 ? '◦' : '○', mix([90, 220, 230], [255, 255, 255], (Math.sin(t * 3 + i / 2) + 1) / 3)],
    rain: { ch: ['○', '°', '●'], col: [[240, 240, 255], [150, 230, 255], [255, 220, 120]], vy: -1 },
  },
  samurai: {
    name: 'Moonlit garden',
    bg(x, y, W, H, t) {
      const g = y / H, moon = Math.hypot((x - W * 0.72) / 2, y - H * 0.28);
      if (moon < 5) return mix([255, 245, 220], [230, 210, 180], moon / 5);
      const sky = mix([14, 12, 36], [50, 24, 50], g);
      if (moon < 9) return mix([110, 90, 110], sky, (moon - 5) / 4);
      if (g > 0.85) return [16, 10, 14];
      return sky;
    },
    fx(cv, W, H, t, hype) {
      for (const bx of [2, 6, W - 4, W - 8]) for (let y = 0; y < H; y++) cv.set(bx, y, y % 5 === 0 ? '╪' : '║', [50, 120 + (bx % 3) * 20, 60], null);
      for (let k = 0; k < 24 + hype * 30; k++) { const [x, y] = part(k, t, W, H, 2.5, 3, 12); cv.set(x + Math.sin(t * 2 + k) * 2, y, k % 3 ? '•' : '✿', mix([255, 170, 200], [255, 220, 235], hash(k, 1)), null); }
    },
    frame: (i, t) => [i % 6 === 0 ? '◆' : '━', i % 6 === 0 ? [255, 210, 80] : [190, 30, 40]],
    rain: { ch: ['✿', '•', '◆'], col: [[255, 170, 200], [255, 230, 240], [255, 210, 80]], vy: 1 },
  },
  saloon: {
    name: 'Frontier sunset',
    bg(x, y, W, H, t) {
      const g = y / H;
      if (g > 0.7) { const plank = (Math.floor(y) % 2 === 0) || (x + Math.floor(y) * 7) % 23 === 0; return plank ? [90, 56, 30] : [110, 70, 38]; }
      const mesa = H * (0.5 + 0.06 * Math.round(Math.sin(x / 8) + hash(Math.floor(x / 9), 2)));
      if (y > mesa) return [120, 50, 40];
      return lerp3([60, 30, 70], [230, 110, 60], [255, 190, 90], g / 0.7);
    },
    fx(cv, W, H, t, hype) {
      const tx = ((t * 7) % (W + 10)) - 5, ty = Math.round(H * 0.68 - Math.abs(Math.sin(t * 4)) * 2);
      cv.text(tx, ty, '@', [190, 150, 90], null, true);
      for (let k = 0; k < 18 + hype * 20; k++) { const [x, y] = part(k, t, W, H, -0.5, 6, 13); if (y > H * 0.5) cv.set(x, y, '·', [230, 190, 130], null); }
      for (const cx of [4, W - 6]) { cv.text(cx, H - 10, ' ▐█▌', [60, 140, 70], null); cv.text(cx, H - 9, '▐▌█▐▌', [60, 140, 70], null); cv.text(cx, H - 8, ' ▀█▀', [60, 140, 70], null); for (let j = 7; j > 4; j--) cv.set(cx + 2, H - j, '█', [60, 140, 70], null); }
    },
    frame: (i, t) => [i % 4 === 0 ? '✶' : '═', i % 4 === 0 ? [255, 210, 80] : [140, 90, 50]],
    rain: { ch: ['●', '◆', '✶'], col: [[255, 210, 60], [255, 240, 170], [230, 180, 60]], vy: 1 },
  },
  fruit: {
    name: 'Arcade',
    bg(x, y, W, H, t) {
      const chk = (Math.floor(x / 4 + t) + Math.floor(y / 2)) % 2;
      return mix(chk ? [40, 10, 60] : [20, 6, 40], [255, 60, 120], 0.08 + 0.06 * Math.sin(t * 2 + y / 4));
    },
    fx(cv, W, H, t, hype) {
      const fr = [['●', [255, 60, 60]], ['●', [255, 160, 40]], ['●', [255, 230, 60]], ['♥', [255, 90, 140]], ['●', [120, 220, 80]]];
      for (let k = 0; k < 14 + hype * 20; k++) { const x = hash(k, 21) * W, y = H - 2 - Math.abs(Math.sin(t * (1.5 + hash(k, 3)) + k)) * H * 0.5; cv.set(x, y, fr[k % 5][0], fr[k % 5][1], null, true); }
    },
    frame: (i, t) => ['●', [[255, 60, 60], [255, 230, 60], [120, 220, 80]][(i + Math.floor(t * 8)) % 3]],
    rain: { ch: ['●', '♥', '7'], col: [[255, 60, 60], [255, 230, 60], [120, 220, 80]], vy: 1 },
  },
};

function scene(id) { return SCENES[id] || null; }

// paint the world behind the reels (only the top tH rows)
function drawScene(cv, m, W, H, t, { free = false, hype = 0 } = {}) {
  const sc = SCENES[m.id];
  if (!sc) return false;
  const still = T.still;
  const tt = still ? 0 : t;
  // the backdrop changes many cells, so it steps a few times a second (fewer for
  // browser/SSH players, whose screen travels over the network); particles stay smooth
  const fps = process.env.HOLDEM_REMOTE ? 2 : 6, tb = Math.floor(tt * fps) / fps;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = sc.bg(x, y, W, H, tb);
    if (free) c = mix(c, m.colors.accent, 0.18 + 0.06 * Math.sin(tb * 3 + y / 3));
    cv.set(x, y, ' ', null, c);
  }
  if (!still) sc.fx(cv, W, H, tt, hype);
  return true;
}

module.exports = { SCENES, scene, drawScene };
