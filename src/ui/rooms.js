'use strict';
// The room around the table: every casino has its own surroundings (drawn before the table,
// so only the edges of the screen show it). Kept dark and low-contrast so the table stays the star.
const { mix, shade } = require('./screen');

const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return (h & 0xffff) / 0xffff; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// base: a soft spotlight vignette in the room's two colours
function vignette(cv, L, dark, lit) {
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const vx = (x - L.cx) / L.W, vy = (y - L.cy) / L.H;
    const v = 1 - Math.min(1, Math.sqrt(vx * vx + vy * vy) * 1.3);
    cv.set(x, y, ' ', null, mix(dark, lit, v * 0.9));
  }
}
const ink = (cv, x, y, ch, fg, k = 1) => { if (x < 0 || y < 0 || x >= cv.w || y >= cv.h) return; const b = cv.getBg(x, y); cv.set(x, y, ch, mix(b, fg, k), b); };
const tint = (cv, x, y, c, k) => { if (x < 0 || y < 0 || x >= cv.w || y >= cv.h) return; cv.set(x, y, null, null, mix(cv.getBg(x, y), c, k)); };

const ROOMS = {
  lounge(cv, L) { // warm wall with sconces
    vignette(cv, L, [6, 6, 12], [26, 24, 40]);
    for (const sx of [0.08, 0.92]) for (const sy of [0.22, 0.72]) {
      const x0 = Math.round(cv.w * sx), y0 = Math.round(L.tH * sy);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -6; dx <= 6; dx++) { const d = Math.sqrt(dx * dx / 4 + dy * dy); if (d < 3.2) tint(cv, x0 + dx, y0 + dy, [255, 190, 110], 0.12 * (1 - d / 3.2)); }
      ink(cv, x0, y0, '▾', [255, 210, 140], 0.6);
    }
  },
  brick(cv, L) { // basement: bare bricks and one hanging bulb
    vignette(cv, L, [10, 8, 8], [34, 26, 24]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const off = (y % 2) * 3, mortar = y % 2 === 0 ? false : false;
      if ((x + off) % 6 === 0 || mortar) tint(cv, x, y, [0, 0, 0], 0.35);
      else tint(cv, x, y, [90, 40, 30], 0.10 + hash(Math.floor((x + off) / 6), y) * 0.08);
    }
    const bx = Math.round(cv.w * 0.5); for (let dy = 0; dy < 1; dy++) ink(cv, bx, dy, '┃', [80, 80, 80], 0.6);
  },
  water(cv, L, t, opts = {}) { // river / sea: ripples that drift sideways
    vignette(cv, L, opts.dark || [4, 10, 20], opts.lit || [14, 34, 56]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const w = Math.sin(x * 0.35 + y * 1.7 - t * 1.2) + Math.sin(x * 0.11 - y * 0.6 + t * 0.7);
      if (w > 1.45) ink(cv, x, y, '~', opts.foam || [120, 190, 230], 0.42);
      else if (w > 1.2) ink(cv, x, y, '·', opts.foam || [120, 190, 230], 0.3);
    }
    if (opts.moon) { const mx = Math.round(cv.w * 0.88), my = 2; ink(cv, mx, my, '●', [250, 245, 220], 0.9); for (let y = my + 2; y < cv.h; y += 2) ink(cv, mx + Math.round(Math.sin(y + t) * 1.5), y, '─', [250, 240, 200], 0.25); }
  },
  beach(cv, L, t) { // gold coast / island: sunlit sand fading into surf
    vignette(cv, L, [30, 22, 12], [70, 54, 30]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const surf = y / cv.h > 0.5 + 0.08 * Math.sin(x * 0.12 + t * 0.8);
      if (surf) tint(cv, x, y, [20, 120, 140], 0.35);
      if (hash(x, y) > 0.96) ink(cv, x, y, '·', surf ? [200, 250, 255] : [255, 230, 170], 0.4);
    }
    ink(cv, Math.round(cv.w * 0.07), 2, '☼', [255, 220, 120], 0.9);
  },
  deco(cv, L) { // art-deco gold fans on velvet (Monte Carlo, Gala, Palace, Billion Club)
    vignette(cv, L, [10, 4, 10], [34, 16, 30]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const cx = Math.floor(x / 8) * 8 + 4 + (Math.floor(y / 4) % 2) * 4, cy = Math.floor(y / 4) * 4 + 4;
      const dx = (x - cx) / 2, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (dy <= 0 && Math.abs(d - 3) < 0.5) ink(cv, x, y, '·', [220, 180, 90], 0.35);
    }
  },
  neon(cv, L, t) { // neon alley: perspective grid and flickering tubes
    vignette(cv, L, [6, 2, 14], [26, 8, 40]);
    const hz = Math.round(cv.h * 0.55);
    for (let y = hz; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const p = (y - hz + 1), gx = ((x - cv.w / 2) / p) * 6;
      if (Math.abs(gx - Math.round(gx)) < 0.06 * p / 2 || (y - hz) % 3 === Math.floor(t * 3) % 3) tint(cv, x, y, [255, 40, 200], 0.12);
    }
    const flick = Math.sin(t * 17) > -0.8 ? 1 : 0.3;
    for (let x = 2; x < cv.w - 2; x++) { if (x % 40 < 14) ink(cv, x, 1, '━', [255, 60, 190], 0.5 * flick); if ((x + 20) % 40 < 14) ink(cv, x, cv.h - 2, '━', [60, 220, 255], 0.45); }
  },
  desert(cv, L, t) { // oasis: night dunes under stars
    vignette(cv, L, [10, 8, 20], [44, 30, 40]);
    for (let x = 0; x < cv.w; x++) {
      const top = Math.round(cv.h * (0.62 + 0.1 * Math.sin(x * 0.07) + 0.05 * Math.sin(x * 0.19)));
      for (let y = top; y < cv.h; y++) tint(cv, x, y, [150, 90, 40], 0.22 + (y - top) * 0.01);
      for (let y = 0; y < top; y++) if (hash(x, y) > 0.985) ink(cv, x, y, hash(y, x) > 0.5 ? '·' : '✦', [255, 240, 200], 0.3 + 0.3 * Math.sin(t * 2 + x));
    }
  },
  sakura(cv, L, t) { // tokyo: falling cherry blossoms
    vignette(cv, L, [14, 6, 12], [44, 20, 34]);
    for (let i = 0; i < Math.round(cv.w * cv.h / 70); i++) {
      const sp = 0.6 + hash(i, 7) * 0.8, x = Math.round((hash(i, 1) * cv.w + Math.sin(t * 0.8 + i) * 3 + t * 2 * sp) % cv.w), y = Math.round((hash(i, 2) * cv.h + t * 2.5 * sp) % cv.h);
      ink(cv, x, y, hash(i, 3) > 0.5 ? '❀' : '·', [255, 170, 200], 0.55);
    }
  },
  snow(cv, L, t) { // alpine: snowfall and a timber wall
    vignette(cv, L, [10, 14, 22], [36, 46, 64]);
    for (let i = 0; i < Math.round(cv.w * cv.h / 45); i++) {
      const sp = 0.5 + hash(i, 9) * 1.2, x = Math.round((hash(i, 4) * cv.w + Math.sin(t + i) * 2) % cv.w), y = Math.round((hash(i, 5) * cv.h + t * 3 * sp) % cv.h);
      ink(cv, x, y, sp > 1.2 ? '❄' : '·', [235, 245, 255], 0.5);
    }
  },
  steel(cv, L) { // vault / high limit: riveted steel plates
    vignette(cv, L, [8, 9, 12], [34, 36, 44]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      if (y % 6 === 0 || x % 16 === 0) tint(cv, x, y, [0, 0, 0], 0.3);
      else if ((y % 6 === 1 || y % 6 === 5) && (x % 16 === 2 || x % 16 === 14)) ink(cv, x, y, '•', [160, 165, 180], 0.35);
    }
  },
  space(cv, L, t, opts = {}) { // orbital / lunar / crown: twinkling stars, a planet or the moon
    vignette(cv, L, [2, 2, 8], opts.lit || [18, 12, 40]);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const h = hash(x, y); if (h < 0.975) continue;
      const tw = 0.3 + 0.5 * Math.max(0, Math.sin(t * (1 + h * 3) + x * 7 + y));
      ink(cv, x, y, h > 0.995 ? '✦' : h > 0.988 ? '+' : '·', [220, 225, 255], tw);
    }
    const px = Math.round(cv.w * 0.9), py = Math.round(cv.h * 0.18), r = 3;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r * 2; dx <= r * 2; dx++) { const d = Math.sqrt(dx * dx / 4 + dy * dy); if (d <= r) tint(cv, px + dx, py + dy, opts.planet || [170, 120, 255], 0.45 * (1 - d / (r + 1)) + 0.1); }
    if (opts.ring) for (let dx = -r * 3; dx <= r * 3; dx++) ink(cv, px + dx, py + Math.round(dx / 7), '─', [240, 210, 140], 0.4);
  },
  lava(cv, L, t) { // legends: rising embers over a dark forge
    vignette(cv, L, [14, 4, 2], [50, 14, 6]);
    for (let x = 0; x < cv.w; x++) tint(cv, x, cv.h - 1, [255, 90, 20], 0.25 + 0.1 * Math.sin(x * 0.4 + t * 3));
    for (let i = 0; i < Math.round(cv.w * cv.h / 60); i++) {
      const sp = 0.6 + hash(i, 6), x = Math.round((hash(i, 1) * cv.w + Math.sin(t * 1.5 + i) * 2) % cv.w), y = cv.h - 1 - Math.round((hash(i, 2) * cv.h + t * 3 * sp) % cv.h);
      ink(cv, x, y, '·', [255, 160 + Math.round(hash(i, 3) * 80), 60], 0.6 * (y / cv.h) + 0.1);
    }
  },
  skyline(cv, L, t) { // dubai: tower silhouettes with lit windows at dusk
    vignette(cv, L, [10, 14, 30], [50, 40, 60]);
    for (let x = 0; x < cv.w; x++) {
      const b = Math.floor(x / 5), h = Math.round(cv.h * (0.25 + hash(b, 1) * 0.45)) + (b % 9 === 4 ? 6 : 0), top = cv.h - h;
      for (let y = top; y < cv.h; y++) {
        tint(cv, x, y, [4, 6, 12], 0.55);
        if (x % 5 !== 0 && y % 2 === 0 && hash(x, y) > 0.55) ink(cv, x, y, '▪', [255, 210, 130], 0.18 + 0.1 * Math.sin(t * 0.5 + x * y));
      }
    }
  },
};

