'use strict';
// Derby: six horses, fresh odds every race. Back one to win. Each horse's payout is set
// from its true win chance with a 4% margin, so every horse pays back 96%.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

const MARGIN = 0.96;
const STABLE = [
  { name: 'Copper Kettle', col: [230, 140, 60] }, { name: 'Midnight Tax', col: [120, 120, 255] },
  { name: 'Lucky Biscuit', col: [240, 210, 90] }, { name: 'Thunder Pants', col: [90, 210, 255] },
  { name: "Grandma's Revenge", col: [240, 90, 160] }, { name: 'Sir Gallops', col: [120, 230, 120] },
  { name: 'Wet Paint', col: [200, 200, 210] }, { name: 'Tax Refund', col: [100, 230, 190] },
  { name: 'Noodle Legs', col: [255, 170, 120] }, { name: 'Last Orders', col: [200, 120, 255] },
  { name: 'Pocket Rocket', col: [255, 90, 90] }, { name: 'Disco Biscuit', col: [255, 230, 160] },
];
const LANES = 6;

function newCard() {
  const pool = STABLE.slice().sort(() => Math.random() - 0.5).slice(0, LANES);
  // strengths: a favourite, a few mid-pack, a longshot or two
  const raw = pool.map(() => Math.pow(Math.random(), 1.6) * 0.9 + 0.12);
  const tot = raw.reduce((a, b) => a + b, 0);
  return pool.map((h, i) => {
    const p = raw[i] / tot;
    const odds = Math.max(1.2, Math.floor((MARGIN / p) * 10) / 10); // total return per $1 (decimal odds)
    const form = [...Array(4)].map(() => Math.min(6, Math.max(1, Math.round(1 + Math.random() * 5 * (1 - p * 2.2)))));
    return { ...h, p, odds, form: form.join('') };
  });
}
function pickWinner(card, r = Math.random()) {
  for (let i = 0; i < card.length; i++) { r -= card[i].p; if (r <= 0) return i; }
  return card.length - 1;
}

class DerbyScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'derby', title: 'Derby' }, o));
    this.card = newCard(); this.sel = 0; this.state = 'betting'; this.results = [];
    this.helpHint = '↑↓ horse · Space race · ? help';
  }
  start() {
    if (this.state === 'racing') return;
    if (this.state === 'done') { this.card = newCard(); this.state = 'betting'; this.pos = null; return; }
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.pick = this.sel; this.staked = this.bet;
    this.winner = pickWinner(this.card);
    // finishing times: the winner is fastest, the rest spread out behind
    const base = 7000 * Math.max(0.5, this.speed);
    this.times = this.card.map((h, i) => base * (1.04 + Math.random() * 0.14 - h.p * 0.08));
    const best = Math.min(...this.times.filter((_, i) => i !== this.winner));
    this.times[this.winner] = best * (0.97 - Math.random() * 0.02);
    this.phase = this.card.map(() => Math.random() * 6.28);
    this.t0 = Date.now(); this.state = 'racing'; this.net = null; this.order = null;
    sound.play('bugle');
  }
  progress(i, el) {
    const T0 = this.times[i], t = Math.min(1, el / T0);
    // wobbly pace: horses surge and fade, but everyone arrives exactly at their finish time
    const wob = 0.045 * Math.sin(el / 380 + this.phase[i]) * Math.sin(Math.PI * t);
    return Math.max(0, Math.min(1, t + wob));
  }
  finishNow() { if (this.state === 'racing') { this.t0 = -1e9; this.update(); } }
  update() {
    if (this.state !== 'racing') return;
    const el = Date.now() - this.t0;
    if (el > 1500 && Math.floor(el / 1500) !== Math.floor((el - 60) / 1500)) sound.play('gallop', { gain: 0.6, minGap: 800 });
    if (el >= Math.max(...this.times)) {
      this.order = this.card.map((_, i) => i).sort((a, b) => this.times[a] - this.times[b]);
      const won = this.pick === this.winner, h = this.card[this.pick];
      this.net = this.settle(this.staked, won ? payout(this.staked, h.odds) : 0);
      if (won && h.odds >= 15) this.profile.unlock('h_derby');
      this.results.unshift({ name: this.card[this.winner].name, col: this.card[this.winner].col, won });
      this.results.length = Math.min(this.results.length, 6);
      this.state = 'done';
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'racing') return;
    if (K === 'up') { this.sel = (this.sel + LANES - 1) % LANES; sound.play('click', { gain: 0.4 }); }
    else if (K === 'down') { this.sel = (this.sel + 1) % LANES; sound.play('click', { gain: 0.4 }); }
    else if (K >= '1' && K <= String(LANES)) this.sel = +K - 1;
    else if (K === 'left') this.stepBet(-1);
    else if (K === 'right') this.stepBet(1);
    else if (K === 'space' || K === 'enter') this.start();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now();
    // grass + track
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([30, 90, 40], [14, 50, 22], y / tH));
    cv.center(0, 'D  E  R  B  Y', T.gold, null, true);
    const laneH = tH >= 22 ? 3 : 2;
    const y0 = Math.max(2, Math.round((tH - LANES * laneH) / 2));
    const infoW = Math.min(34, Math.floor(W * 0.38));
    const trackX = infoW + 1, trackW = W - trackX - 3;
    const el = this.state === 'racing' ? now - this.t0 : null;
    this.card.forEach((h, i) => {
      const y = y0 + i * laneH, on = i === this.sel, picked = this.state !== 'betting' && i === this.pick;
      const bg = on && this.state !== 'racing' ? [40, 46, 84] : [18, 22, 38];
      cv.fill(0, y, infoW, laneH, bg);
      cv.text(1, y, `${i + 1}`, [10, 10, 10], h.col, true);
      cv.text(3, y, h.name.slice(0, infoW - 12), on ? T.white : [210, 214, 224], bg, on);
      const odds = `${h.odds.toFixed(1)}×`;
      cv.text(infoW - odds.length - 1, y, odds, h.odds >= 10 ? T.gold : T.cyan, bg, true);
      if (laneH >= 2) cv.text(3, y + 1, `form ${h.form}${picked ? '  ◀ your pick' : ''}`, picked ? T.gold : T.dim, bg);
      for (let j = 0; j < laneH; j++) addHot(0, y + j, infoW, null, () => { if (this.state !== 'racing') { this.sel = i; sound.play('click', { gain: 0.4 }); } });
      // lane
      const ly = y + laneH - 1;
      for (let x = trackX; x < trackX + trackW; x++) cv.set(x, ly, '▁', [120, 90, 60], mix([150, 110, 70], [110, 80, 50], (x + i) % 2 ? 0.2 : 0));
      cv.set(trackX + trackW, ly, '▌', T.white, null, true);
      let p = 0;
      if (this.state === 'racing') p = this.progress(i, el);
      else if (this.state === 'done') p = 1;
      const hx = trackX + Math.round(p * (trackW - 5));
      const gallop = this.state === 'racing' && Math.floor((el + i * 90) / 160) % 2;
      const body = gallop ? '▗▅▆▙▘' : '▖▅▆▙▝';
      cv.text(hx, ly - (laneH >= 3 ? 1 : 0), ' ▟▀', h.col, null, true);
      if (laneH >= 3) cv.text(hx, ly, body, h.col, mix([150, 110, 70], [110, 80, 50], 0.1), true);
      else cv.text(hx, ly, body, h.col, null, true);
      cv.set(hx + 2, ly - (laneH >= 3 ? 1 : 0), String(i + 1), [10, 10, 10], h.col, true);
      if (this.order) { const place = this.order.indexOf(i) + 1; cv.text(trackX + trackW + 1, ly, String(place), place === 1 ? T.gold : T.gray, null, true); }
    });
    const by = y0 + LANES * laneH + 1;
    if (this.state === 'done') {
      const w = this.card[this.winner];
      cv.center(Math.min(tH - 1, by), `${w.name} wins!  ${this.pick === this.winner ? `You win +$${fmt(this.net)}` : `you lost $${fmt(this.staked)}`}`, this.pick === this.winner ? T.green : T.red, null, true);
    } else if (this.state === 'betting') cv.center(Math.min(tH - 1, by), `$${fmt(this.bet)} on ${this.card[this.sel].name} pays $${fmt(payout(this.bet, this.card[this.sel].odds))}`, T.white, null, true);
    if (this.results.length && by + 1 < tH) {
      let rx = Math.round(W / 2 - this.results.length * 8);
      for (const r of this.results) { const s = r.name.split(' ')[0]; cv.text(rx, by + 1, s, r.won ? T.gold : r.col, null, r.won); rx += 16; }
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `on #${this.sel + 1} at ${this.card[this.sel].odds.toFixed(1)}×`, T.gray);
    if (this.state === 'racing') cv.text(ax, tH + 2, 'and they\'re off…', T.gray);
    else button(cv, ax, tH + 2, 'Space', this.state === 'done' ? 'Next race' : 'Start race', T.gold);
    cv.text(ax, tH + 3, '↑↓ or 1-6 horse · ←→ bet', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { DerbyScreen, newCard, pickWinner, MARGIN };
