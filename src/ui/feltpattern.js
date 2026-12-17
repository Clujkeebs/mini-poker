'use strict';
// Every felt has its own weave, not just its own color: a subtle texture drawn into
// the cloth (brightness changes, sometimes a faint glyph). Cells are about twice as
// tall as wide, so x is halved before patterns are measured.
const PATTERN = {
  emerald: 'weave', royal: 'pinstripe', crimson: 'damask', violet: 'diamonds', midnight: 'stars', teal: 'waves',
  charcoal: 'herringbone', sand: 'dunes', forest: 'scales', burgundy: 'damask', rose: 'hearts', arctic: 'hex',
  gilded: 'sunburst', obsidian: 'hex', diamond: 'diamonds', aurora: 'aurora', noir: 'pinstripe', royale: 'suits',
  sapphire: 'diamonds', tangerine: 'waves', orchid: 'petals', graphite: 'brushed', solarflare: 'sunburst', immortal: 'aurora', starforged: 'stars', chipstack: 'suits',
  mint: 'pinstripe', plum: 'damask', copper: 'brushed', slate: 'grid', emeraldvip: 'suits', ocean2: 'caustics',
  dune: 'dunes', sakura: 'petals', glacier: 'hex', lava: 'lava', cosmos: 'stars', vault: 'grid', skyline: 'pinstripe',
  lagoon: 'caustics', northern: 'aurora', jackpot: 'sunburst', speakeasy: 'herringbone', sevens: 'diamonds', cove: 'caustics', moonlit: 'craters', magma: 'lava', diner: 'honeycomb', pier: 'waves', metro: 'grid', hotel: 'damask', savanna: 'dunes', highland: 'herringbone', clouds: 'waves', abyss: 'caustics', redplanet: 'craters', regal: 'damask', lunar: 'craters', brilliant: 'diamonds', crown: 'sunburst', nebula: 'aurora',
};
const LABEL = {
  weave: 'woven', pinstripe: 'pinstripe', damask: 'damask', diamonds: 'diamond lattice', stars: 'starfield', waves: 'waves',
  herringbone: 'herringbone', dunes: 'dunes', scales: 'scales', hearts: 'hearts', hex: 'honeycomb', sunburst: 'sunburst',
  aurora: 'aurora', suits: 'card suits', brushed: 'brushed metal', grid: 'grid', caustics: 'water light', petals: 'petals',
  lava: 'lava cracks', craters: 'craters',
};
const h2 = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x27d4eb2d; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const frac = v => v - Math.floor(v);

// returns { d: brightness change (-1..1), ch, a } for one felt cell
// x,y: cell; px,py: offset from the table center; t: seconds (for the few animated weaves)
function feltPattern(kind, x, y, px, py, t) {
  const u = px / 2, v = py; // square-ish units
  const r = Math.sqrt(u * u + v * v), ang = Math.atan2(v, u);
  switch (kind) {
    case 'weave': return { d: ((x + y) % 2 ? 0.035 : -0.035) + (x % 4 === 0 ? -0.03 : 0) };
    case 'pinstripe': return { d: x % 6 === 0 ? 0.09 : 0 };
    case 'brushed': return { d: (h2(0, y) - 0.5) * 0.12 + (h2(x >> 3, y) - 0.5) * 0.04 };
    case 'grid': return { d: x % 8 === 0 || y % 4 === 0 ? 0.07 : 0 };
    case 'herringbone': { const band = Math.floor(y / 2) % 2; return { d: ((x + (band ? y : -y)) % 4 === 0) ? 0.08 : 0 }; }
    case 'diamonds': { const a = frac((u + v) / 6), b = frac((u - v) / 6); return { d: a < 0.1 || b < 0.1 ? 0.1 : 0 }; }
    case 'hex': { const q = frac(u / 5 + (Math.floor(v / 3) % 2) * 0.5); return { d: q < 0.12 || v % 3 === 0 ? 0.08 : 0 }; }
    case 'scales': { const row = Math.floor(v / 2), cx = frac(u / 4 + (row % 2) * 0.5) - 0.5, cy = frac(v / 2); return { d: Math.abs(Math.hypot(cx * 4, cy * 2) - 1.6) < 0.35 ? 0.08 : 0 }; }
    case 'waves': return { d: Math.abs(Math.sin(u / 3 + Math.sin(v / 1.6) * 1.2) * 1 - frac(v / 3) * 2 + 1) < 0.25 ? 0.08 : 0 };
    case 'dunes': return { d: Math.sin(v * 1.1 + Math.sin(u / 5) * 2.2) * 0.07 };
    case 'sunburst': return { d: r < 3 ? 0 : Math.cos(ang * 20) > 0.93 ? 0.05 * Math.min(1, r / 12) : 0 };
    case 'damask': { const cx = frac(u / 8 + (Math.floor(v / 4) % 2) * 0.5) * 2 - 1, cy = frac(v / 4) * 2 - 1, k = Math.abs(cx) + Math.abs(cy) * 1.2; return { d: k > 0.55 && k < 0.85 ? 0.08 : k < 0.25 ? 0.05 : 0 }; }
    case 'suits': case 'hearts': case 'petals': {
      const gx = kind === 'suits' ? 10 : 8, gy = kind === 'suits' ? 4 : 3;
      if (((x % gx) === 0) && ((y % gy) === 0)) {
        const k = (Math.floor(x / gx) + Math.floor(y / gy)) % 4;
        return { d: 0, ch: kind === 'hearts' ? '♥' : kind === 'petals' ? (k % 2 ? '✿' : '·') : '♠♥♦♣'[k], a: 0.22 };
      }
      return { d: 0 };
    }
    case 'stars': {
      const s = h2(x, y);
      if (s > 0.975) { const tw = 0.5 + 0.5 * Math.sin(t * 2 + s * 40); return { d: 0, ch: s > 0.993 ? '✦' : '·', a: 0.2 + 0.3 * tw }; }
      return { d: (h2(x >> 2, y >> 1) - 0.5) * 0.08 };
    }
    case 'aurora': return { d: Math.sin(u / 6 + t * 0.6 + Math.sin(v / 2 + t * 0.4)) * 0.09 };
    case 'caustics': { const w = Math.sin(u / 2.2 + t * 1.1) + Math.sin((u + v * 1.6) / 2.6 - t * 0.8) + Math.sin(v / 1.3 + t * 0.5); return { d: w > 1.9 ? 0.12 : w > 1.4 ? 0.05 : 0 }; }
    case 'lava': { const w = Math.abs(Math.sin(u / 3.1 + Math.sin(v / 1.7) * 1.5) + Math.sin(v / 1.2 - u / 5)); return { d: w < 0.12 ? 0.22 + 0.08 * Math.sin(t * 2 + u) : -0.03 }; }
    case 'craters': { const cx = frac(u / 9 + (Math.floor(v / 5) % 2) * 0.37) - 0.5, cy = frac(v / 5) - 0.5, d = Math.hypot(cx * 9, cy * 5) * (0.7 + h2(Math.floor(u / 9), Math.floor(v / 5)) * 0.6); return { d: d < 1.2 ? -0.07 : d < 1.6 ? 0.06 : 0 }; }
    default: return { d: 0 };
  }
}
module.exports = { feltPattern, PATTERN, LABEL };
