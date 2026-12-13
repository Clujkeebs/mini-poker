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
    // lottery-lounge backdrop: deep blue with a soft glow behind the board
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) {
      const g = Math.max(0, 1 - Math.hypot((x - W * 0.4) / (W * 0.5), (y - tH * 0.5) / (tH * 0.8)));
      cv.set(x, y, ' ', null, mix(mix([8, 18, 40], [3, 6, 16], y / tH), [30, 70, 130], g * 0.35));
    }
    const sp = this.picks.size, drawnSet = new Set(this.drawn);
    const tall = tH >= 24, rowH = tall ? 2 : 1;
    const cw = W >= 130 ? 6 : W >= 96 ? 5 : 4;
    const side = W - 10 * cw >= 34 ? 26 : 0; // room for the paytable on the right
    const bw = 10 * cw, gx = Math.max(1, Math.round((W - side - bw) / 2) - (side ? 2 : 0));
    const gy = Math.max(2, Math.round((tH - 8 * rowH - 3) / 2) + 1);
    cv.center(Math.max(0, gy - 2), 'K  E  N  O', mix(T.gold, [255, 255, 255], 0.2 + 0.2 * Math.sin(now / 300)), null, true, gx + bw / 2);
    // board frame
    cv.fill(gx - 1, gy - 1, bw + 1, 8 * rowH + 1, [6, 12, 28]);
    for (let n = 1; n <= 80; n++) {
      const i = n - 1, r = Math.floor(i / 10), c = i % 10;
      const x = gx + c * cw, y = gy + r * rowH;
      const pick = this.picks.has(n), hit = drawnSet.has(n), last = this.drawn[this.drawn.length - 1] === n;
      let bg = (r + c) % 2 ? [22, 40, 68] : [26, 46, 76], fg = [160, 180, 205];
      if (hit && pick) { bg = mix(T.gold, [255, 255, 255], 0.15 + 0.15 * Math.sin(now / 120)); fg = [20, 12, 0]; }
      else if (hit) { bg = last ? [220, 70, 80] : [130, 36, 50]; fg = T.white; }
      else if (pick) { bg = [40, 120, 210]; fg = T.white; }
      if (this.cur === i && this.state !== 'drawing') bg = mix(bg, [255, 255, 255], 0.4);
      const label = (hit && pick ? '★' : '') + n;
      cv.fill(x, y, cw - 1, 1, bg);
      cv.text(x + Math.floor((cw - 1 - label.length) / 2), y, label, fg, bg, pick || hit);
      for (let j = 0; j < rowH; j++) addHot(x, y + j, cw - 1, null, () => { this.cur = i; this.toggle(n); });
    }
    // ball tube: the last balls drawn, newest first
    const ty = gy + 8 * rowH + 1;
    if (ty < tH - 1 && this.drawn.length) {
      let x = gx;
      for (const b of this.drawn.slice(-Math.floor(bw / 4)).reverse()) {
        const mine = this.picks.has(b), bg = mine ? T.gold : [200, 205, 220];
        cv.text(x, ty, String(b).padStart(2), [20, 16, 10], bg, true); x += 3;
        if (x > gx + bw - 3) break;
      }
    } else if (ty < tH - 1) cv.center(ty, sp ? `${sp} number${sp === 1 ? '' : 's'} picked · Space to draw 20 balls` : 'Pick 1 to 10 numbers (Enter or click), or press Q for a quick pick', [170, 190, 215], null, false, gx + bw / 2);
    // paytable
    if (side) {
      const px = gx + bw + 3;
      cv.fill(px - 1, gy - 1, side, 8 * rowH + 1, [10, 20, 42]);
      cv.text(px, gy, sp ? `PAYTABLE · ${sp} SPOT${sp === 1 ? '' : 'S'}` : 'PAYTABLE', T.gold, null, true);
      if (!sp) {
        ['Pick your numbers first.', '', 'More picks = bigger', 'top prizes, but you', 'need more catches.', '', '10 spots, catch all 10:', '×100,000!']
          .forEach((l, k) => cv.text(px, gy + 2 + k, l, k === 7 ? T.gold : [170, 185, 205], null, k === 7));
      } else {
        const row = PAY[sp] || {};
        Object.keys(row).sort((a, b) => b - a).forEach((h, k) => {
          const hot = this.state === 'picking' && this.finishedAt && now - this.finishedAt < 6000 && this.hits === +h;
          const live = this.state === 'drawing' && this.drawn.filter(n => this.picks.has(n)).length === +h;
          cv.text(px, gy + 2 + k, ` catch ${h}`.padEnd(11) + ('×' + fmt(row[h])).padStart(10) + ' ', hot ? [10, 10, 10] : live ? T.white : [215, 220, 235], hot ? T.gold : live ? [40, 90, 160] : null, hot);
        });
        if (tall || !this.drawn.length) cv.text(px, gy + 3 + Object.keys(row).length, `payback ${(payback(sp) * 100).toFixed(0)}%`, T.dim);
      }
      if (this.drawn.length) cv.text(px, gy + 8 * rowH - 1, `${this.drawn.length}/20 drawn · ${this.drawn.filter(n => this.picks.has(n)).length} hits`, T.cyan, null, true);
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
