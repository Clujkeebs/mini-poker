'use strict';
// Hi-Lo: guess if the next card is higher or lower. Each right guess multiplies your win. 98% payback.
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { drawCard, SIZES } = require('../ui/cards');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const EDGE = 0.98;
const rank = c => (c.r === 14 ? 1 : c.r); // Ace low: A=1 … K=13
const drawRandom = () => ({ r: 2 + Math.floor(Math.random() * 13), s: Math.floor(Math.random() * 4) });
// probability the next card is higher-or-equal / lower-or-equal (infinite deck)
const pHigh = c => (14 - rank(c)) / 13;
const pLow = c => rank(c) / 13;
const mult = p => payout(100, EDGE / p) / 100;

class HiLoScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'hilo', title: 'Hi-Lo' }, o));
    this.winSound = 'cashout';
    this.state = 'betting'; this.card = drawRandom(); this.trail = []; this.m = 1; this.skips = 3;
    this.helpHint = 'H higher · L lower · C cash out · ? help';
  }
  helpLines() {
    return ['Hi-Lo: guess whether the next card is Higher (or same) or Lower (or same).',
      'Aces are low, Kings are high. Each correct guess multiplies your winnings.',
      'Unlikely guesses pay more. Wrong guess = you lose the bet. Cash out any time.',
      'You can skip up to 3 cards per round for free. Payback 98%.', '',
      'Space start · H higher · L lower · S skip · C cash out · ←→ bet'];
  }
  start() { if (!this.take(this.bet)) return this.flash('Not enough chips'); this.state = 'playing'; this.m = 1; this.trail = []; this.skips = 3; this.card = drawRandom(); sound.play('deal'); }
  guess(dir) {
    if (this.state !== 'playing') return;
    const p = dir === 'H' ? pHigh(this.card) : pLow(this.card);
    if (p >= 1) return this.flash('That guess is a sure thing: pick the other way or skip');
    const next = drawRandom();
    const ok = dir === 'H' ? rank(next) >= rank(this.card) : rank(next) <= rank(this.card);
    this.trail.push({ card: this.card, dir, ok });
    this.card = next; this.flipAt = Date.now();
    sound.play('card');
    if (ok) { this.m = payout(100, this.m * mult(p)) / 100; sound.play('coin', { gain: 0.8 }); if (this.trail.length >= 8) this.profile.unlock('h_hilo'); }
    else { this.net = this.settle(this.bet, 0); this.state = 'over'; this.finishedAt = Date.now(); }
  }
  skip() { if (this.state === 'playing' && this.skips > 0) { this.skips--; this.card = drawRandom(); this.flipAt = Date.now(); sound.play('card'); } }
  cashout() { if (this.state === 'playing' && this.trail.length) { this.net = this.settle(this.bet, payout(this.bet, this.m)); this.state = 'over'; this.finishedAt = Date.now(); } }
  finishNow() { this.cashout(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state !== 'playing') {
      if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
      else if (K === 'space' || K === 'enter') this.start();
      return;
    }
    if (K === 'h' || K === 'up') this.guess('H');
    else if (K === 'l' || K === 'down') this.guess('L');
    else if (K === 's') this.skip();
    else if (K === 'c') this.cashout();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    this.drawStage(cv, tH, 'suits', [[24, 16, 44], [8, 6, 18]], [150, 120, 255]);
    const big = W >= 90 && H >= 30;
    const size = big ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    cv.center(1, 'H I  ·  L O', this.ink(), null, true);
    const cx = Math.round(W / 2 - cw / 2), cy = Math.round(tH / 2 - ch / 2);
    const fresh = this.flipAt && now - this.flipAt < 160 && T.animations;
    drawCard(cv, cx, cy, fresh ? null : this.card, size, { frame: fresh ? 'half' : undefined, glow: this.state === 'over' && this.net > 0 });
    if (this.state === 'playing') {
      const ph2 = pHigh(this.card), pl = pLow(this.card);
      const lx = cx - 22, rx = cx + cw + 3;
      cv.text(lx, cy + 1, '▲ HIGHER', T.green, null, true); cv.text(lx, cy + 2, ph2 < 1 ? `×${mult(ph2).toFixed(2)}  ${Math.round(ph2 * 100)}%` : 'sure thing', T.gray);
      cv.text(rx, cy + 1, '▼ LOWER', T.orange, null, true); cv.text(rx, cy + 2, pl < 1 ? `×${mult(pl).toFixed(2)}  ${Math.round(pl * 100)}%` : 'sure thing', T.gray);
      addHot(lx, cy + 1, 10, 'h'); addHot(rx, cy + 1, 9, 'l');
      cv.center(cy + ch + 1, ` ×${this.m.toFixed(2)} · cash out $${fmt(payout(this.bet, this.m))} `, [10, 10, 10], T.gold, true);
    }
    // trail of previous cards
    const tr = this.trail.slice(-10);
    tr.forEach((t, i) => { const x = Math.round(W / 2 - tr.length * 2.5) + i * 5; drawCard(cv, x, tH - 3, t.card, 'sm', { dim: !t.ok }); cv.text(x + 3, tH - 3, t.dir === 'H' ? '▲' : '▼', t.ok ? T.green : T.red, null, true); });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    if (this.state === 'playing') {
      let x = ax;
      x += button(cv, x, tH + 2, 'H', 'Higher', T.green);
      x += button(cv, x, tH + 2, 'L', 'Lower', T.orange);
      x = ax;
      x += button(cv, x, tH + 3, 'C', 'Cash out', T.gold, this.trail.length > 0);
      button(cv, x, tH + 3, 'S', `Skip (${this.skips})`, T.gray, this.skips > 0);
    } else {
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', 'Start', T.gold);
      cv.text(x, tH + 2, '←→ bet', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 6000) cv.text(2, tH + 3, this.net > 0 ? `Cashed out +$${fmt(this.net)}!` : 'Wrong guess!', this.net > 0 ? T.gold : T.red, null, true);
    }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { HiLoScreen, mult, pHigh, pLow };
