'use strict';
// Limbo: pick a target multiplier, then a multiplier is drawn. If it reaches your target you
// win bet × target. The draw is 0.97 / (1 − U), so P(draw ≥ target) = 0.97 / target and the
// payback is 97% at every target (drawn values are rounded down to the cent, which only helps the house).
const T = require('../ui/theme');
const { mix } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const MIN_T = 1.01, MAX_T = 1000;
const drawLimbo = (u = Math.random()) => Math.max(1, Math.min(1e6, Math.floor((0.97 / (1 - u)) * 100) / 100));
const winChance = t => Math.min(1, 0.97 / t);
const STEPS = [1.01, 1.1, 1.25, 1.5, 2, 3, 5, 10, 25, 50, 100, 250, 500, 1000];
const show = m => (m >= 100 ? fmt(Math.floor(m)) : m.toFixed(2)) + '×';

class LimboScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'limbo', title: 'Limbo' }, o));
    this.target = STEPS.includes(this.cfg.limboTarget) ? this.cfg.limboTarget : 2;
    this.state = 'betting'; this.history = []; this.autoLeft = 0;
    this.helpHint = 'Space play · ↑↓ target · A auto ×10 · ? help';
  }
  helpLines() {
    return ['Limbo: pick a target multiplier, then a multiplier is drawn.',
      'If the draw reaches your target, you win your bet × the target.',
      'Small targets win often (2× wins about half the time); 1,000× almost never does.',
      'Payback is 97% at every target.', '',
      '←→ bet · ↑↓ target · Space play · A auto-play 10 times (any key stops)'];
  }
  setTarget(dir) {
    const i = Math.max(0, Math.min(STEPS.length - 1, STEPS.indexOf(this.target) + dir));
    this.target = STEPS[i]; this.cfg.limboTarget = this.target; sound.play('click', { gain: 0.4 });
  }
  play() {
    if (this.state === 'rolling') return;
    if (!this.take(this.bet)) { this.autoLeft = 0; return this.flash('Not enough chips'); }
    const r = drawLimbo(), win = r >= this.target;
    this.result = { r, win, t: this.target };
    this.startedAt = Date.now(); this.state = 'rolling';
    sound.play('rocket', { gain: 0.5 });
    this.pending = () => {
      this.net = this.settle(this.bet, win ? payout(this.bet, this.target) : 0);
      this.history.unshift({ r, win }); this.history.length = Math.min(this.history.length, 12);
      if (win && this.target >= 100) this.profile.unlock('h_limbo');
      sound.play(win ? 'win' : 'fold', { gain: 0.6 });
    };
  }
  update() {
    if (this.state === 'rolling' && Date.now() - this.startedAt >= 650 * Math.max(0.4, this.speed)) {
      this.state = 'done'; const f = this.pending; this.pending = null; f();
      if (this.autoLeft > 0) { this.autoLeft--; if (this.autoLeft > 0) setTimeout(() => { if (this.autoLeft > 0 && this.state !== 'rolling' && !this.menu) this.play(); }, 300); }
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.autoLeft > 0) { this.autoLeft = 0; if (K !== 'escape') return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'rolling') return;
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 'up') this.setTarget(1); else if (K === 'down') this.setTarget(-1);
    else if (K === 'a') { this.autoLeft = 10; this.play(); }
    else if (K === 'space' || K === 'enter') this.play();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph;
    this.drawStage(cv, tH, 'stars', [[20, 8, 40], [4, 2, 12]], [190, 120, 255]);
    cv.center(1, 'L  I  M  B  O', this.ink(), null, true);
    const cy = Math.round(tH / 2) - 1;
    // the big number climbs while drawing, then lands
    let shown = '1.00×', col = T.gray;
    if (this.result) {
      if (this.state === 'rolling') {
        const f = Math.min(1, (Date.now() - this.startedAt) / (650 * Math.max(0.4, this.speed)));
        shown = show(Math.max(1, 1 + (Math.min(this.result.r, this.result.t * 1.5) - 1) * f * f)); col = T.white;
      } else { shown = show(this.result.r); col = this.result.win ? T.green : T.red; }
    }
    const big = ` ${shown} `;
    cv.center(cy - 2, ' '.repeat(big.length + 4), null, mix(col, [0, 0, 0], 0.7));
    cv.center(cy - 1, `  ${big}  `, [10, 10, 10], col, true);
    cv.center(cy, ' '.repeat(big.length + 4), null, mix(col, [0, 0, 0], 0.7));
    if (this.state === 'done' && this.net != null) cv.center(cy + 2, this.result.win ? `WIN +$${fmt(this.net)}` : `needed ${show(this.result.t)}`, this.result.win ? T.green : T.red, null, true);
    const chance = winChance(this.target);
    cv.center(cy + 4, `target ${show(this.target)}   ·   win chance ${(chance * 100).toFixed(chance < 0.01 ? 3 : 2)}%   ·   win $${fmt(payout(this.bet, this.target) - this.bet)}`, T.white, null, true);
    let hx = Math.round(W / 2 - this.history.reduce((a, h) => a + show(h.r).length + 2, 0) / 2);
    this.history.forEach(h => { const s = show(h.r); cv.text(hx, Math.min(tH - 2, cy + 6), s, h.win ? T.green : T.red, null, true); hx += s.length + 2; });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', 'Play', T.gold, this.state !== 'rolling');
    button(cv, x, tH + 2, 'A', this.autoLeft ? `Auto ${this.autoLeft}` : 'Auto ×10', T.purple);
    cv.text(ax, tH + 3, '←→ bet · ↑↓ target', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { LimboScreen, drawLimbo, winChance, STEPS, MIN_T, MAX_T };
