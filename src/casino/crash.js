'use strict';
// Crash: a multiplier climbs from 1.00× until it crashes at a random point. Cash out before it does.
// Crash point: P(crash ≥ x) = EDGE / x (capped at MAX×), so every cash-out target pays back ~97%.
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const RATE = 0.00011; // multiplier = e^(RATE·ms): 2× ≈ 6.3s, 10× ≈ 21s
const EDGE = 0.97, MAX = 100, MAX_BET = 10000;
const AUTOS = [0, 1.2, 1.5, 2, 3, 5, 10, 25, 50];
function rollCrash(r = Math.random()) { return Math.min(MAX, Math.max(1, Math.floor((EDGE / (1 - r)) * 100) / 100)); }
const multAt = ms => Math.floor(Math.exp(RATE * Math.max(0, ms)) * 100) / 100;
const msFor = m => Math.log(m) / RATE;

class CrashScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'crash', title: 'Crash' }, o));
    this.realtime = true; // the flight keeps going while menus are open
    this.state = 'betting'; this.auto = AUTOS.includes(this.cfg.crashAuto) ? this.cfg.crashAuto : 0; this.past = [];
    this.bet = Math.min(this.bet, MAX_BET);
    this.helpHint = 'Space launch / cash out · ↑↓ auto · ? help';
  }
  helpLines() {
    return ['Crash: the multiplier climbs from 1.00× and can crash at any moment.',
      'Cash out before it crashes to win your bet × the multiplier.',
      'If it crashes first, you lose the bet. 3% of rounds crash instantly at 1.00×.',
      `Flights top out at ${MAX}×. Max bet $${MAX_BET.toLocaleString()}. Payback 97%.`, '',
      '←→ bet · ↑↓ auto cash-out · Space launch · Space / C cash out'];
  }
  launch() {
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.crashAt = rollCrash(); this.t0 = Date.now(); this.state = 'flying'; this.out = null; this.net = null;
    sound.play('deal');
  }
  maxBet() { return Math.min(MAX_BET, this.profile.bankroll); }
  cur() { return Math.min(this.crashAt, multAt(Date.now() - this.t0)); }
  cashout(at) {
    if (!at) this.update(); // settle a crash that already happened before honouring a manual click
    if (this.state !== 'flying' || this.out) return;
    const m = at || this.cur();
    if (m > this.crashAt) return;
    this.out = m;
    this.net = this.settle(this.bet, payout(this.bet, m));
    const s = this.profile.stats; s.crashBest = Math.max(s.crashBest || 0, m);
    if (m >= 20) this.profile.unlock('h_crash');
  }
  leave() {
    // walking away mid-flight counts as cashing out right now (or losing, if it already crashed)
    if (this.state === 'flying') { this.update(); if (this.state === 'flying' && !this.out) this.cashout(); }
    super.leave();
  }
  update() {
    if (this.state !== 'flying') return;
    const m = multAt(Date.now() - this.t0);
    if (!this.out && this.auto && m >= this.auto && this.auto <= this.crashAt) this.cashout(this.auto);
    if (m >= this.crashAt) {
      this.state = 'over'; this.finishedAt = Date.now();
      this.past.unshift(this.crashAt); this.past.length = Math.min(this.past.length, 12);
      if (!this.out) { this.net = this.settle(this.bet, 0); sound.play('allin'); }
    } else if (!this.out && Math.floor(m) !== Math.floor(this.lastM || 1)) sound.play('chip', { gain: 0.4 });
    this.lastM = m;
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'up' || K === 'down') {
      const i = Math.max(0, AUTOS.indexOf(this.auto));
      this.auto = AUTOS[(i + (K === 'up' ? 1 : AUTOS.length - 1)) % AUTOS.length];
      this.cfg.crashAuto = this.auto; sound.play('click');
      return;
    }
    if (this.state === 'flying') { if (K === 'space' || K === 'enter' || K === 'c') this.cashout(); return; }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.launch();
  }
  draw(cv) {
    const W = cv.w, H = cv.h;
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH, { shape: 'oval' });
    const flying = this.state === 'flying';
    const m = flying ? this.cur() : this.state === 'over' ? this.crashAt : 1;
    // graph area
    const gx = Math.max(4, Math.round(W * 0.12)), gw = Math.min(W - gx * 2, 90), gy = 3, gh = Math.max(6, tH - 7);
    const ink = this.ink2();
    for (let j = 0; j <= gh; j++) cv.set(gx - 1, gy + j, '│', mix(ink, T.feltCenter, 0.4), null);
    for (let i = 0; i < gw; i++) cv.set(gx + i, gy + gh, '─', mix(ink, T.feltCenter, 0.4), null);
    const top = Math.max(2, m * 1.25), elapsed = msFor(Math.max(1.01, m)), span = Math.max(msFor(2), elapsed * 1.1);
    const toY = v => gy + gh - Math.round(((v - 1) / (top - 1)) * gh);
    [1, 1.5, 2, 3, 5, 10, 25, 50, 100, 250, 1000].filter(v => v <= top).slice(-5).forEach(v => cv.text(Math.max(0, gx - 7), toY(v), `${v}×`.padStart(6), T.dim));
    const crashed = this.state === 'over' && !this.out;
    const lineCol = this.state === 'over' ? (this.out ? T.green : T.red) : T.gold;
    let px = gx, py = gy + gh;
    if (this.state !== 'betting') {
      for (let i = 0; i < gw; i++) {
        const t = (i / gw) * span; if (t > elapsed) break;
        const v = Math.exp(RATE * t), y = toY(v);
        for (let yy = Math.min(y, py); yy <= Math.max(y, py); yy++) cv.set(gx + i, yy, '█', mix(lineCol, T.feltCenter, 0.25 + 0.5 * (1 - i / gw)), null);
        px = gx + i; py = y;
      }
      cv.text(px + 1, Math.max(gy, py - 1), crashed ? '✸ BOOM' : flying ? '➚' : '', crashed ? T.red : T.white, null, true);
      if (this.out) { const oy = toY(this.out); cv.text(gx + 1, oy, `─ cashed ${this.out.toFixed(2)}×`, T.green, null, true); }
    }
    // big multiplier
    const big = `${m.toFixed(2)}×`;
    const col = crashed ? T.red : this.out ? T.green : flying ? mix(T.white, T.gold, Math.min(1, (m - 1) / 4)) : T.gray;
    cv.center(gy + 1, ` ${big} `, crashed ? [255, 255, 255] : [10, 10, 10], crashed ? T.red : col, true);
    cv.center(gy + 2, crashed ? `CRASHED at ${this.crashAt.toFixed(2)}×` : this.out ? `Cashed out at ${this.out.toFixed(2)}×  +$${fmt(this.net)}` : flying ? `cash out now: $${fmt(payout(this.bet, m))}` : 'place your bet and launch', crashed ? T.red : this.out ? T.green : T.gray, null, true);
    // recent crash points
    if (this.past.length) {
      let x = Math.round(W / 2 - this.past.length * 4);
      this.past.forEach(p => { const s = `${p.toFixed(2)}`; cv.text(x, 1, s, p >= 10 ? T.gold : p >= 2 ? T.green : T.red, null, true); x += s.length + 2; });
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `auto ${this.auto ? this.auto + '×' : 'off'} (↑↓)`, T.gray);
    let x = ax;
    if (flying && !this.out) x += button(cv, x, tH + 2, 'Space', `Cash out $${fmt(payout(this.bet, m))}`, T.green);
    else if (flying) cv.text(x, tH + 2, 'waiting for the crash…', T.gray);
    else { x += button(cv, x, tH + 2, 'Space', 'Launch', T.gold); cv.text(x, tH + 2, '←→ bet', T.gray); }
    if (this.profile.stats.crashBest) cv.text(2, tH + 3, `Best cash-out ${this.profile.stats.crashBest.toFixed(2)}×`, T.dim);
    addHot(gx, gy, gw, null, () => this.key('space'));
    this.drawOverlays(cv, tH);
  }
}

module.exports = { CrashScreen, rollCrash, multAt, EDGE, MAX };
