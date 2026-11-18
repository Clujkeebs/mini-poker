'use strict';
// "Lucky Sevens" slot machine: 3 reels × 3 rows, 5 paylines, wild symbol.
// Reel strips are tuned so the long-run payback is ~98% (see rtp()).
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

const SYM = {
  W: { label: 'WILD', fg: [30, 20, 0], bg: [255, 205, 60] },
  7: { label: ' 7 ', fg: [255, 255, 255], bg: [210, 30, 50] },
  B: { label: 'BAR', fg: [255, 255, 255], bg: [40, 40, 50] },
  S: { label: ' ★ ', fg: [255, 240, 120], bg: [90, 40, 160] },
  D: { label: ' ♦ ', fg: [120, 200, 255], bg: [20, 70, 150] },
  H: { label: ' ♥ ', fg: [255, 120, 150], bg: [130, 20, 60] },
  L: { label: ' ♣ ', fg: [140, 240, 150], bg: [20, 100, 50] },
  C: { label: '●●', fg: [255, 70, 80], bg: [60, 120, 40] },  // cherries
};
// Pays for 3 on a line (wild substitutes; 3 wilds pay the top prize)
const PAY3 = { W: 500, 7: 150, B: 50, S: 25, D: 15, H: 10, L: 6, C: 8 };
const CHERRY2 = 2, CHERRY1 = 0;
// Weighted reel strips (identical reels)
const WEIGHTS = { W: 2, 7: 3, B: 4, S: 5, D: 6, H: 7, L: 8, C: 6 };
const STRIP = [];
for (const [s, n] of Object.entries(WEIGHTS)) for (let i = 0; i < n; i++) STRIP.push(s);
// deterministic shuffle so reels look mixed but stay the same everywhere
for (let i = STRIP.length - 1, seed = 7; i > 0; i--) { seed = (seed * 16807) % 2147483647; const j = seed % (i + 1); [STRIP[i], STRIP[j]] = [STRIP[j], STRIP[i]]; }
const L = STRIP.length;
const LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]]; // row index per reel

function lineWin(a, b, c) {
  const syms = [a, b, c];
  if (syms.every(s => s === 'W')) return PAY3.W;
  const base = syms.find(s => s !== 'W');
  if (syms.every(s => s === base || s === 'W')) return PAY3[base];
  // cherries count from the left reel (wild doesn't make cherry pairs)
  if (a === 'C' && b === 'C') return CHERRY2;
  if (a === 'C') return CHERRY1;
  return 0;
}
function window(stops) { return stops.map(st => [0, 1, 2].map(r => STRIP[(st + r) % L])); }
function evaluate(stops) {
  const w = window(stops);
  const wins = [];
  LINES.forEach((ln, i) => { const p = lineWin(w[0][ln[0]], w[1][ln[1]], w[2][ln[2]]); if (p) wins.push({ line: i, pays: p }); });
  return { grid: w, wins, total: wins.reduce((a, x) => a + x.pays, 0) };
}
// Exact return-to-player over every reel combination (per unit bet per line).
function rtp() {
  let sum = 0;
  for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) sum += evaluate([a, b, c]).total;
  return sum / (L * L * L) / LINES.length;
}

class SlotsScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'slot', title: 'Lucky Sevens' }, o));
    this.stops = [0, 7, 14];
    this.perLine = 5;
    this.state = 'idle';
    this.auto = false;
    this.helpHint = 'Space spin · ←→ bet · A autospin · ? pays';
  }
  helpLines() {
    return ['Lucky Sevens · 3 reels · 5 paylines · bet is per line × 5 lines.',
      'WILD WILD WILD 500 · 7 7 7 150 · BAR 50 · ★ 25 · ♦ 15 · ♥ 10 · ●● cherries 8 · ♣ 6',
      'WILD substitutes for anything. Cherries on reels 1 and 2 pay 2.',
      'Paylines: the 3 rows plus both diagonals. Payback ≈ 98% (very generous!)',
      '', '←→ bet per line · Space spin · A toggles autospin'];
  }
  get wager() { return this.perLine * LINES.length; }
  spin() {
    if (this.state === 'spinning') return;
    if (!this.take(this.wager)) { this.auto = false; return this.flash('Not enough chips for that bet'); }
    this.target = [0, 1, 2].map(() => Math.floor(Math.random() * L));
    this.from = this.stops.slice();
    this.start = Date.now();
    this.stopAt = [900, 1300, 1700].map(t => this.start + t * Math.max(0.5, this.speed));
    this.state = 'spinning';
    this.result = null;
    sound.play('shuffle', { gain: 0.5 });
  }
  update() {
    if (this.state === 'spinning') {
      const now = Date.now();
      let done = 0;
      for (let r = 0; r < 3; r++) {
        if (now >= this.stopAt[r]) { if (this.stops[r] !== this.target[r]) { this.stops[r] = this.target[r]; sound.play('check', { gain: 0.6, minGap: 30 }); } done++; continue; }
        this.stops[r] = (this.from[r] + Math.floor((now - this.start) / 45)) % L;
      }
      if (done === 3) {
        this.result = evaluate(this.stops);
        const paid = this.result.total * this.perLine;
        this.net = this.settle(this.wager, paid);
        this.state = 'idle';
        this.finishedAt = Date.now();
        if (this.result.wins.some(w => w.pays >= 150)) this.profile.unlock('h_jackpot');
        if (this.auto) setTimeout(() => { if (this.auto && this.state === 'idle' && !this.menu) this.spin(); }, this.result.total ? 1400 : 600);
      }
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) { this.auto = false; return; }
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'a') { this.auto = !this.auto; if (this.auto && this.state === 'idle') this.spin(); return; }
    if (this.state !== 'idle') return;
    const steps = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
    if (K === 'left' || K === 'right') {
      let i = steps.indexOf(this.perLine); if (i < 0) i = 2;
      i = Math.max(0, Math.min(steps.length - 1, i + (K === 'left' ? -1 : 1)));
      this.perLine = steps[i]; sound.play('chip', { gain: 0.5 });
    } else if (K === 'space' || K === 'enter' || K === 's') this.spin();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    // machine cabinet
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([40, 6, 30], [10, 2, 12], Math.abs(x - W / 2) / (W / 2) * 0.6 + y / tH * 0.4));
    const big = W >= 90 && H >= 30;
    const cw = big ? 11 : 9, chh = big ? 4 : 3;
    const gw = cw * 3 + 4, gh = chh * 3;
    const gx = Math.round(W / 2 - gw / 2), gy = Math.max(3, Math.round((tH - gh) / 2) - 1);
    // title with chasing lights
    const title = '★  L U C K Y   S E V E N S  ★';
    cv.center(gy - 2, title, mix(T.gold, [255, 255, 255], 0.5 + 0.5 * Math.sin(now / 200)), null, true);
    for (let i = 0; i < gw + 4; i++) {
      const on = (Math.floor(now / 120) + i) % 4 === 0;
      cv.set(gx - 2 + i, gy - 1, '●', on ? [255, 230, 120] : [120, 80, 30], null);
      cv.set(gx - 2 + i, gy + gh, '●', on ? [255, 230, 120] : [120, 80, 30], null);
    }
    // reels
    const grid = window(this.stops);
    const flashing = this.result && this.state === 'idle' && this.finishedAt && now - this.finishedAt < 4000 ? this.result.wins : [];
    const hotCells = new Set();
    for (const w of flashing) LINES[w.line].forEach((r, c) => hotCells.add(c + ',' + r));
    for (let c = 0; c < 3; c++) {
      const spinning = this.state === 'spinning' && now < this.stopAt[c];
      for (let r = 0; r < 3; r++) {
        const s = SYM[grid[c][r]];
        const x = gx + 1 + c * (cw + 1), y = gy + r * chh;
        const hot = hotCells.has(c + ',' + r) && Math.floor(now / 200) % 2 === 0;
        const base = spinning ? shade(s.bg, 0.55) : s.bg;
        const bg = hot ? mix(base, [255, 255, 255], 0.3) : base;
        const ivory = spinning ? [150, 145, 135] : [245, 240, 228];
        // reel window: ivory strip with the symbol as a bold badge in the middle
        cv.fill(x, y, cw, chh, ivory);
        const ly = y + Math.floor(chh / 2);
        const bw = Math.min(cw - 2, Math.max(5, s.label.length + 2));
        const bx = x + Math.floor((cw - bw) / 2);
        cv.fill(bx, ly, bw, 1, bg);
        if (chh >= 3) { for (let i = 0; i < bw; i++) { cv.set(bx + i, ly - 1, '▄', bg, ivory); cv.set(bx + i, ly + 1, '▀', bg, ivory); } }
        cv.text(bx + Math.floor((bw - s.label.length) / 2), ly, s.label, spinning ? shade(s.fg, 0.75) : s.fg, bg, true);
        if (r < 2) for (let i = 0; i < cw; i++) cv.set(x + i, y + chh - 1, chh >= 4 ? '▁' : null, [200, 195, 185], null);
        if (spinning) for (let j = 0; j < chh; j++) cv.set(x + cw - 1, y + j, '░', [120, 115, 105], ivory);
        if (hot) { cv.set(x, ly, '▶', T.gold, ivory, true); cv.set(x + cw - 1, ly, '◀', T.gold, ivory, true); }
      }
    }
    // payline markers
    LINES.forEach((ln, i) => {
      const y = gy + ln[0] * chh + Math.floor(chh / 2);
      const won = flashing.some(w => w.line === i);
      cv.text(gx - 3, y, String(i + 1), won ? T.gold : [150, 120, 150], null, true);
    });
    // win readout
    if (this.result && this.state === 'idle' && this.finishedAt && now - this.finishedAt < 5000) {
      const win = this.result.total * this.perLine;
      cv.center(gy + gh + 1, win ? ` WIN $${fmt(win)}! ` : ' no win ', win ? [10, 10, 10] : [200, 180, 200], win ? T.gold : null, true);
    }
    addHot(gx, gy, gw, 'space'); for (let r = 0; r < gh; r++) addHot(gx, gy + r, gw, 'space');
    // panel
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.perLine)} × 5 lines = $${fmt(this.wager)}`, T.gold, null, true);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', this.state === 'spinning' ? 'Spinning…' : 'Spin', T.gold, this.state === 'idle');
    x += button(cv, x, tH + 2, 'A', this.auto ? 'Stop auto' : 'Autospin', this.auto ? T.red : T.cyan);
    cv.text(ax, tH + 3, '←→ bet per line', T.gray);
    if (this.net != null && this.finishedAt && now - this.finishedAt < 5000 && this.state === 'idle') cv.text(2, tH + 3, this.net > 0 ? `+$${fmt(this.net)}` : `-$${fmt(-this.net)}`, this.net > 0 ? T.gold : T.gray, null, true);
    cv.text(2, tH + 4, 'payback ≈ 98%', T.dim);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { SlotsScreen, rtp, evaluate, STRIP };
