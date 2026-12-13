'use strict';
// Plinko: drop balls through 12 rows of pegs into multiplier slots. Payback ≈ 99% at every risk level.
const T = require('../ui/theme');
const { mix } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const ROWS = 12;
const SHAPES = {
  low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
  medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
  high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
};
const RISKS = Object.keys(SHAPES);
const binom = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
const PROB = [...Array(ROWS + 1).keys()].map(k => binom(ROWS, k) / 2 ** ROWS);
const round = v => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);
// scale each shape so the expected return is 99%
const PAYS = {};
for (const r of RISKS) {
  const ev = SHAPES[r].reduce((a, m, k) => a + m * PROB[k], 0);
  PAYS[r] = SHAPES[r].map(m => round((m * 0.99) / ev));
}
const rtp = r => PAYS[r].reduce((a, m, k) => a + m * PROB[k], 0);

class PlinkoScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'plinko', title: 'Plinko' }, o));
    this.risk = RISKS.includes(this.cfg.plinkoRisk) ? this.cfg.plinkoRisk : 'medium';
    this.balls = []; this.hits = []; this.lastWin = null;
    this.helpHint = 'Space drop · R risk · ? help';
  }
  helpLines() {
    return ['Plinko: drop a ball through the pegs. It bounces left or right on every row',
      'and lands in a slot. Your bet is multiplied by that slot.',
      'Edge slots pay the most but are rare. Higher risk = bigger edges, smaller middle.',
      `Payback ≈ 99% (low ${(rtp('low') * 100).toFixed(1)}% · medium ${(rtp('medium') * 100).toFixed(1)}% · high ${(rtp('high') * 100).toFixed(1)}%).`, '',
      '←→ bet · R change risk (between drops) · Space drop a ball (drop many at once!)'];
  }
  drop() {
    if (this.balls.length >= 12) return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    const path = [...Array(ROWS)].map(() => (Math.random() < 0.5 ? 0 : 1));
    this.balls.push({ path, bet: this.bet, risk: this.risk, t0: Date.now(), step: -1 });
    sound.play('coin', { gain: 0.6 });
  }
  update() {
    const now = Date.now(), dt = 95 * Math.max(0.4, this.speed);
    for (const b of this.balls) {
      const step = Math.floor((now - b.t0) / dt);
      if (step !== b.step && step < ROWS) sound.play('peg', { gain: 0.45, minGap: 15, step: step + b.path.slice(0, Math.max(0, step)).reduce((a, v) => a + v, 0) });
      b.step = step;
      if (step >= ROWS + 1 && !b.done) {
        b.done = true;
        const k = b.path.reduce((a, v) => a + v, 0), m = PAYS[b.risk][k];
        const pay = payout(b.bet, m);
        this.net = this.settle(b.bet, pay);
        this.lastWin = { m, pay, at: now };
        this.hits.unshift({ k, m, at: now }); this.hits.length = Math.min(this.hits.length, 10);
        const s = this.profile.stats; s.plinkoBest = Math.max(s.plinkoBest || 0, m);
        if (m >= 100) this.profile.unlock('h_plinko');
      }
    }
    this.balls = this.balls.filter(b => !b.done);
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'space' || K === 'enter') this.drop();
    else if (this.balls.length) return;
    else if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 'r' || K === 'up' || K === 'down') { this.risk = RISKS[(RISKS.indexOf(this.risk) + (K === 'down' ? 2 : 1)) % 3]; this.cfg.plinkoRisk = this.risk; sound.play('click'); }
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    // Plinko plays on a dark board, not a casino felt: the pegs and the multipliers are the show.
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([14, 16, 30], [4, 6, 14], y / tH + Math.abs(x - W/2)/(W/2)*0.25));
    const sp = W >= 96 ? 6 : W >= 72 ? 5 : 4;
    const cx = Math.round(W / 2), rowH = tH >= 26 ? 1.5 : 1;
    const y0 = Math.max(1, Math.round(tH / 2 - (ROWS * rowH + 3) / 2));
    const X = (i, k) => Math.round(cx + (k - i / 2) * sp);
    const Y = i => y0 + Math.round(i * rowH);
    const peg = [170, 180, 200];
    for (let i = 0; i < ROWS; i++) for (let j = 0; j <= i + 2; j++) cv.set(Math.round(cx + (j - (i + 2) / 2) * sp), Y(i), '•', peg, null);
    // slots
    const pays = PAYS[this.risk], sy = Y(ROWS) + 1;
    pays.forEach((m, k) => {
      const x = X(ROWS, k), edge = Math.abs(k - ROWS / 2) / (ROWS / 2);
      const c = mix([255, 200, 60], [230, 40, 60], edge);
      const hit = this.hits.find(h => h.k === k && now - h.at < 500);
      const label = String(m);
      const w = Math.max(3, sp - 1), lx = x - Math.floor(w / 2);
      cv.fill(lx, sy, w, 1, hit ? [255, 255, 255] : mix(c, [0, 0, 0], 0.15));
      cv.text(lx + Math.max(0, Math.floor((w - label.length) / 2)), sy, label.slice(0, w), [15, 12, 10], hit ? [255, 255, 255] : mix(c, [0, 0, 0], 0.15), true);
    });
    // balls
    for (const b of this.balls) {
      const i = Math.max(0, Math.min(ROWS, b.step));
      const k = b.path.slice(0, i).reduce((a, v) => a + v, 0);
      const y = i >= ROWS ? sy - 1 : Y(i) - 1;
      cv.set(X(i, k), y, '●', [255, 90, 120], null, true);
    }
    // header
    cv.text(2, 1, `RISK ${this.risk.toUpperCase()}`, T.gold, null, true);
    if (this.lastWin && now - this.lastWin.at < 2500) cv.center(Math.max(0, y0 - 1), ` ${this.lastWin.m}× · $${fmt(this.lastWin.pay)} `, [10, 10, 10], this.lastWin.m >= 1 ? T.green : T.gray, true);
    let hy = 3; this.hits.slice(0, Math.max(0, tH - 5)).forEach(h => { cv.text(W - 8, hy++, `${h.m}×`.padStart(6), h.m >= 2 ? T.gold : h.m >= 1 ? T.green : T.dim, null, true); });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, this.balls.length ? `${this.balls.length} in play` : '', T.gray);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', 'Drop', T.gold);
    x += button(cv, x, tH + 2, 'R', `Risk: ${this.risk}`, T.purple, !this.balls.length);
    cv.text(ax, tH + 3, '←→ bet', T.gray);
    if (this.profile.stats.plinkoBest) cv.text(2, tH + 3, `Best ${this.profile.stats.plinkoBest}×`, T.dim);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { PlinkoScreen, PAYS, PROB, rtp };
