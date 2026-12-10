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
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([14, 20, 34], [6, 8, 16], y / tH));
    const big = H >= 30;
    const tw = big ? 9 : 7, th = big ? 4 : 3;
    const gx = Math.round(W / 2 - (5 * (tw + 1)) / 2), gy = Math.max(2, Math.round((tH - 5 * th) / 2));
    cv.center(gy - 1, 'M  I  N  E  S', T.cyan, null, true);
    const showAll = this.state === 'over';
    for (let i = 0; i < N; i++) {
      const r = Math.floor(i / 5), c = i % 5, x = gx + c * (tw + 1), y = gy + r * th;
      const isMine = this.board && this.board.has(i), open = this.revealed.has(i);
      const sel = this.state === 'playing' && this.cur === i;
      let bg = [40, 52, 80], label = '', fg = T.white;
      if (open) { bg = [20, 110, 80]; label = '◆'; fg = [140, 255, 210]; }
      else if (showAll && isMine) { bg = this.boom === i ? [220, 40, 50] : [90, 30, 40]; label = '✸'; fg = [255, 230, 120]; }
      else if (showAll) { bg = [30, 40, 60]; label = '◇'; fg = [90, 130, 120]; }
      if (sel) bg = mix(bg, [255, 255, 255], 0.3 + 0.1 * Math.sin(now / 150));
      cv.fill(x, y, tw, th - 1, bg);
      for (let k = 0; k < tw; k++) cv.set(x + k, y + th - 1, '▀', shade(bg, 0.6), null);
      if (label) cv.set(x + Math.floor(tw / 2), y + Math.floor((th - 1) / 2), label, fg, bg, true);
      for (let j = 0; j < th; j++) addHot(x, y + j, tw, null, () => { if (this.state === 'playing') { this.cur = i; this.reveal(i); } });
    }
    // side info
    const ix = gx + 5 * (tw + 1) + 3;
    const mult = this.state === 'playing' ? multiplier(this.mines, this.revealed.size) : 0;
    const nextM = multiplier(this.mines, this.revealed.size + 1);
    if (ix + 20 < W) {
      cv.text(ix, gy, `Mines: ${this.mines}`, T.red, null, true);
      cv.text(ix, gy + 2, `Gems found: ${this.revealed.size}`, T.cyan, null, true);
      if (this.state === 'playing') {
        cv.text(ix, gy + 4, `Now:  ×${mult.toFixed(2)}`, T.gold, null, true);
        cv.text(ix, gy + 5, `Next: ×${nextM.toFixed(2)}`, T.gray);
        cv.text(ix, gy + 7, `Cash out $${fmt(payout(this.bet, mult))}`, T.green, null, true);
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
