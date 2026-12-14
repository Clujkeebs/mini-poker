'use strict';
const T = require('./theme');
const { mix, shade } = require('./screen');
const { RANK_CHARS, SUIT_CHARS } = require('../game/cards');

const SIZES = { xl: [9, 7], lg: [7, 5], md: [5, 3], sm: [3, 1] };
const GRAY = [120, 122, 128];

function shadow(cv, x, y, w, h) {
  for (let j = 1; j <= h; j++) { const b = cv.getBg(x + w, y + j); cv.set(x + w, y + j, null, null, shade(b, 0.5)); }
  for (let i = 1; i < w; i++) { const b = cv.getBg(x + i, y + h); cv.set(x + i, y + h, null, null, shade(b, 0.55)); }
}

// Rounded corners using quadrant blocks over whatever is underneath.
function corners(cv, x, y, w, h, top, bottom) {
  const c = [[x, y, '▗', top], [x + w - 1, y, '▖', top], [x, y + h - 1, '▝', bottom], [x + w - 1, y + h - 1, '▘', bottom]];
  for (const [cx, cy, ch, col] of c) cv.set(cx, cy, ch, col, cv._under ? cv._under(cx, cy) : null);
}

// Paper face with grain and a soft bevel: lit top-left edge, shaded bottom-right.
function paper(i, j, w, h, dim, card) {
  let c = faceRow(j, h, dim);
  const g = (((i * 73856093) ^ (j * 19349663) ^ ((card ? card.r * 31 + card.s : 7) * 83492791)) >>> 0) % 7 - 3;
  c = c.map(v => v + g * 0.8);
  if (i === w - 1 || j === h - 1) c = mix(c, [150, 148, 140], 0.22);
  else if (i === 0 || j === 0) c = mix(c, [255, 255, 255], 0.35);
  return c;
}

function faceRow(j, h, dim) {
  const c = mix(T.cardFace, T.cardFace2, h > 1 ? j / (h - 1) * 0.55 : 0);
  return dim ? mix(c, GRAY, 0.55) : c;
}

// Pip positions inside the art area
const PIPS_LG = {
  2: [[3, 1], [3, 3]], 3: [[3, 1], [3, 2], [3, 3]], 4: [[2, 1], [4, 1], [2, 3], [4, 3]],
  5: [[2, 1], [4, 1], [3, 2], [2, 3], [4, 3]], 6: [[2, 1], [4, 1], [2, 2], [4, 2], [2, 3], [4, 3]],
  7: [[2, 1], [4, 1], [3, 1], [2, 2], [4, 2], [2, 3], [4, 3]], 8: [[2, 1], [3, 1], [4, 1], [2, 2], [4, 2], [2, 3], [3, 3], [4, 3]],
  9: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3]], 10: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3]],
};
const PIPS_XL = {
  2: [[4, 1], [4, 5]], 3: [[4, 1], [4, 3], [4, 5]], 4: [[3, 1], [5, 1], [3, 5], [5, 5]],
  5: [[3, 1], [5, 1], [4, 3], [3, 5], [5, 5]], 6: [[3, 1], [5, 1], [3, 3], [5, 3], [3, 5], [5, 5]],
  7: [[3, 1], [5, 1], [4, 2], [3, 3], [5, 3], [3, 5], [5, 5]], 8: [[3, 1], [5, 1], [4, 2], [3, 3], [5, 3], [4, 4], [3, 5], [5, 5]],
  9: [[3, 1], [5, 1], [3, 2], [5, 2], [4, 3], [3, 4], [5, 4], [3, 5], [5, 5]],
  10: [[3, 1], [5, 1], [4, 2], [3, 2], [5, 2], [3, 4], [5, 4], [4, 4], [3, 5], [5, 5]],
};

