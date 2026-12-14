'use strict';
// European roulette (single zero). Board cursor or mouse to place chips; spinning wheel strip.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, chipStack, button, fmt } = require('./base');
const sound = require('../sound');

const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colorOf = n => (n === 0 ? 'green' : REDS.has(n) ? 'red' : 'black');
const RGB = { red: [200, 30, 40], black: [24, 24, 30], green: [20, 140, 60] };

// Bet definitions: id -> { label, pays, wins(n) }
const OUTSIDE = [
  { id: 'low', label: '1-18', pays: 1, wins: n => n >= 1 && n <= 18 },
  { id: 'even', label: 'EVEN', pays: 1, wins: n => n !== 0 && n % 2 === 0 },
  { id: 'red', label: 'RED', pays: 1, wins: n => colorOf(n) === 'red' },
  { id: 'black', label: 'BLACK', pays: 1, wins: n => colorOf(n) === 'black' },
  { id: 'odd', label: 'ODD', pays: 1, wins: n => n % 2 === 1 },
  { id: 'high', label: '19-36', pays: 1, wins: n => n >= 19 },
];
const DOZENS = [1, 2, 3].map(d => ({ id: 'd' + d, label: `${d === 1 ? '1st' : d === 2 ? '2nd' : '3rd'} 12`, pays: 2, wins: n => n >= (d - 1) * 12 + 1 && n <= d * 12 }));
const COLUMNS = [3, 2, 1].map(c => ({ id: 'c' + c, label: '2:1', pays: 2, wins: n => n !== 0 && n % 3 === c % 3 }));
const BETS = {};
for (let n = 0; n <= 36; n++) BETS['n' + n] = { id: 'n' + n, label: String(n), pays: 35, wins: x => x === n };
for (const b of [...OUTSIDE, ...DOZENS, ...COLUMNS]) BETS[b.id] = b;

class RouletteScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'rou', title: 'Roulette' }, o));
    this.bets = {};
    this.state = 'betting';
    this.cursor = { r: 0, c: 0 }; // r 0..2 numbers rows (top row = 3,6,...), r3 = dozens, r4 = outside; c 0..11, -1 = zero, 12 = 2:1 column
    this.history = [];
    this.offset = 0;
    this.helpHint = 'arrows move · Enter chip · Space spin · ? help';
  }
  helpLines() {
    return ['Place chips on numbers or groups, then spin. Single zero (European) wheel.',
      'Straight number pays 35:1 · Dozens and columns pay 2:1',
      'Red/Black, Odd/Even, 1-18/19-36 pay 1:1 (they lose on 0)',
      '', 'Arrows move the cursor · Enter / click places a chip · [ ] chip size',
      'Space spins · C clears your chips · R repeats your last bets'];
  }
  staked() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }
  cellBet(r, c) {
    if (c < 0) return 'n0';
    if (r <= 2) return c >= 12 ? COLUMNS[r].id : 'n' + ((c * 3) + (3 - r));
    if (r === 3) return 'd' + (Math.min(2, Math.floor(c / 4)) + 1);
    if (r === 4) return OUTSIDE[Math.min(5, Math.floor(c / 2))].id;
    return null;
  }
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
      if (!need) return this.flash('Place a bet first');
      if (need > this.profile.bankroll) return this.flash('Not enough chips to repeat');
      if (!this.canTake(need)) return this.flash('Your last bet is over the table max now');
      for (const [k, v] of Object.entries(last)) { if (this.take(v)) this.bets[k] = v; }
    }
    this.lastBets = { ...this.bets };
    this.result = Math.floor(Math.random() * 37);
    this.spinStart = Date.now();
    this.spinDur = 4200 * Math.max(0.5, this.speed);
    const idx = WHEEL.indexOf(this.result);
    this.startOff = this.offset;
    // travel several laps and land on the winning pocket
    const laps = 4 + Math.floor(Math.random() * 2);
    const cur = ((Math.round(this.offset) % 37) + 37) % 37;
    this.endOff = this.offset + laps * 37 + ((idx - cur + 37) % 37);
    this.state = 'spinning';
    sound.play('roulette');
  }
  update() {
    if (this.state !== 'spinning') return;
    const t = Math.min(1, (Date.now() - this.spinStart) / this.spinDur);
    const e = 1 - Math.pow(1 - t, 3);
    const prev = Math.floor(this.offset);
    this.offset = this.startOff + (this.endOff - this.startOff) * e;
    if (Math.floor(this.offset) !== prev && t < 0.97) sound.play('click', { gain: 0.5, minGap: 25 });
    if (t >= 1) {
      this.offset = this.endOff;
      const n = this.result;
      let paid = 0;
      for (const [id, amt] of Object.entries(this.bets)) if (BETS[id].wins(n)) paid += amt * (BETS[id].pays + 1);
      if (n === 0) this.profile.unlock('h_zero');
      this.net = this.settle(this.staked(), paid);
      this.history.unshift(n); this.history.length = Math.min(this.history.length, 14);
      this.winners = new Set(Object.keys(BETS).filter(id => BETS[id].wins(n)));
      this.bets = {};
      this.state = 'betting';
      this.finishedAt = Date.now();
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state !== 'betting') return;
    const c = this.cursor;
    if (K === 'left') c.c = Math.max(-1, c.c - 1);
    else if (K === 'right') c.c = Math.min(c.r <= 2 ? 12 : 11, c.c + 1); // column 12 = the 2:1 column bets
    else if (K === 'up') c.r = Math.max(0, c.r - 1);
    else if (K === 'down') { c.r = Math.min(4, c.r + 1); if (c.r > 2) c.c = Math.min(11, c.c); }
    else if (K === '[' || K === '-') this.stepBet(-1);
    else if (K === ']' || K === '=' || K === '+') this.stepBet(1);
    else if (K === 'enter') { const id = this.cellBet(c.r, c.c); if (id) this.place(id); }
    else if (K === 'space') this.spin();
    else if (K === 'c') this.clear();
    else if (K === 'r') this.spin();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH, { shape: 'oval' });
    // ── wheel strip ──
    const stripY = 1;
    const cellW = 4;
    const visible = Math.floor((W - 8) / cellW);
    const mid = Math.floor(visible / 2);
    const x0 = Math.round(W / 2 - (visible * cellW) / 2);
    const frac = this.offset - Math.floor(this.offset);
    cv.fill(x0 - 1, stripY - 0, visible * cellW + 2, 3, [30, 18, 10]);
    for (let i = 0; i < visible; i++) {
      const pocket = WHEEL[(((Math.floor(this.offset) + i - mid) % 37) + 37) % 37];
      const x = Math.round(x0 + i * cellW - frac * cellW);
      if (x < x0 - 1 || x + cellW > x0 + visible * cellW + 1) continue;
      const bg = RGB[colorOf(pocket)];
      const dist = Math.abs(i - mid) / mid;
      const lit = shade(bg, 1.15 - dist * 0.55);
      cv.fill(x, stripY + 1, cellW - 1, 1, lit);
      cv.text(x + (pocket < 10 ? 1 : 0), stripY + 1, String(pocket).padStart(2), [245, 245, 240], lit, true);
    }
    // ball marker
    const bx = x0 + mid * cellW + 1;
    cv.set(bx, stripY, '▼', [250, 250, 250], null, true);
    cv.set(bx, stripY + 2, '▲', [250, 250, 250], null, true);
    if (this.state === 'betting' && this.finishedAt && now - this.finishedAt < 8000) {
      const n = this.result;
      cv.center(stripY + 4, ` ${n} ${colorOf(n).toUpperCase()} `, [250, 250, 250], RGB[colorOf(n)], true);
    }
    // ── betting board ──
    const bw = Math.min(W - 6, 12 * 5 + 10);
    const cw = Math.floor((bw - 10) / 12);
    const bx0 = Math.round(W / 2 - (cw * 12 + 10) / 2);
    const by0 = Math.max(stripY + 6, tH - 9);
    const cur = this.cursor;
    const cell = (x, y, w, id, label, bg) => {
      const sel = this.state === 'betting' && this.cellBet(cur.r, cur.c) === id;
      const win = this.state === 'betting' && this.winners && this.winners.has(id) && this.finishedAt && now - this.finishedAt < 8000;
      const b = win ? mix(bg, T.gold, 0.55 + 0.2 * Math.sin(now / 150)) : sel ? mix(bg, [255, 255, 255], 0.35) : bg;
      cv.fill(x, y, w, 1, b);
      cv.text(x + Math.floor((w - label.length) / 2), y, label, [245, 245, 240], b, true);
      addHot(x, y, w, null, () => this.place(id));
      if (this.bets[id]) cv.set(x + w - 1, y, '●', T.gold, b, true);
    };
    // zero
    for (let r = 0; r < 3; r++) cell(bx0, by0 + r, 4, 'n0', r === 1 ? '0' : '', RGB.green);
    for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
      const n = c * 3 + (3 - r);
      cell(bx0 + 5 + c * cw, by0 + r, cw - 1, 'n' + n, String(n), RGB[colorOf(n)]);
    }
    COLUMNS.forEach((b, r) => cell(bx0 + 5 + 12 * cw, by0 + r, 4, b.id, '2:1', shade(T.feltCenter, 0.7)));
    DOZENS.forEach((b, i) => cell(bx0 + 5 + i * 4 * cw, by0 + 3, 4 * cw - 1, b.id, b.label, shade(T.feltCenter, 0.7)));
    OUTSIDE.forEach((b, i) => cell(bx0 + 5 + i * 2 * cw, by0 + 4, 2 * cw - 1, b.id, b.label, b.id === 'red' ? RGB.red : b.id === 'black' ? RGB.black : shade(T.feltCenter, 0.7)));
    // history
    // history gets its own row so the centred result label doesn't cover it
    const hy = Math.min(stripY + 6, by0 - 1);
    cv.text(2, hy, 'last:', T.gray);
    this.history.forEach((n, i) => cv.text(8 + i * 3, hy, String(n).padStart(2), [245, 245, 240], RGB[colorOf(n)], true));
    // panel
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    const id = this.cellBet(cur.r, cur.c);
    if (this.state === 'betting') {
      cv.text(ax, tH + 1, 'CHIP', T.gold, null, true); cv.text(ax + 5, tH + 1, '$' + fmt(this.bet), T.white, null, true);
      if (id) cv.text(ax + 16, tH + 1, `on ${BETS[id].label} pays ${BETS[id].pays}:1`, T.gray);
      let x = ax;
      x += button(cv, x, tH + 2, '⏎', 'Place', T.green);
      x += button(cv, x, tH + 2, 'Space', this.staked() ? 'Spin' : 'Rebet & spin', T.gold);
      x = ax;
      x += button(cv, x, tH + 3, 'C', 'Clear', T.gray, this.staked() > 0);
      cv.text(x, tH + 3, '[ ] chip size', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 8000) cv.text(2, tH + 3, this.net > 0 ? `You won $${fmt(this.net)}!` : this.net < 0 ? `You lost $${fmt(-this.net)}` : 'Even', this.net > 0 ? T.gold : this.net < 0 ? T.red : T.cyan, null, true);
    } else cv.text(ax, tH + 2, 'No more bets…', T.gray, null, true);
    if (this.staked()) cv.text(2, tH + 4, `On the table: $${fmt(this.staked())}`, T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { RouletteScreen, WHEEL, BETS, colorOf };
