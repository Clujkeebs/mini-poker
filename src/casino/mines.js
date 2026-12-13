'use strict';
// Mines: 5×5 grid. Reveal safe tiles to grow the multiplier; cash out before you hit a mine. 99% payback.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');
const { shuffle } = require('../game/cards');

const N = 25, EDGE = 0.99;
const MINE_OPTS = [1, 3, 5, 10, 24];
function multiplier(mines, revealed) {
  let m = 1;
  for (let i = 0; i < revealed; i++) m *= (N - i) / (N - mines - i);
  return Math.floor(m * EDGE * 100) / 100;
}

class MinesScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'mines', title: 'Mines' }, o));
    this.winSound = 'cashout';
    this.mines = 3; this.state = 'betting'; this.cur = 12;
    this.board = null; this.revealed = new Set();
    this.helpHint = 'arrows + Enter reveal · C cash out · ? help';
  }
  helpLines() {
    return ['Mines: the grid hides gems and mines. Every gem you find raises your multiplier.',
      'Hit a mine and you lose the bet. Cash out any time to lock in your winnings.',
      'More mines = bigger multipliers. Payback is 99%.', '',
      '←→ (before starting) bet · ↑↓ number of mines · Space start',
      'Arrows move · Enter / click reveals a tile · C cashes out'];
  }
  start() {
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    const pos = shuffle([...Array(N).keys()]).slice(0, this.mines);
    this.board = new Set(pos); this.revealed = new Set(); this.state = 'playing'; this.boom = null;
    sound.play('shuffle', { gain: 0.5 });
  }
  reveal(i) {
    if (this.state !== 'playing' || this.revealed.has(i)) return;
    if (this.board.has(i)) {
      this.boom = i; this.state = 'over';
      sound.play('boom');
      this.net = this.settle(this.bet, 0);
      this.finishedAt = Date.now();
      return;
    }
    this.revealed.add(i);
    sound.play('gem', { step: this.revealed.size - 1, minGap: 0 });
    if (this.revealed.size === N - this.mines) this.cashout();
  }
  cashout() {
    if (this.state !== 'playing' || !this.revealed.size) return;
    const pay = payout(this.bet, multiplier(this.mines, this.revealed.size));
    this.net = this.settle(this.bet, pay);
    if (multiplier(this.mines, this.revealed.size) >= 50) this.profile.unlock('h_mines');
    this.state = 'over'; this.finishedAt = Date.now();
  }
  finishNow() { this.cashout(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state !== 'playing') {
      if (K === 'left') this.stepBet(-1);
      else if (K === 'right') this.stepBet(1);
      else if (K === 'up' || K === 'down') { let i = MINE_OPTS.indexOf(this.mines); i = Math.max(0, Math.min(MINE_OPTS.length - 1, i + (K === 'up' ? 1 : -1))); this.mines = MINE_OPTS[i]; sound.play('click'); }
      else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.start();
      return;
    }
    const r = Math.floor(this.cur / 5), c = this.cur % 5;
    if (K === 'left') this.cur = r * 5 + Math.max(0, c - 1);
    else if (K === 'right') this.cur = r * 5 + Math.min(4, c + 1);
    else if (K === 'up') this.cur = Math.max(0, r - 1) * 5 + c;
    else if (K === 'down') this.cur = Math.min(4, r + 1) * 5 + c;
    else if (K === 'enter' || K === 'space') this.reveal(this.cur);
    else if (K === 'c') this.cashout();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    // a dark crystal cave: rock speckles and a faint teal glow behind the grid
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) {
      const g = Math.max(0, 1 - Math.hypot((x - W / 2) / (W * 0.45), (y - tH / 2) / (tH * 0.7)));
      const n = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      cv.set(x, y, n % 37 === 0 ? '·' : ' ', [60, 70, 90], mix(mix([16, 18, 26], [6, 7, 12], y / tH), [20, 70, 80], g * 0.3));
    }
    const big = H >= 30;
    const tw = big ? 9 : 7, th = big ? 4 : 3;
    const gx = Math.round(W / 2 - (5 * (tw + 1)) / 2), gy = Math.max(2, Math.round((tH - 5 * th) / 2));
    cv.center(gy - 1, 'M  I  N  E  S', T.cyan, null, true);
    const showAll = this.state === 'over';
    for (let i = 0; i < N; i++) {
      const r = Math.floor(i / 5), c = i % 5, x = gx + c * (tw + 1), y = gy + r * th;
      const isMine = this.board && this.board.has(i), open = this.revealed.has(i);
      const sel = this.state === 'playing' && this.cur === i;
      let bg = [58, 62, 78], label = '', fg = T.white;
      if (open) { bg = [18, 96, 84]; label = big ? '◆◆◆' : '◆'; fg = mix([120, 255, 220], [255, 255, 255], 0.3 + 0.3 * Math.sin(now / 200 + i)); }
      else if (showAll && isMine) { bg = this.boom === i ? (Math.floor(now / 140) % 2 ? [240, 60, 40] : [180, 30, 30]) : [80, 28, 36]; label = big ? '✸ ✸' : '✸'; fg = [255, 220, 110]; }
      else if (showAll) { bg = [34, 44, 56]; label = '◇'; fg = [90, 140, 130]; }
      if (sel) bg = mix(bg, [255, 255, 255], 0.28 + 0.1 * Math.sin(now / 150));
      cv.fill(x, y, tw, th - 1, bg);
      // bevel: light top edge on closed stones, dark shadow underneath
      if (!open && !showAll) for (let k = 0; k < tw; k++) cv.set(x + k, y, '▔', mix(bg, [255, 255, 255], 0.35), bg);
      for (let k = 0; k < tw; k++) cv.set(x + k, y + th - 1, '▀', shade(bg, 0.55), null);
      if (label) cv.text(x + Math.floor((tw - [...label].length) / 2), y + Math.floor((th - 1) / 2), label, fg, bg, true);
      for (let j = 0; j < th; j++) addHot(x, y + j, tw, null, () => { if (this.state === 'playing') { this.cur = i; this.reveal(i); } });
    }
    // side info
    const ix = gx + 5 * (tw + 1) + 3;
    const mult = this.state === 'playing' ? multiplier(this.mines, this.revealed.size) : 0;
    const nextM = multiplier(this.mines, this.revealed.size + 1);
    if (ix + 22 < W) {
      const cw = Math.min(26, W - ix - 1), left = N - this.revealed.size, safe = left > 0 ? (left - this.mines) / left : 0;
      cv.fill(ix - 1, gy - 1, cw, 5 * th + 1, [14, 18, 28]);
      cv.text(ix, gy, `✸ ${this.mines} mines   ◆ ${this.revealed.size} gems`, [230, 230, 240], null, true);
      if (this.state === 'playing') {
        const pct = Math.round(safe * 100);
        cv.text(ix, gy + 2, 'Next tile safe:', T.gray);
        const bw = cw - 8;
        for (let k = 0; k < bw; k++) cv.set(ix + k, gy + 3, '█', k < Math.round(bw * safe) ? mix([220, 70, 60], [80, 220, 120], safe) : [40, 44, 56], null);
        cv.text(ix + bw + 1, gy + 3, `${pct}%`, T.white, null, true);
        cv.text(ix, gy + 5, 'Multiplier ladder', T.gold, null, true);
        for (let k = 0; k < Math.min(5, N - this.mines - this.revealed.size + 1) && gy + 6 + k < gy + 5 * th - 1; k++) {
          const m = multiplier(this.mines, this.revealed.size + k), now0 = k === 0;
          cv.text(ix, gy + 6 + k, `${now0 ? '▶ now ' : `  +${k} gem${k > 1 ? 's' : ''}`.padEnd(6)}`.padEnd(10) + `×${m.toFixed(2)}`, now0 ? T.gold : [170, 180, 195], null, now0);
        }
      } else {
        ['Find gems, dodge mines.', '', 'Each gem raises the', 'multiplier. Cash out (C)', 'any time to keep it.', '', 'More mines = bigger', 'multipliers, more risk.']
          .forEach((l, k) => { if (gy + 2 + k < gy + 5 * th - 1) cv.text(ix, gy + 2 + k, l, [170, 185, 200]); });
      }
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    if (this.state === 'playing') {
      let x = ax;
      x += button(cv, x, tH + 2, '⏎', 'Reveal', T.cyan);
      button(cv, x, tH + 2, 'C', `Cash out $${fmt(payout(this.bet, mult))}`, T.green, this.revealed.size > 0);
      cv.text(ax, tH + 1, `BET $${fmt(this.bet)} · ${this.mines} mines`, T.gold, null, true);
      cv.text(2, tH + 3, `×${mult.toFixed(2)} now · next gem ×${nextM.toFixed(2)}`, T.cyan, null, true);
    } else {
      cv.text(ax, tH + 1, `BET $${fmt(this.bet)} · ${this.mines} mines`, T.gold, null, true);
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', 'Start', T.gold);
      cv.text(x, tH + 2, '←→ bet ↑↓ mines', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 6000) cv.text(2, tH + 3, this.net > 0 ? `Cashed out +$${fmt(this.net)}!` : 'BOOM! Mine hit', this.net > 0 ? T.gold : T.red, null, true);
    }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { MinesScreen, multiplier };