function drawCard(cv, x, y, card, size = 'lg', opts = {}) {
  const [w, h] = SIZES[size];
  const frame = opts.frame || (card ? 'face' : 'back');
  if (opts.glow) {
    const pad = size === 'sm' ? 0 : 1;
    const pulse = 0.45 + (T.still ? 0 : 0.15 * Math.sin(Date.now() / 160));
    cv.tint(x - 1, y - pad, w + 2, h + pad * 2, T.gold, pulse);
  }
  // remember what's under the card so rounded corners blend in
  const under = {};
  for (const [cx, cy] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) under[cx + ',' + cy] = cv.getBg(cx, cy);
  cv._under = (cx, cy) => under[cx + ',' + cy];
  if (size !== 'sm' && !opts.noShadow && frame !== 'edge') shadow(cv, x, y, w, h);

  if (frame === 'edge') {
    const mx = x + Math.floor(w / 2);
    for (let j = 0; j < h; j++) cv.set(mx, y + j, '▐', T.cardEdge, cv.getBg(mx, y + j));
    return;
  }
  if (frame === 'half') {
    const nx = x + Math.floor(w / 4), nw = Math.max(1, w - 2 * Math.floor(w / 4));
    for (let j = 0; j < h; j++) cv.fill(nx, y + j, nw, 1, card ? faceRow(j, h) : T.back.a);
    return;
  }
  if (frame === 'back' || !card) return drawBack(cv, x, y, size, opts);

  const dim = !!opts.dim;
  const col = dim ? mix(T.suit[card.s], GRAY, 0.5) : T.suit[card.s];
  const rk = RANK_CHARS[card.r], st = SUIT_CHARS[card.s];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cv.set(x + i, y + j, ' ', null, paper(i, j, w, h, dim, card));
  const bg = (j) => faceRow(j, h, dim);

  if (size === 'sm') { cv.text(x, y, rk.padStart(2) + st, col, bg(0), true); return; }

  if (size === 'md') {
    cv.text(x + 1, y, rk + st, col, bg(0), true);
    cv.set(x + 2, y + 1, st, col, bg(1), true);
    const tail = st + rk;
    cv.text(x + w - 1 - tail.length, y + 2, tail, col, bg(2), true);
    corners(cv, x, y, w, h, bg(0), bg(h - 1));
    return;
  }

  // lg / xl: corner indices
  cv.text(x + 1, y, rk, col, bg(0), true);
  cv.set(x + 1, y + 1, st, col, bg(1));
  cv.text(x + w - 1 - rk.length, y + h - 1, rk, col, bg(h - 1), true);
  cv.set(x + w - 2, y + h - 2, st, col, bg(h - 2));
  corners(cv, x, y, w, h, bg(0), bg(h - 1));

  const isXL = size === 'xl';
  if (card.r >= 11 && card.r <= 13) drawCourt(cv, x, y, card, isXL, col, dim, bg);
  else if (card.r === 14 && isXL) {
    const art = BIG_SUIT[card.s];
    art.forEach((row, j) => [...row].forEach((chx, i) => { if (chx !== ' ') cv.set(x + 2 + i, y + 1 + j, chx, col, bg(1 + j)); }));
  } else if (card.r === 14) {
    const cx = x + Math.floor(w / 2), cy = y + Math.floor(h / 2);
    const orn = mix(col, bg(h >> 1), 0.55);
    cv.set(cx, cy, st, col, bg(h >> 1), true);
    cv.set(cx - 1, cy, '·', orn, bg(h >> 1)); cv.set(cx + 1, cy, '·', orn, bg(h >> 1));
    if (isXL) { cv.set(cx, cy - 1, '·', orn, bg((h >> 1) - 1)); cv.set(cx, cy + 1, '·', orn, bg((h >> 1) + 1)); cv.set(cx - 2, cy, '─', orn, bg(h >> 1)); cv.set(cx + 2, cy, '─', orn, bg(h >> 1)); }
  } else {
    const pips = (isXL ? PIPS_XL : PIPS_LG)[card.r] || [];
    for (const [px, py] of pips) cv.set(x + px, y + py, st, col, bg(py), isXL);
  }
}

