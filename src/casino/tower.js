'use strict';
// Tower: climb 8 floors. Each floor has a few doors hiding traps. Pick a safe door to climb;
// the multiplier grows each floor. Cash out any time. Payback 97% at every floor and difficulty.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const FLOORS = 8, EDGE = 0.97, MAX_BET = 10000;
const LEVELS = [
  { id: 'easy', name: 'Easy', doors: 4, traps: 1, col: [90, 220, 130] },
  { id: 'medium', name: 'Medium', doors: 3, traps: 1, col: [255, 200, 70] },
  { id: 'hard', name: 'Hard', doors: 2, traps: 1, col: [255, 120, 70] },
  { id: 'expert', name: 'Expert', doors: 5, traps: 3, col: [230, 70, 110] },
];
function multiplier(level, floors) {
  if (!floors) return 1;
  const p = (level.doors - level.traps) / level.doors;
  return Math.floor((EDGE / Math.pow(p, floors)) * 100) / 100;
}

class TowerScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'tower', title: 'Tower' }, o));
    this.winSound = 'cashout';
    const li = LEVELS.findIndex(l => l.id === this.cfg.towerLevel);
    this.level = LEVELS[li < 0 ? 1 : li];
    this.state = 'betting'; this.floor = 0; this.picks = []; this.layout = []; this.cursor = 0;
    this.bet = Math.min(this.bet, this.maxBet());
    this.helpHint = 'Space start · 1-5 door · C cash out · ? help';
  }
  maxBet() { return Math.min(require('./base').limitFor(this.profile.bankroll), this.profile.bankroll); }
  start() {
    if (this.state === 'playing') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    const L = this.level;
    // traps for every floor are decided up front
    this.layout = [...Array(FLOORS)].map(() => {
      const traps = new Set();
      while (traps.size < L.traps) traps.add(Math.floor(Math.random() * L.doors));
      return traps;
    });
    this.floor = 0; this.picks = []; this.cursor = Math.floor(L.doors / 2); this.state = 'playing'; this.net = null; this.boom = null;
    sound.play('deal');
  }
  pick(d) {
    if (this.state !== 'playing' || d < 0 || d >= this.level.doors) return;
    this.picks.push(d);
    if (this.layout[this.floor].has(d)) {
      this.boom = { floor: this.floor, door: d };
      this.state = 'over'; this.finishedAt = Date.now(); this.net = this.settle(this.bet, 0);
      sound.play('boom');
      return;
    }
    this.floor++;
    sound.play('gem', { step: this.floor - 1, minGap: 0 });
    if (this.floor >= FLOORS) { this.cashout(); if (this.level.id === 'expert') this.profile.unlock('h_tower'); }
  }
  cashout() {
    if (this.state !== 'playing') return;
    if (!this.floor) return this.flash('Climb at least one floor first');
    const m = multiplier(this.level, this.floor);
    this.state = 'over'; this.cashedAt = m; this.finishedAt = Date.now();
    this.net = this.settle(this.bet, payout(this.bet, m));
  }
  // leaving mid-climb banks what you have (or forfeits nothing if you haven't climbed)
  finishNow() { if (this.state === 'playing' && this.floor) this.cashout(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    const L = this.level;
    if (this.state === 'playing') {
      if (K === 'left') this.cursor = (this.cursor + L.doors - 1) % L.doors;
      else if (K === 'right') this.cursor = (this.cursor + 1) % L.doors;
      else if (K === 'enter' || K === 'space' || K === 'up') this.pick(this.cursor);
      else if (K >= '1' && K <= '5') this.pick(+K - 1);
      else if (K === 'c') this.cashout();
      return;
    }
    if (K === 'left') this.stepBet(-1);
    else if (K === 'right') this.stepBet(1);
    else if (K === 'up' || K === 'down') {
      const i = LEVELS.indexOf(L), n = LEVELS.length;
      this.level = LEVELS[(i + (K === 'up' ? 1 : n - 1)) % n]; this.cfg.towerLevel = this.level.id; sound.play('click');
    } else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.start();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, L = this.level;
    // Tower climbs a stone keep, not a casino felt.
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([26, 22, 20], [10, 8, 8], y / tH + Math.abs(x - W/2)/(W/2)*0.15));
    const playing = this.state === 'playing', over = this.state === 'over';
    // tower geometry: floors stack upward; compress rows on short terminals
    const rowH = tH >= 26 ? 2 : 1;
    const dw = Math.min(10, Math.floor(34 / L.doors)), gap = 1;
    const tw = L.doors * dw + (L.doors - 1) * gap + 4;
    const tx = Math.round(W / 2 - tw / 2) - 6;
    const yTop = Math.max(1, Math.round(tH / 2 - (FLOORS * rowH) / 2));
    const sx = tx + tw + 6, sy = Math.round(tH / 2) - 1; // status block to the right of the tower
    for (let f = 0; f < FLOORS; f++) {
      const y = yTop + (FLOORS - 1 - f) * rowH;
      const isCur = playing && f === this.floor;
      const done = f < this.floor && this.state !== 'betting';
      const mult = multiplier(L, f + 1);
      cv.text(tx - 9, y, `${mult >= 1000 ? fmt(Math.round(mult)) : mult.toFixed(2)}×`.padStart(8), isCur ? T.gold : done ? T.green : T.dim, null, isCur);
      for (let d = 0; d < L.doors; d++) {
        const x = tx + 2 + d * (dw + gap);
        const picked = this.picks[f] === d && (done || (this.boom && this.boom.floor === f));
        const trap = this.layout[f] && this.layout[f].has(d);
        const reveal = over && this.layout[f] && f <= Math.max(this.floor, this.boom ? this.boom.floor : 0);
        let bg = [36, 30, 26], fg = T.gray, label = '';
        if (isCur) { bg = d === this.cursor ? mix(L.col, [20, 20, 20], 0.35) : [70, 56, 40]; fg = T.white; label = String(d + 1); }
        if (picked && !trap) { bg = [40, 140, 80]; fg = T.white; label = '◆'; }
        if (picked && trap) { bg = [200, 40, 50]; fg = T.white; label = '✸'; }
        else if (reveal && trap) { bg = [90, 30, 36]; fg = [255, 140, 140]; label = '✸'; }
        else if (reveal && !picked) { bg = [30, 60, 44]; fg = [140, 220, 170]; label = '◆'; }
        for (let j = 0; j < rowH; j++) cv.fill(x, y + j - (rowH - 1), dw, 1, bg);
        if (label) cv.center(y, label, fg, bg, true, x + dw / 2);
        if (isCur) addHot(x, y, dw, null, () => this.pick(d));
      }
      if (isCur) cv.text(tx + tw, y, y >= sy && y <= sy + 2 ? '◀' : '◀ pick a door', T.gold, null, true); // don't run into the status text
    }
    cv.center(Math.max(0, yTop - 1) , `T O W E R  ·  ${L.name.toUpperCase()}`, this.ink(), null, true, tx + tw / 2);
    // status
    const sw = Math.max(0, W - sx - 2);
    const say = (dy, s, c, b) => { if (sw > 8) cv.text(sx, sy + dy, s.slice(0, sw), c, null, b); };
    if (playing) {
      const now = multiplier(L, this.floor), next = multiplier(L, this.floor + 1);
      say(0, `floor ${this.floor}/${FLOORS}`, T.white, true);
      say(1, `now ${now.toFixed(2)}× = $${fmt(payout(this.bet, now))}`, this.floor ? T.green : T.gray, true);
      say(2, `next ${next.toFixed(2)}×`, T.gold);
    } else if (over && this.boom) { say(0, 'TRAP!', T.red, true); say(1, `lost $${fmt(this.bet)}`, T.red); }
    else if (over) { say(0, `Cashed out ${this.cashedAt.toFixed(2)}×`, T.green, true); say(1, `+$${fmt(this.net)}`, T.green, true); }
    else { say(0, `${L.doors} doors, ${L.traps} trap${L.traps > 1 ? 's' : ''}`, T.white, true); say(1, `top floor pays ${fmt(multiplier(L, FLOORS))}×`, T.gold); say(2, '↑↓ difficulty', T.gray); }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `${L.name} (↑↓)`, L.col);
    let x = ax;
    if (playing) {
      x += button(cv, x, tH + 2, 'C', this.floor ? `Cash out $${fmt(payout(this.bet, multiplier(L, this.floor)))}` : 'Cash out', T.green, this.floor > 0);
      cv.text(ax, tH + 3, '1-5 or ←→ Enter: open a door', T.gray);
    } else {
      x += button(cv, x, tH + 2, 'Space', 'Start climbing', T.gold);
      cv.text(ax, tH + 3, '←→ bet · ↑↓ difficulty', T.gray);
    }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { TowerScreen, multiplier, LEVELS, FLOORS };
