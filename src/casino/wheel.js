'use strict';
// Big Wheel: 50 segments. Bet on a symbol; if the wheel stops on it you get bet × its number back.
// Segment counts are set so every symbol pays back 96%: count × mult / 50 = 0.96.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

const SPOTS = [
  { id: 'x2', label: '2×', mult: 2, count: 24, col: [80, 170, 255] },
  { id: 'x4', label: '4×', mult: 4, count: 12, col: [90, 220, 130] },
  { id: 'x8', label: '8×', mult: 8, count: 6, col: [255, 190, 60] },
  { id: 'x16', label: '16×', mult: 16, count: 3, col: [255, 110, 70] },
  { id: 'x48', label: '★48×', mult: 48, count: 1, col: [220, 90, 255] },
  { id: 'none', label: '✕', mult: 0, count: 4, col: [70, 72, 84], noBet: true },
];
const BETTABLE = SPOTS.filter(s => !s.noBet);
// spread the segments around the wheel so big ones aren't clumped together
const WHEEL = (() => {
  const left = Object.fromEntries(SPOTS.map(s => [s.id, s.count]));
  const out = [];
  const total = SPOTS.reduce((a, s) => a + s.count, 0);
  for (let i = 0; i < total; i++) {
    // pick the symbol that is most "behind" its ideal spacing
    let best = null, bestScore = -1;
    for (const s of SPOTS) {
      if (!left[s.id]) continue;
      const placed = s.count - left[s.id];
      const score = (i + 1) * s.count / total - placed;
      if (score > bestScore && out[out.length - 1] !== s.id) { best = s.id; bestScore = score; }
    }
    if (!best) best = SPOTS.find(s => left[s.id]).id;
    out.push(best); left[best]--;
  }
  return out;
})();
const N = WHEEL.length;
const spotOf = id => SPOTS.find(s => s.id === id);
const rtp = id => { const s = spotOf(id); return (WHEEL.filter(x => x === id).length * s.mult) / N; };

class WheelScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'wheel', title: 'Big Wheel' }, o));
    this.bets = {}; this.sel = 0; this.state = 'betting'; this.offset = Math.floor(Math.random() * N); this.history = [];
    this.helpHint = '←→ symbol · Enter chip · Space spin · ? help';
  }
  staked() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }
  place(id) {
    if (this.state !== 'betting') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.bets[id] = (this.bets[id] || 0) + this.bet;
    sound.play('chip', { minGap: 20 });
  }
  clear() { const s = this.staked(); this.profile.bankroll += s; this.profile.inPlay -= s; this.bets = {}; this.profile.save(); }
  spin() {
    if (this.state !== 'betting') return;
    if (!this.staked()) {
      const last = this.lastBets || {}, need = Object.values(last).reduce((a, b) => a + b, 0);
      if (!need) return this.flash('Put a chip on a symbol first (Enter)');
      if (need > this.profile.bankroll) return this.flash('Not enough chips to repeat');
      if (!this.canTake(need)) return this.flash('Your last bet is over the table max now');
      for (const [k, v] of Object.entries(last)) { if (this.take(v)) this.bets[k] = v; }
    }
    this.lastBets = { ...this.bets };
    this.resultIdx = Math.floor(Math.random() * N);
    const cur = ((Math.round(this.offset) % N) + N) % N;
    this.startOff = this.offset;
    this.endOff = this.offset + (2 + Math.floor(Math.random() * 2)) * N + ((this.resultIdx - cur + N) % N);
    this.spinStart = Date.now(); this.spinDur = 4600 * Math.max(0.5, this.speed);
    this.state = 'spinning'; this.winner = null;
    sound.play('wheel');
  }
  finishNow() { if (this.state === 'spinning') { this.spinStart = 0; this.update(); } }
  update() {
    if (this.state !== 'spinning') return;
    const t = Math.min(1, (Date.now() - this.spinStart) / this.spinDur);
    const prev = Math.floor(this.offset);
    this.offset = this.startOff + (this.endOff - this.startOff) * (1 - Math.pow(1 - t, 3));
    if (Math.floor(this.offset) !== prev && t < 0.98) sound.play('click', { gain: 0.45, minGap: 25 });
    if (t >= 1) {
      this.offset = this.endOff;
      const id = WHEEL[this.resultIdx], s = spotOf(id);
      const paid = (this.bets[id] || 0) * s.mult;
      this.net = this.settle(this.staked(), paid);
      if (id === 'x48' && this.bets[id]) this.profile.unlock('h_wheel');
      this.winner = id; this.history.unshift(id); this.history.length = Math.min(this.history.length, 16);
      this.bets = {}; this.state = 'betting'; this.finishedAt = Date.now();
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state !== 'betting') return;
    if (K === 'left') this.sel = (this.sel + BETTABLE.length - 1) % BETTABLE.length;
    else if (K === 'right') this.sel = (this.sel + 1) % BETTABLE.length;
    else if (K === 'enter' || K === 'up') this.place(BETTABLE[this.sel].id);
    else if (K >= '1' && K <= '5') { this.sel = +K - 1; this.place(BETTABLE[this.sel].id); }
    else if (K === '[' || K === 'down') this.stepBet(-1);
    else if (K === ']') this.stepBet(1);
    else if (K === 'c' || K === 'backspace') { this.clear(); sound.play('chip'); }
    else if (K === 'space' || K === 'r') this.spin();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now();
    this.drawFelt(cv, tH, { shape: 'oval' });
    cv.center(1, 'B I G   W H E E L', this.ink(), null, true);
    // the wheel: a strip of segments sliding under a pointer
    const segW = 6, vis = Math.min(Math.floor((W - 8) / segW), 15) | 1, half = (vis - 1) / 2;
    const sx = Math.round(W / 2 - (vis * segW) / 2), sy = 4;
    const off = this.offset, base = Math.floor(off), frac = off - base;
    for (let k = -half - 1; k <= half + 1; k++) {
      const idx = (((base + k) % N) + N) % N, s = spotOf(WHEEL[idx]);
      const x = Math.round(sx + (k + half - frac) * segW);
      const dist = Math.abs(k - frac) / (half + 1);
      const bg = shade(s.col, 1 - 0.55 * dist), fg = s.mult ? [12, 12, 16] : [190, 190, 200];
      for (let j = 0; j < 3; j++) for (let i = 0; i < segW - 1; i++) {
        const xx = x + i;
        if (xx < sx || xx >= sx + vis * segW - 1) continue;
        cv.set(xx, sy + j, ' ', null, bg);
      }
      const lx = x + Math.floor((segW - 1 - s.label.length) / 2);
      if (lx >= sx && lx + s.label.length <= sx + vis * segW) cv.text(lx, sy + 1, s.label, fg, bg, true);
    }
    const px = Math.round(sx + half * segW + (segW - 1) / 2);
    cv.set(px, sy - 1, '▼', T.white, null, true);
    cv.set(px, sy + 3, '▲', T.white, null, true);
    // result line
    if (this.state === 'spinning') cv.center(sy + 5, 'spinning…', T.gray, null, true);
    else if (this.winner) {
      const s = spotOf(this.winner);
      cv.center(sy + 5, ` ${s.label === '✕' ? 'BLANK' : s.label} `, [10, 10, 10], s.col, true);
      if (this.net != null) cv.center(sy + 6, this.net > 0 ? `WIN +$${fmt(this.net)}` : this.net < 0 ? `lost $${fmt(-this.net)}` : 'push', this.net > 0 ? T.green : T.red, null, true);
    } else cv.center(sy + 5, 'put chips on the symbols, then spin', T.gray, null, true);
    // betting spots
    const bw = Math.min(14, Math.floor((W - 6) / BETTABLE.length) - 1), by = Math.min(tH - 5, sy + 8);
    const bx0 = Math.round(W / 2 - (BETTABLE.length * (bw + 1)) / 2);
    BETTABLE.forEach((s, i) => {
      const x = bx0 + i * (bw + 1), on = i === this.sel && this.state === 'betting';
      const lit = this.winner === s.id && !T.still && now - (this.finishedAt || 0) < 4000 && Math.floor(now / 250) % 2;
      const bg = lit ? s.col : on ? mix(s.col, [20, 20, 30], 0.55) : mix(s.col, [12, 14, 24], 0.78);
      cv.box(x, by, bw, 4, on ? T.white : mix(s.col, T.white, 0.2), bg, on ? 'heavy' : 'round');
      cv.center(by + 1, s.label, lit ? [10, 10, 10] : T.white, bg, true, x + bw / 2);
      const amt = this.bets[s.id];
      cv.center(by + 2, amt ? `$${fmt(amt)}` : `${(s.count / N * 100).toFixed(0)}%`, amt ? T.gold : T.dim, bg, !!amt, x + bw / 2);
      for (let j = 0; j < 4; j++) addHot(x, by + j, bw, null, () => { this.sel = i; this.place(s.id); });
    });
    // history
    if (this.history.length) {
      let hx = Math.round(W / 2 - this.history.length * 2.5);
      for (const id of this.history) { const s = spotOf(id); const w = cv.text(hx, Math.min(tH - 1, by + 5), s.label, s.col, null, true); hx += w + 2; }
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `CHIP $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `on the wheel $${fmt(this.staked())}`, T.gray);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', this.staked() || !this.lastBets ? 'Spin' : 'Repeat & spin', T.gold, this.state === 'betting');
    x += button(cv, x, tH + 2, '⏎', 'Chip', T.cyan, this.state === 'betting');
    button(cv, x, tH + 2, 'C', 'Clear', T.red, this.state === 'betting' && this.staked() > 0);
    cv.text(ax, tH + 3, '←→ symbol · [ ] chip size · 1-5 quick bet', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { WheelScreen, WHEEL, SPOTS, rtp };