// which room each place uses (anything not listed gets the classic lounge)
const ROOM_OF = {
  basement: ['brick'], riverside: ['water'], goldcoast: ['beach'], montecarlo: ['deco'], yacht: ['water', { moon: true, dark: [2, 6, 16], lit: [10, 24, 52] }],
  neonalley: ['neon'], oasis: ['desert'], riverboat: ['water', { dark: [8, 10, 8], lit: [24, 34, 28], foam: [160, 200, 160] }], tokyo: ['sakura'], alpine: ['snow'],
  palace: ['deco'], highlimit: ['steel'], thevault: ['steel'], orbital: ['space', { ring: true }], legends: ['lava'],
  truckstop: ['brick'], boardwalk: ['beach'], cityclub: ['skyline'], grandhotel: ['deco'], safari: ['desert'], castle: ['brick'], zeppelin: ['skyline'], deepsea: ['water', { dark: [0, 8, 20], lit: [4, 30, 60] }], mars: ['space', { planet: [220, 90, 50], lit: [30, 8, 4] }],
  aurora: ['snow'], speakeasy: ['brick'], luckysevens: ['deco'], piratecove: ['water', { dark: [4, 14, 18], lit: [12, 40, 48] }], moongarden: ['space', { planet: [235, 235, 250], lit: [10, 12, 30] }], volcano: ['lava'], dubai: ['skyline'], island: ['beach'], gala: ['deco'], lunar: ['space', { planet: [220, 220, 235], lit: [14, 14, 26] }], billion: ['deco'], crown: ['space', { ring: true, planet: [255, 200, 90], lit: [24, 8, 44] }],
  spin: ['neon'], spin25k: ['skyline'], spin1m: ['space', { ring: true, planet: [255, 200, 90], lit: [24, 8, 44] }], bounty: ['desert'], crash: ['space'], 'sng-4': ['deco'], 'sng-3': ['deco'], freeroll: ['lounge'],
};

function drawRoom(cv, L, venue) {
  const [name, opts] = ROOM_OF[venue] || ['lounge'];
  const t = Date.now() / 1000;
  (ROOMS[name] || ROOMS.lounge)(cv, L, t, opts || {});
}
const roomOf = venue => (ROOM_OF[venue] || ['lounge'])[0];

module.exports = { drawRoom, roomOf, ROOMS, ROOM_OF };
void shade; void clamp;
