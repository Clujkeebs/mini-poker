'use strict';
// Dice: roll 0.00–99.99. Pick a target and roll under (or over) it. Payout = 99 / win chance.
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const chanceOf = (target, over) => (over ? 100 - target : target);
const payoutFor = chance => Math.floor((99 / chance) * 10000) / 10000;

class DiceScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'dice', title: 'Dice' }, o));
    this.target = this.cfg.diceTarget || 50; this.over = !!this.cfg.diceOver;
    this.state = 'betting'; this.history = []; this.autoLeft = 0;
    this.helpHint = 'Space roll · ↑↓ target · O over/under · A auto ×10 · ? help';
  }
  helpLines() {
    return ['Dice: a number from 0.00 to 99.99 is rolled.',
      'Pick a target. Roll UNDER it (or OVER it) to win.',
      'Lower win chance = bigger payout: 50% pays 1.98×, 10% pays 9.9×, 2% pays 49.5×.',
      'Payback is 99% at every target.', '',
      '←→ bet · ↑↓ target ±1 · [ ] or PgUp/PgDn ±10 · O flip over/under',
      'Space roll · A auto-roll 10 times (any key stops)'];
  }
  setTarget(v) { this.target = Math.max(2, Math.min(98, v)); this.cfg.diceTarget = this.target; }
  roll() {
    if (this.state === 'rolling') return;
    if (!this.take(this.bet)) { this.autoLeft = 0; return this.flash('Not enough chips'); }
    const r = Math.floor(Math.random() * 10000) / 100;
    const win = this.over ? r > this.target : r < this.target;
    const chance = chanceOf(this.target, this.over);
    this.result = { r, win, chance };
    this.rollingAt = Date.now();
    sound.play('dice', { gain: 0.8 });
    this.pending = () => {
      this.net = this.settle(this.bet, win ? payout(this.bet, payoutFor(chance)) : 0);
      this.history.unshift({ r, win }); this.history.length = Math.min(this.history.length, 14);
      if (win && chance <= 2) this.profile.unlock('h_dice');
    };
    this.state = 'rolling';
  }
  update() {
    if (this.state === 'rolling' && Date.now() - this.rollingAt >= 420 * Math.max(0.4, this.speed)) {
      this.state = 'done'; const f = this.pending; this.pending = null; f();
      if (this.autoLeft > 0) { this.autoLeft--; if (this.autoLeft > 0) setTimeout(() => { if (this.autoLeft > 0 && this.state !== 'rolling' && !this.menu) this.roll(); }, 250); }
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    // any key stops auto-roll; Escape also stops it (the timer won't roll under the menu) and opens the menu
    if (this.autoLeft > 0) { this.autoLeft = 0; if (K !== 'escape') return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'rolling') return;
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 'up') { this.setTarget(this.target + 1); sound.play('click', { gain: 0.4 }); }
    else if (K === 'down') { this.setTarget(this.target - 1); sound.play('click', { gain: 0.4 }); }
    else if (K === 'pageup' || K === ']') this.setTarget(this.target + 10);
    else if (K === 'pagedown' || K === '[') this.setTarget(this.target - 10);
    else if (K === 'o') { this.over = !this.over; this.cfg.diceOver = this.over; sound.play('click'); }
    else if (K === 'a') { this.autoLeft = 10; this.roll(); }
    else if (K === 'space' || K === 'enter') this.roll();
  }
  draw(cv) {
    const W = cv.w, H = cv.h;
    const ph = 6, tH = H - ph;
    this.drawStage(cv, tH, 'grid', [[10, 18, 40], [4, 6, 16]], [60, 200, 255]);
    cv.center(1, 'D  I  C  E', this.ink(), null, true);
    const chance = chanceOf(this.target, this.over), pay = payoutFor(chance);
    // slider
    const bw = Math.min(W - 10, 80), bx = Math.round(W / 2 - bw / 2), by = Math.round(tH / 2) + 1;
    const posOf = v => bx + Math.round((v / 100) * (bw - 1));
    const tx = posOf(this.target);
    for (let i = 0; i < bw; i++) {
      const v = (i / (bw - 1)) * 100;
      const winZone = this.over ? v > this.target : v < this.target;
      cv.set(bx + i, by, '▀', winZone ? T.green : T.red, mix(winZone ? T.green : T.red, [0, 0, 0], 0.5));
      addHot(bx + i, by, 1, null, () => this.setTarget(Math.round(v)));
    }
    [0, 25, 50, 75, 100].forEach(v => { const s = String(v); cv.text(Math.min(bx + bw - s.length, posOf(v) - Math.floor(s.length / 2)), by + 1, s, T.dim); });
    cv.set(tx, by - 1, '▼', T.white, null, true);
    cv.text(Math.max(0, Math.min(W - 18, tx - 8)), by - 2, `${this.over ? 'OVER' : 'UNDER'} ${this.target}`, T.white, null, true);
    // the roll
    if (this.result) {
      const rolling = this.state === 'rolling';
      const shown = rolling ? Math.floor(Math.random() * 10000) / 100 : this.result.r;
      const rx = posOf(shown);
      cv.set(rx, by, '◆', rolling ? T.white : this.result.win ? [255, 255, 255] : [20, 20, 20], rolling ? T.gray : this.result.win ? T.green : T.red, true);
      const s = shown.toFixed(2).padStart(5, '0');
      cv.center(by - 5, ` ${s} `, rolling ? [10, 10, 10] : [10, 10, 10], rolling ? T.gray : this.result.win ? T.green : T.red, true);
      if (!rolling && this.net != null) cv.center(by - 4, this.result.win ? `WIN +$${fmt(this.net)}` : 'no luck', this.result.win ? T.green : T.red, null, true);
    } else cv.center(by - 5, ' --.-- ', T.gray, [30, 34, 50], true);
    // stats row
    const info = `win chance ${chance}%   ·   payout ×${pay.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}   ·   win $${fmt(payout(this.bet, pay) - this.bet)}`;
    cv.center(by + 3, info, T.white, null, true);
    // history
    let hx = Math.round(W / 2 - this.history.length * 3.5);
    this.history.forEach(h => { const s = h.r.toFixed(2); cv.text(hx, Math.min(tH - 2, by + 5), s, h.win ? T.green : T.red, null, true); hx += s.length + 2; });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', 'Roll', T.gold, this.state !== 'rolling');
    x += button(cv, x, tH + 2, 'O', this.over ? 'Over' : 'Under', T.cyan);
    button(cv, x, tH + 2, 'A', this.autoLeft ? `Auto ${this.autoLeft}` : 'Auto ×10', T.purple);
    cv.text(ax, tH + 3, '←→ bet · ↑↓ target', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { DiceScreen, payoutFor, chanceOf };