function drawCourt(cv, x, y, card, isXL, col, dim, bg) {
  const gold = dim ? mix([200, 150, 40], GRAY, 0.5) : [196, 146, 36];
  const pane = dim ? mix([242, 226, 176], GRAY, 0.5) : [244, 228, 178];
  const robe = dim ? mix(col, GRAY, 0.3) : col;
  const crown = card.r === 13 ? '▲▲▲' : card.r === 12 ? '▲◆▲' : ' ◆ ';
  const letter = RANK_CHARS[card.r], st = SUIT_CHARS[card.s];
  if (!isXL) {
    cv.fill(x + 2, y + 1, 3, 3, pane);
    cv.text(x + 2, y + 1, crown, gold, pane, true);
    cv.set(x + 3, y + 2, letter, col, pane, true);
    cv.text(x + 2, y + 3, '╱' + st + '╲', robe, pane, true);
    return;
  }
  // XL: double-headed court card like a real deck (mirrored top/bottom)
  const px = x + 2, py = y + 1;
  const pane2 = dim ? mix([228, 206, 150], GRAY, 0.5) : [232, 210, 150];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) cv.set(px + i, py + j, ' ', null, j === 2 ? pane2 : pane);
  cv.set(px, py, '▗', gold, pane); cv.set(px + 4, py, '▖', gold, pane);
  cv.text(px + 1, py, crown, gold, pane, true);
  cv.text(px, py + 1, '▐', gold, pane); cv.set(px + 2, py + 1, letter, col, pane, true); cv.set(px + 4, py + 1, '▌', gold, pane);
  cv.set(px + 1, py + 1, '◖', robe, pane); cv.set(px + 3, py + 1, '◗', robe, pane);
  cv.text(px, py + 2, '═' + st + '═' + st + '═', gold, pane2, true);
  cv.set(px + 1, py + 2, st, robe, pane2, true); cv.set(px + 3, py + 2, st, robe, pane2, true);
  cv.text(px, py + 3, '▐', gold, pane); cv.set(px + 1, py + 3, '◖', robe, pane); cv.set(px + 2, py + 3, letter, col, pane, true); cv.set(px + 3, py + 3, '◗', robe, pane); cv.set(px + 4, py + 3, '▌', gold, pane);
  const crownDown = card.r === 13 ? '▼▼▼' : card.r === 12 ? '▼◆▼' : ' ◆ ';
  cv.set(px, py + 4, '▝', gold, pane); cv.set(px + 4, py + 4, '▘', gold, pane);
  cv.text(px + 1, py + 4, crownDown, gold, pane, true);
}

// Big suit art for XL aces (5 wide × 3 tall)
const BIG_SUIT = [
  ['  ▄  ', ' ▟█▙ ', '▟███▙', '▀▀█▀▀', ' ▄█▄ '],   // ♠
  ['▗▄ ▄▖', '█████', '▜███▛', ' ▜█▛ ', '  ▀  '],   // ♥
  ['  ▄  ', ' ▟█▙ ', '▐███▌', ' ▜█▛ ', '  ▀  '],   // ♦
  [' ▟█▙ ', '▄▜█▛▄', '█████', '▀▀█▀▀', ' ▄█▄ '],   // ♣
];

