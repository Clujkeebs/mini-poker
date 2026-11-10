'use strict';
const T = require('./theme');
const { mix, shade } = require('./screen');
const { RANK_CHARS, SUIT_CHARS } = require('../game/cards');

const SIZES = { lg: [7, 5], md: [5, 3], sm: [3, 1] };
const suitColor = s => (s === 1 || s === 2 ? T.cardRed : T.cardBlack);

function shadow(cv, x, y, w, h) {
  for (let j = 1; j <= h; j++) { const b = cv.getBg(x + w, y + j); cv.set(x + w, y + j, null, null, shade(b, 0.55)); }
  for (let i = 1; i < w; i++) { const b = cv.getBg(x + i, y + h); cv.set(x + i, y + h, null, null, shade(b, 0.6)); }
}

// opts: { dim, glow, frame: 'face'|'back'|'half'|'edge' }
function drawCard(cv, x, y, card, size = 'lg', opts = {}) {
  const [w, h] = SIZES[size];
  let frame = opts.frame || (card ? 'face' : 'back');
  if (opts.glow) cv.tint(x - 1, y - (size === 'sm' ? 0 : 1), w + 2, h + (size === 'sm' ? 0 : 2), T.gold, 0.55);
  if (size !== 'sm' && !opts.noShadow) shadow(cv, x, y, w, h);
  if (frame === 'edge') {
    const mx = x + Math.floor(w / 2);
    for (let j = 0; j < h; j++) cv.set(mx, y + j, '▐', T.cardEdge, cv.getBg(mx, y + j));
    return;
  }
  if (frame === 'half') {
    const nx = x + Math.floor(w / 4), nw = Math.max(1, w - Math.floor(w / 2));
    cv.fill(nx, y, nw, h, card ? T.cardFace : T.backA, size === 'sm' ? ' ' : '▚', card ? T.cardFace : T.backB);
    return;
  }
  if (frame === 'back' || !card) return drawBack(cv, x, y, size, opts);

  const face = opts.dim ? mix(T.cardFace, [120, 122, 128], 0.55) : T.cardFace;
  const col = opts.dim ? mix(suitColor(card.s), [120, 120, 130], 0.5) : suitColor(card.s);
  const rk = RANK_CHARS[card.r], st = SUIT_CHARS[card.s];
  cv.fill(x, y, w, h, face);
  if (size === 'sm') {
    cv.text(x, y, rk.padStart(2) + st, col, face, true);
    return;
  }
  if (size === 'md') {
    cv.text(x, y, rk + st, col, face, true);
    cv.set(x + 2, y + 1, st, col, face, true);
    const tail = rk + st;
    cv.text(x + w - tail.length, y + 2, tail, col, face, true);
    return;
  }
  // lg
  cv.text(x, y, rk, col, face, true);
  cv.set(x, y + 1, st, col, face, false);
  cv.text(x + w - rk.length, y + h - 1, rk, col, face, true);
  cv.set(x + w - 1, y + h - 2, st, col, face, false);
  if (card.r >= 11 && card.r <= 13) {
    // court card: framed portrait panel
    const pane = opts.dim ? mix([238, 218, 160], [120, 122, 128], 0.5) : [240, 222, 165];
    cv.fill(x + 2, y + 1, 3, 3, pane);
    cv.set(x + 3, y + 1, st, col, pane, false);
    cv.set(x + 3, y + 2, rk, col, pane, true);
    cv.set(x + 3, y + 3, st, col, pane, false);
  } else if (card.r === 14) {
    cv.set(x + 3, y + 2, st, col, face, true);
    cv.set(x + 2, y + 2, '·', mix(col, face, 0.5), face); cv.set(x + 4, y + 2, '·', mix(col, face, 0.5), face);
  } else {
    // pip pattern hint
    const n = card.r;
    const pips = n <= 3 ? [[3, 1], [3, 3], [3, 2]].slice(0, n) : n <= 5 ? [[2, 1], [4, 1], [2, 3], [4, 3], [3, 2]].slice(0, n) : [[2, 1], [4, 1], [2, 2], [4, 2], [2, 3], [4, 3], [3, 2]].slice(0, Math.min(7, n));
    for (const [px, py] of pips) cv.set(x + px, y + py, st, col, face, false);
  }
}

function drawBack(cv, x, y, size, opts = {}) {
  const [w, h] = SIZES[size];
  const A = opts.dim ? shade(T.backA, 0.6) : T.backA;
  const B = opts.dim ? shade(T.backB, 0.6) : T.backB;
  if (size === 'sm') { cv.text(x, y, '▚▚▚', B, A); return; }
  cv.fill(x, y, w, h, opts.dim ? shade(T.cardFace, 0.6) : T.cardFace);
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) cv.set(x + i, y + j, (i + j) % 2 ? '▚' : '▞', B, A);
  if (size === 'lg') cv.set(x + 3, y + 2, '◆', T.backLine, A, true);
}

function drawSlot(cv, x, y, size) {
  const [w, h] = SIZES[size];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const b = cv.getBg(x + i, y + j);
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    cv.set(x + i, y + j, null, null, edge ? shade(b, 0.82) : shade(b, 0.9));
  }
}

module.exports = { drawCard, drawBack, drawSlot, SIZES };
