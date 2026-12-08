'use strict';
// Keno: pick 1–10 numbers from 80; 20 balls are drawn. Paytable tuned to ~95% payback.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');
const { shuffle } = require('../game/cards');

// PAY[spots][hits] = multiplier of the bet
const PAY = {
  1: { 1: 3.8 }, 2: { 2: 16 }, 3: { 2: 2, 3: 48 }, 4: { 2: 1.2, 3: 7.3, 4: 120 },
  5: { 3: 3.5, 4: 21, 5: 630 }, 6: { 3: 2.2, 4: 7.5, 5: 75, 6: 1700 }, 7: { 3: 0.9, 4: 3.7, 5: 20, 6: 370, 7: 6500 },
  8: { 4: 2.7, 5: 11, 6: 88, 7: 1400, 8: 22500 }, 9: { 4: 1.8, 5: 5.4, 6: 39, 7: 300, 8: 4200, 9: 45000 },
  10: { 0: 2, 5: 4, 6: 22, 7: 140, 8: 960, 9: 4500, 10: 100000 },
};
function choose(n, k) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return r; }
// exact payback for a number of spots (hypergeometric)
function payback(spots) {
  let ev = 0;
  for (let h = 0; h <= spots; h++) ev += (choose(spots, h) * choose(80 - spots, 20 - h) / choose(80, 20)) * ((PAY[spots] && PAY[spots][h]) || 0);
  return ev;
}

class KenoScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'keno', title: 'Keno' }, o));
    this.picks = new Set(); this.drawn = []; this.state = 'picking'; this.cur = 0;
    this.helpHint = 'Enter pick · Q quick pick · Space play · ? help';
  }
  helpLines() {
    return ['Keno: pick 1 to 10 numbers. The machine draws 20 of the 80 balls.',
      'The more of your numbers it draws, the more you win (see the paytable on the right).',
      'Payback is about 95%, better than most real casinos (70-80%).', '',
      'Arrows move · Enter / click toggles a number · Q quick pick · X clear picks',
      'Space plays a round with your picks · ←→ bet ([ ] when the board has focus)'];
  }
  play() {
    if (this.state === 'drawing') return;
    if (!this.picks.size) return this.flash('Pick at least one number (or Q for quick pick)');
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.staked = this.bet;
    const balls = shuffle([...Array(80).keys()].map(i => i + 1)).slice(0, 20);
    this.drawn = []; this.toDraw = balls; this.state = 'drawing'; this.nextAt = Date.now() + 200;
  }
  update() {
    if (this.state !== 'drawing' || Date.now() < this.nextAt) return;
    const b = this.toDraw.shift();
    this.drawn.push(b);
    sound.play(this.picks.has(b) ? 'chip' : 'click', { gain: this.picks.has(b) ? 1 : 0.4, minGap: 10 });
    this.nextAt = Date.now() + 120 * Math.max(0.3, this.speed);
    if (!this.toDraw.length) {
      const hits = this.drawn.filter(n => this.picks.has(n)).length;
      const m = (PAY[this.picks.size] && PAY[this.picks.size][hits]) || 0;
      this.hits = hits;
      this.net = this.settle(this.staked, payout(this.staked, m));
      if (this.picks.size >= 7 && hits === this.picks.size) this.profile.unlock('h_keno');
      this.state = 'picking'; this.finishedAt = Date.now();
    }
  }
  toggle(n) {
    if (this.state === 'drawing') return;
    if (this.picks.has(n)) this.picks.delete(n);
    else if (this.picks.size < 10) this.picks.add(n); else return this.flash('Up to 10 numbers');
    this.drawn = []; sound.play('click');
  }
  quick() { if (this.state === 'drawing') return; const k = this.picks.size || 6; this.picks = new Set(shuffle([...Array(80).keys()].map(i => i + 1)).slice(0, k)); this.drawn = []; sound.play('shuffle', { gain: 0.4 }); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    const r = Math.floor(this.cur / 10), c = this.cur % 10;
    if (K === 'left') this.cur = r * 10 + Math.max(0, c - 1);
    else if (K === 'right') this.cur = r * 10 + Math.min(9, c + 1);
    else if (K === 'up') this.cur = Math.max(0, r - 1) * 10 + c;
    else if (K === 'down') this.cur = Math.min(7, r + 1) * 10 + c;
    else if (K === 'enter') this.toggle(this.cur + 1);
    else if (K === 'q') this.quick();
    else if (K === 'x') { if (this.state !== 'drawing') { this.picks.clear(); this.drawn = []; } }
    else if ((K === '[' || K === '-') && this.state !== 'drawing') this.stepBet(-1);
    else if ((K === ']' || K === '=') && this.state !== 'drawing') this.stepBet(1);
    else if (K === 'space') this.play();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([10, 30, 50], [4, 10, 20], y / tH));
    const cw = W >= 96 ? 5 : 4;
    const gx = 2, gy = 1;
    const drawnSet = new Set(this.drawn);
    for (let n = 1; n <= 80; n++) {
      const i = n - 1, r = Math.floor(i / 10), c = i % 10;
      const x = gx + c * cw, y = gy + r * (tH >= 22 ? 2 : 1);
      const pick = this.picks.has(n), hit = drawnSet.has(n);
      let bg = [24, 44, 70], fg = [170, 190, 210];
      if (hit && pick) { bg = mix(T.gold, [255, 255, 255], 0.2 * Math.sin(now / 120)); fg = [10, 10, 10]; }
      else if (hit) { bg = [150, 40, 50]; fg = T.white; }
      else if (pick) { bg = [40, 120, 200]; fg = T.white; }
      if (this.cur === i) bg = mix(bg, [255, 255, 255], 0.35);
      cv.text(x, y, String(n).padStart(cw - 1) + ' ', fg, bg, pick || hit);
      addHot(x, y, cw - 1, null, () => { this.cur = i; this.toggle(n); });
    }
    // paytable
    const px = gx + 10 * cw + 3, sp = this.picks.size;
    if (px + 20 < W) {
      cv.text(px, gy, `PAYTABLE · ${sp || '-'} spot${sp === 1 ? '' : 's'}`, T.gold, null, true);
      const row = PAY[sp] || {};
      Object.keys(row).sort((a, b) => b - a).forEach((h, k) => {
        const hot = this.state === 'picking' && this.finishedAt && now - this.finishedAt < 6000 && this.hits === +h;
        cv.text(px, gy + 2 + k, `catch ${h}`.padEnd(10) + ('×' + fmt(row[h])).padStart(9), hot ? [10, 10, 10] : T.white, hot ? T.gold : null, hot);
      });
      if (sp) cv.text(px, gy + 3 + Object.keys(row).length, `payback ${(payback(sp) * 100).toFixed(0)}%`, T.dim);
      if (this.drawn.length) cv.text(px, tH - 2, `${this.drawn.length}/20 drawn · ${this.drawn.filter(n => this.picks.has(n)).length} hits`, T.cyan, null, true);
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)} · ${sp} picked`, T.gold, null, true);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', 'Play', T.gold, this.state !== 'drawing');
    x += button(cv, x, tH + 2, 'Q', 'Quick pick', T.cyan);
    button(cv, ax, tH + 3, 'X', 'Clear', T.gray);
    cv.text(ax + 11, tH + 3, '[ ] bet', T.gray);
    if (this.net != null && this.finishedAt && now - this.finishedAt < 6000 && this.state === 'picking') cv.text(2, tH + 3, this.net > 0 ? `Caught ${this.hits}! +$${fmt(this.net)}` : `Caught ${this.hits}`, this.net > 0 ? T.gold : T.gray, null, true);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { KenoScreen, payback, PAY };
