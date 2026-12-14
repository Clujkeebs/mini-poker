'use strict';
// Sic Bo: three dice. Bet on Small/Big, single numbers, any triple, or the exact total.
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

const sum = d => d[0] + d[1] + d[2];
const isTriple = d => d[0] === d[1] && d[1] === d[2];
// pays = profit multiple (X to 1). Totals follow the usual layout odds.
const TOTAL_PAYS = { 4: 60, 5: 30, 6: 17, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 17, 16: 30, 17: 60 };
const BETS = {};
const ROWS = [];
ROWS.push(['small', 'triple', 'big'].map(id => id));
BETS.small = { label: 'SMALL 4-10', short: 'SMALL', note: '1 to 1', win: d => !isTriple(d) && sum(d) <= 10 ? 1 : -1 };
BETS.big = { label: 'BIG 11-17', short: 'BIG', note: '1 to 1', win: d => !isTriple(d) && sum(d) >= 11 ? 1 : -1 };
BETS.triple = { label: 'ANY TRIPLE', short: 'TRIPLE', note: '30 to 1', win: d => (isTriple(d) ? 30 : -1) };
ROWS.push([1, 2, 3, 4, 5, 6].map(n => {
  const id = 's' + n;
  BETS[id] = { label: `⚀⚁⚂⚃⚄⚅`[n - 1] + ` ${n}`, short: String(n), note: '1/2/12', win: d => { const c = d.filter(x => x === n).length; return c === 3 ? 12 : c || -1; } };
  return id;
}));
const totalRow = ns => ns.map(n => { const id = 't' + n; BETS[id] = { label: String(n), short: String(n), note: `${TOTAL_PAYS[n]}:1`, win: d => (sum(d) === n && !(isTriple(d) && (n === 3 || n === 18)) ? TOTAL_PAYS[n] : -1) }; return id; });
ROWS.push(totalRow([4, 5, 6, 7, 8, 9, 10]));
ROWS.push(totalRow([11, 12, 13, 14, 15, 16, 17]));

// exact payback of a bet over all 216 outcomes
function rtp(id) {
  let ret = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) { const w = BETS[id].win([a, b, c]); ret += w > 0 ? w + 1 : 0; }
  return ret / 216;
}
const PIPS = {
  1: ['     ', '  ●  ', '     '], 2: ['●    ', '     ', '    ●'], 3: ['●    ', '  ●  ', '    ●'],
  4: ['●   ●', '     ', '●   ●'], 5: ['●   ●', '  ●  ', '●   ●'], 6: ['●   ●', '●   ●', '●   ●'],
};

class SicBoScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'sicbo', title: 'Sic Bo' }, o));
    this.bets = {}; this.cur = { r: 0, c: 0 }; this.state = 'betting'; this.dice = [1, 2, 3]; this.history = [];
    this.helpHint = 'arrows move · Enter chip · Space roll · ? help';
  }
  staked() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }
  selId() { const row = ROWS[this.cur.r]; return row[Math.min(this.cur.c, row.length - 1)]; }
  place(id) {
    if (this.state !== 'betting') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.bets[id] = (this.bets[id] || 0) + this.bet;
    sound.play('chip', { minGap: 20 });
  }
  clear() { const s = this.staked(); this.profile.bankroll += s; this.profile.inPlay -= s; this.bets = {}; this.profile.save(); }
  roll() {
    if (this.state !== 'betting') return;
    if (!this.staked()) {
      const last = this.lastBets || {}, need = Object.values(last).reduce((a, b) => a + b, 0);
      if (!need) return this.flash('Place a bet first (Enter)');
      if (need > this.profile.bankroll) return this.flash('Not enough chips to repeat');
      if (!this.canTake(need)) return this.flash('Your last bet is over the table max now');
      for (const [k, v] of Object.entries(last)) { if (this.take(v)) this.bets[k] = v; }
    }
    this.lastBets = { ...this.bets };
    this.result = [1, 2, 3].map(() => 1 + Math.floor(Math.random() * 6));
    this.rollAt = Date.now(); this.rollDur = 1500 * Math.max(0.5, this.speed);
    this.state = 'rolling'; this.winners = null;
    sound.play('dice');
  }
  finishNow() { if (this.state === 'rolling') { this.rollAt = 0; this.update(); } }
  update() {
    if (this.state !== 'rolling') return;
    const t = (Date.now() - this.rollAt) / this.rollDur;
    if (t < 1) {
      if (Math.random() < 0.5) { this.dice = this.dice.map((d, i) => (t > 0.45 + i * 0.18 ? this.result[i] : 1 + Math.floor(Math.random() * 6))); sound.play('click', { gain: 0.3, minGap: 60 }); }
      return;
    }
    const d = this.dice = this.result.slice();
    let paid = 0;
    this.winners = new Set();
    for (const [id, amt] of Object.entries(this.bets)) { const w = BETS[id].win(d); if (w > 0) { paid += amt * (w + 1); this.winners.add(id); } }
    for (const id of Object.keys(BETS)) if (BETS[id].win(d) > 0) this.winners.add(id);
    if (isTriple(d) && this.bets.triple) this.profile.unlock('h_sicbo');
    this.net = this.settle(this.staked(), paid);
    this.history.unshift(d); this.history.length = Math.min(this.history.length, 10);
    this.bets = {}; this.state = 'betting'; this.finishedAt = Date.now();
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state !== 'betting') return;
    const c = this.cur, rowLen = r => ROWS[r].length;
    const move = (nr) => { c.c = Math.round((c.c + 0.5) / rowLen(c.r) * rowLen(nr) - 0.5); c.r = nr; c.c = Math.max(0, Math.min(rowLen(nr) - 1, c.c)); };
    if (K === 'left') c.c = (c.c + rowLen(c.r) - 1) % rowLen(c.r);
    else if (K === 'right') c.c = (c.c + 1) % rowLen(c.r);
    else if (K === 'up') move((c.r + ROWS.length - 1) % ROWS.length);
    else if (K === 'down') move((c.r + 1) % ROWS.length);
    else if (K === 'enter') this.place(this.selId());
    else if (K === '[') this.stepBet(-1);
    else if (K === ']') this.stepBet(1);
    else if (K === 'c' || K === 'backspace') { this.clear(); sound.play('chip'); }
    else if (K === 'space' || K === 'r') this.roll();
  }
  drawDie(cv, x, y, v, hot) {
    const bg = hot ? [255, 250, 235] : [235, 232, 222], fg = [190, 20, 40];
    cv.fill(x, y, 7, 3, bg);
    PIPS[v].forEach((row, j) => cv.text(x + 1, y + j, row, fg, bg, true));
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now();
    this.drawFelt(cv, tH, { shape: 'oval' });
    cv.center(1, 'S I C   B O', this.ink(), null, true);
    // dice
    const dx = Math.round(W / 2 - 13);
    this.dice.forEach((v, i) => this.drawDie(cv, dx + i * 9, 3, v, this.state === 'rolling'));
    const s = sum(this.dice);
    if (this.state === 'rolling') cv.center(7, 'rolling…', T.gray, null, true);
    else if (this.winners) cv.center(7, `${s}  ${isTriple(this.dice) ? 'TRIPLE!' : s <= 10 ? 'SMALL' : 'BIG'}${this.net ? (this.net > 0 ? `   WIN +$${fmt(this.net)}` : `   lost $${fmt(-this.net)}`) : ''}`, this.net > 0 ? T.green : this.net < 0 ? T.red : T.white, null, true);
    else cv.center(7, 'place chips on the layout, then roll', T.gray, null, true);
    // layout
    const lw = Math.min(W - 4, 84), lx = Math.round(W / 2 - lw / 2);
    let y = 9;
    const rowH = tH - y >= 13 ? 3 : 2;
    ROWS.forEach((row, r) => {
      const cw = Math.floor(lw / row.length);
      row.forEach((id, i) => {
        const b = BETS[id], x = lx + i * cw, on = this.state === 'betting' && this.cur.r === r && Math.min(this.cur.c, row.length - 1) === i;
        const win = this.winners && this.winners.has(id) && now - this.finishedAt < 5000;
        let bg = r === 0 ? [30, 60, 110] : r === 1 ? [26, 84, 60] : [60, 40, 90];
        if (win) bg = Math.floor(now / 300) % 2 ? [200, 160, 40] : [120, 96, 30];
        if (on) bg = mix(bg, [255, 255, 255], 0.25);
        cv.fill(x, y, cw - 1, rowH, bg);
        cv.center(y, b.label, on ? T.white : [225, 228, 235], bg, true, x + (cw - 1) / 2);
        const amt = this.bets[id];
        cv.center(y + rowH - 1, amt ? `$${fmt(amt)}` : b.note, amt ? T.gold : [150, 160, 180], bg, !!amt, x + (cw - 1) / 2);
        for (let j = 0; j < rowH; j++) addHot(x, y + j, cw - 1, null, () => { this.cur = { r, c: i }; this.place(id); });
      });
      y += rowH + (rowH === 3 ? 0 : 0);
    });
    // history
    let hx = Math.round(W / 2 - this.history.length * 3);
    if (y + 1 < tH) for (const d of this.history) { const t = `${sum(d)}`; cv.text(hx, y + 1, t.padStart(2), isTriple(d) ? T.gold : sum(d) <= 10 ? T.cyan : T.orange, null, true); hx += 6; }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `CHIP $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, `on the table $${fmt(this.staked())}`, T.gray);
    let x = ax;
    x += button(cv, x, tH + 2, 'Space', this.staked() || !this.lastBets ? 'Roll' : 'Repeat & roll', T.gold, this.state === 'betting');
    x += button(cv, x, tH + 2, '⏎', 'Chip', T.cyan, this.state === 'betting');
    button(cv, x, tH + 2, 'C', 'Clear', T.red, this.state === 'betting' && this.staked() > 0);
    cv.text(ax, tH + 3, 'arrows move · [ ] chip size', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { SicBoScreen, BETS, rtp };
