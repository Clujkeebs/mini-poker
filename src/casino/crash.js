'use strict';
// Crash: a multiplier climbs from 1.00× until it crashes at a random point. Cash out before it does.
// Crash point: P(crash ≥ x) = EDGE / x (capped at MAX×), so every cash-out target pays back ~94%.
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const RATE = 0.00014; // multiplier = e^(RATE·ms): 2× ≈ 5s, 10× ≈ 16s, 100× ≈ 33s
// tuned down in 2.12: it paid out too easily (was 97% payback, $10k max bet)
const EDGE = 0.94, MAX = 100, MAX_BET = 2500;
const AUTOS = [0, 1.2, 1.5, 2, 3, 5, 10, 25, 50];
function rollCrash(r = Math.random()) { return Math.min(MAX, Math.max(1, Math.floor((EDGE / (1 - r)) * 100) / 100)); }
const multAt = ms => Math.floor(Math.exp(RATE * Math.max(0, ms)) * 100) / 100;
const msFor = m => Math.log(m) / RATE;

class CrashScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'crash', title: 'Crash' }, o));
    this.winSound = 'cashout';
    this.realtime = true; // the flight keeps going while menus are open
    this.state = 'betting'; this.auto = AUTOS.includes(this.cfg.crashAuto) ? this.cfg.crashAuto : 0; this.past = [];
    this.bet = Math.min(this.bet, this.maxBet());
    this.helpHint = 'Space launch / cash out · ↑↓ auto · A autoplay · ? help';
    this.autoplay = false;
  }
  helpLines() {
    return ['Crash: the multiplier climbs from 1.00× and can crash at any moment.',
      'Cash out before it crashes to win your bet × the multiplier.',
      `If it crashes first, you lose the bet. ${Math.round((1 - EDGE) * 100)}% of rounds crash instantly at 1.00×.`,
      `Flights top out at ${MAX}×. Max bet: a tenth of your bankroll. Payback ${Math.round(EDGE * 100)}%.`, '',
      '←→ bet · ↑↓ auto cash-out · Space launch · Space / C cash out',
      'After cashing out, Space skips ahead to the crash.',
      'A: autoplay. Relaunches with the same bet each round (needs an auto cash-out).'];
  }
  launch() {
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.crashAt = rollCrash(); this.t0 = Date.now(); this.state = 'flying'; this.out = null; this.net = null; this.skipping = false;
    const s = this.profile.stats; s.crashStreak = s.crashStreak || 0;
    sound.play('rocket', { gain: 0.8 });
  }
  get tableMax() { return require('./base').limitFor(this.profile.bankroll); }
  maxBet() { return Math.min(require('./base').limitFor(this.profile.bankroll), this.profile.bankroll); }
  cur() { return Math.min(this.crashAt, multAt(Date.now() - this.t0)); }
  cashout(at) {
    if (!at) this.update(); // settle a crash that already happened before honouring a manual click
    if (this.state !== 'flying' || this.out) return;
    const m = at || this.cur();
    if (m > this.crashAt) return;
    this.out = m;
    this.net = this.settle(this.bet, payout(this.bet, m));
    const s = this.profile.stats, p = this.profile; s.crashBest = Math.max(s.crashBest || 0, m);
    if (m >= 20) p.unlock('h_crash');
    if (m >= 50) p.unlock('crash_50');
    if (m >= 3) p.event('crash3x');
    // a cash-out within 3% of where it crashes: "threading the needle"
    if (this.crashAt > 1.5 && m >= this.crashAt * 0.97) p.unlock('h_crash_close');
    s.crashStreak = (s.crashStreak || 0) + 1;
    if (s.crashStreak >= 10) p.unlock('crash_streak');
    if (this.autoplay) this.skip(); // keep autoplay moving
  }
  // After cashing out there's nothing left to decide: fast-forward the rest of the flight.
  skip() { if (this.state === 'flying' && this.out && !this.skipping) { this.skipping = true; sound.play('whoosh'); } }
  leave() {
    this.autoplay = false;
    // walking away mid-flight counts as cashing out right now (or losing, if it already crashed)
    if (this.state === 'flying') { this.update(); if (this.state === 'flying' && !this.out) this.cashout(); }
    super.leave();
  }
  update() {
    if (this.state === 'over' && this.autoplay && !this.menu && Date.now() - this.finishedAt > 1600) {
      if (!this.auto) { this.autoplay = false; this.flash('Autoplay needs an auto cash-out (↑↓)'); }
      else if (this.bet > this.profile.bankroll) { this.autoplay = false; this.flash('Autoplay stopped: not enough chips'); }
      else this.launch();
    }
    if (this.state !== 'flying') return;
    // skipping: pull the start time back so the curve races to the crash in about half a second
    if (this.skipping) this.t0 -= Math.max(400, (Date.now() - this.t0) * 0.3);
    const m = multAt(Date.now() - this.t0);
    if (!this.out && this.auto && m >= this.auto && this.auto <= this.crashAt) this.cashout(this.auto);
    if (m >= this.crashAt) {
      this.state = 'over'; this.finishedAt = Date.now();
      this.past.unshift(this.crashAt); this.past.length = Math.min(this.past.length, 12);
      if (!this.out) { this.net = this.settle(this.bet, 0); this.profile.stats.crashStreak = 0; sound.play('boom', { gain: this.skipping ? 0.5 : 1 }); }
      else sound.play('boom', { gain: 0.35 }); // you were out: hear it blow from a distance
    } else if (!this.out && !this.skipping && Math.floor(m) !== Math.floor(this.lastM || 1)) sound.play('tick', { gain: Math.min(1, 0.4 + m * 0.05) });
    this.lastM = m;
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'a') {
      if (!this.autoplay && !this.auto) { this.flash('Set an auto cash-out first (↑↓)'); return; }
      this.autoplay = !this.autoplay; sound.play('click');
      if (this.autoplay && this.state !== 'flying' && !this.justFinished()) this.launch();
      return;
    }
    if (this.autoplay && (K === 'space' || K === 'enter' || K === 'escape')) { this.autoplay = false; this.flash('Autoplay off'); if (this.state !== 'flying') return; }
    if (K === 'up' || K === 'down') {
      const i = Math.max(0, AUTOS.indexOf(this.auto));
      this.auto = AUTOS[(i + (K === 'up' ? 1 : AUTOS.length - 1)) % AUTOS.length];
      this.cfg.crashAuto = this.auto; sound.play('click');
      return;
    }
    if (this.state === 'flying') {
      if (K === 'space' || K === 'enter' || K === 'c' || K === 's') { if (this.out) this.skip(); else if (K !== 's') this.cashout(); }
      return;
    }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.launch();
  }
  draw(cv) {
    const W = cv.w, H = cv.h;
    const ph = 6, tH = H - ph;
    // Crash plays against deep space, not a casino felt: the rocket and the curve are the show.
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([8, 10, 22], [2, 4, 12], y / tH + Math.abs(x - W/2)/(W/2)*0.2));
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
    // starfield: drifts faster the higher it flies, so the climb feels like speed
    if (T.animations) {
      const drift = this.state === 'betting' ? Date.now() / 400 : msFor(Math.max(1, m)) / 90 * Math.log2(1 + m);
      for (let k = 0; k < 40; k++) {
        const sx = gx + ((k * 47.3 - drift * (1 + (k % 3))) % gw + gw) % gw, sy = gy + ((k * 13.7) % gh);
        const tw = (Math.sin(Date.now() / 300 + k) + 1) / 2;
        cv.set(sx, sy, k % 7 ? '·' : '✦', mix(T.feltCenter, [220, 230, 255], 0.25 + 0.35 * tw), null);
      }
    }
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
      // explosion burst for a second after the crash
      const age = this.state === 'over' ? Date.now() - this.finishedAt : 1e9;
      if (age < 1200 && T.animations) {
        const r = 1 + age / 90;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          cv.set(px + Math.cos(a) * r * 2, py + Math.sin(a) * r, '✸*·'[k % 3], mix([255, 230, 120], [255, 60, 40], age / 1200), null, true);
        }
      }
      // trail of sparks behind the rocket while it climbs
      if (flying && T.animations) for (let k = 1; k <= 4; k++) cv.set(px - k * 2 + (Date.now() / 80 + k) % 2, py + Math.round(k / 2), '.:*'[k % 3], mix([255, 200, 80], T.feltCenter, k / 5), null);
      if (this.out) { const oy = toY(this.out); cv.text(gx + 1, oy, `─ cashed ${this.out.toFixed(2)}×`, T.green, null, true); }
    }
    // big multiplier
    const big = `${m.toFixed(2)}×`;
    const col = crashed ? T.red : this.out ? T.green : flying ? mix(T.white, T.gold, Math.min(1, (m - 1) / 4)) : T.gray;
    cv.center(gy + 1, ` ${big} `, crashed ? [255, 255, 255] : [10, 10, 10], crashed ? T.red : col, true);
    const after = this.state === 'over' && this.out ? `  · it crashed at ${this.crashAt.toFixed(2)}×` : '';
    cv.center(gy + 2, crashed ? `CRASHED at ${this.crashAt.toFixed(2)}×` : this.out ? `Cashed out at ${this.out.toFixed(2)}×  +$${fmt(this.net)}${after}` : flying ? `cash out now: $${fmt(payout(this.bet, m))}` : 'place your bet and launch', crashed ? T.red : this.out ? T.green : T.gray, null, true);
    // recent crash points
    if (this.past.length) {
      let x = Math.round(W / 2 - this.past.length * 4);
      this.past.forEach(p => { const s = `${p.toFixed(2)}`; cv.text(x, 1, s, p >= 10 ? T.gold : p >= 2 ? T.green : T.red, null, true); x += s.length + 2; });
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `auto ${this.auto ? this.auto + '×' : 'off'} (↑↓)`, T.gray);
    cv.text(ax + 32, tH + 1, this.autoplay ? 'AUTOPLAY' : 'A autoplay', this.autoplay ? T.green : T.dim, null, this.autoplay);
    let x = ax;
    if (flying && !this.out) x += button(cv, x, tH + 2, 'Space', `Cash out $${fmt(payout(this.bet, m))}`, T.green);
    else if (flying) x += button(cv, x, tH + 2, 'Space', this.skipping ? 'Skipping…' : 'Skip to crash', T.cyan);
    else { x += button(cv, x, tH + 2, 'Space', 'Launch', T.gold); cv.text(x, tH + 2, '←→ bet', T.gray); }
    if (this.profile.stats.crashBest) cv.text(2, tH + 3, `Best cash-out ${this.profile.stats.crashBest.toFixed(2)}×`, T.dim);
    for (let j = 0; j <= gh; j++) addHot(gx, gy + j, gw, null, () => this.key('space'));
    this.drawOverlays(cv, tH);
  }
}

module.exports = { CrashScreen, rollCrash, multAt, EDGE, MAX };