function drawBack(cv, x, y, size, opts = {}) {
  const [w, h] = SIZES[size];
  const B = T.back;
  const dimF = c => (opts.dim ? shade(c, 0.55) : c);
  const t = Date.now() / 1000;
  const sheenAt = (i, j) => {
    if (!T.animations) return 0;
    const d = ((x + i) + (y + j) * 2 - t * 22) % 60;
    const dd = d < 0 ? d + 60 : d;
    return dd < 3 ? (1 - Math.abs(dd - 1.5) / 1.5) * 0.35 : 0;
  };
  const cellBg = (i, j, iw, ih) => {
    let c;
    if (B.pattern === 'gradient') c = mix(B.a, B.b, (i / Math.max(1, iw - 1)) * 0.5 + (j / Math.max(1, ih - 1)) * 0.5);
    else if (B.pattern === 'checker') c = (i + j) % 2 ? B.a : mix(B.a, B.b, 0.6);
    else c = B.a;
    return dimF(mix(c, [255, 255, 255], sheenAt(i, j)));
  };
  if (size === 'sm') {
    for (let i = 0; i < 3; i++) cv.set(x + i, y, B.pattern === 'lattice' ? (i % 2 ? '╲' : '╱') : '▚', dimF(mix(B.b, B.line, 0.35)), cellBg(i, 0, 3, 1));
    return;
  }
  // white border with rounded corners
  for (let j = 0; j < h; j++) cv.fill(x, y + j, w, 1, dimF(faceRow(j, h)));
  corners(cv, x, y, w, h, dimF(faceRow(0, h)), dimF(faceRow(h - 1, h)));
  const iw = w - 2, ih = h - 2;
  for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) {
    const bg = cellBg(i, j, iw, ih);
    let ch = ' ', fg = dimF(mix(bg, B.line, 0.45));
    switch (B.pattern) {
      case 'lattice': ch = (i + j) % 2 ? '╲' : '╱'; break;
      case 'checker': ch = (i + j) % 2 ? '▚' : '▞'; fg = dimF(mix(B.b, B.a, 0.3)); break;
      case 'diamond': ch = (i + j) % 2 ? '·' : '◇'; fg = dimF(mix(bg, B.line, 0.7)); break;
      case 'gradient': ch = '░'; fg = dimF(mix(bg, [255, 255, 255], 0.25)); break;
      case 'waves': ch = (i + j * 2) % 4 < 2 ? '∼' : '≈'; fg = dimF(mix(bg, B.line, 0.55)); break;
      case 'stars': { const h = ((i * 7 + j * 13) * 2654435761 >>> 0) % 7; ch = h === 0 ? '✦' : h === 3 ? '·' : ' '; fg = dimF(mix(bg, B.line, h === 0 ? 0.85 : 0.5)); break; }
      case 'scales': ch = j % 2 ? (i % 2 ? '◡' : ' ') : (i % 2 ? ' ' : '◡'); fg = dimF(mix(bg, B.line, 0.6)); break;
      case 'rays': { const a = Math.atan2(j - (ih - 1) / 2, (i - (iw - 1) / 2) / 2); ch = ' '; fg = bg; const band = Math.floor((a + Math.PI) / (Math.PI / 6)) % 2; cv.set(x + 1 + i, y + 1 + j, ' ', fg, dimF(mix(bg, B.line, band ? 0.22 : 0))); continue; }
      case 'circuit': ch = (i % 3 === 0 && j % 2 === 0) ? '┼' : j % 2 === 0 ? '─' : i % 3 === 0 ? '│' : ' '; fg = dimF(mix(bg, B.line, 0.5)); break;
      case 'damask': ch = (i + j) % 4 === 0 ? '❖' : (i + j) % 2 ? '·' : ' '; fg = dimF(mix(bg, B.line, 0.6)); break;
    }
    // inner frame on bigger cards
    if (size === 'xl' && (i === 0 || j === 0 || i === iw - 1 || j === ih - 1)) {
      ch = (i === 0 || i === iw - 1) ? (j === 0 ? (i === 0 ? '╭' : '╮') : j === ih - 1 ? (i === 0 ? '╰' : '╯') : '│') : '─';
      fg = dimF(B.line);
    }
    cv.set(x + 1 + i, y + 1 + j, ch, fg, bg);
  }
  if (size !== 'md') {
    const cx = x + Math.floor(w / 2), cy = y + Math.floor(h / 2);
    const em = B.mark || (B.pattern === 'diamond' ? '♠' : '◆'); // casinos stamp their own emblem
    cv.set(cx, cy, em, dimF(B.emblem), cellBg(Math.floor(iw / 2), Math.floor(ih / 2), iw, ih), true);
    if (size === 'xl') { cv.set(cx - 1, cy, '◂', dimF(B.emblem), cellBg(1, 1, iw, ih)); cv.set(cx + 1, cy, '▸', dimF(B.emblem), cellBg(1, 1, iw, ih)); }
  }
}

function drawSlot(cv, x, y, size) {
  const [w, h] = SIZES[size];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const b = cv.getBg(x + i, y + j);
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    cv.set(x + i, y + j, null, null, edge ? shade(b, 0.84) : shade(b, 0.92));
  }
}

module.exports = { drawCard, drawBack, drawSlot, SIZES };
