'use strict';
// Scratchers: buy a ticket, scratch 9 boxes, match 3 of the same prize to win it. ~95% payback.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

// prize (× ticket price) and the chance a ticket wins it
const PRIZES = [[1, 0.2], [2, 0.12], [5, 0.05], [10, 0.015], [50, 0.0015], [500, 0.00008]];
const rtp = () => PRIZES.reduce((a, [m, p]) => a + m * p, 0);
const COLS = { 1: [150, 160, 180], 2: [90, 200, 255], 5: [90, 230, 130], 10: [255, 200, 70], 50: [255, 120, 70], 500: [230, 90, 255] };

function makeTicket(r = Math.random()) {
  let win = 0;
  for (const [m, p] of PRIZES.slice().reverse()) { if (r < p) { win = m; break; } r -= p; }
  const cells = [];
  if (win) cells.push(win, win, win);
  const counts = {};
  const others = PRIZES.map(([m]) => m).filter(m => m !== win);
  while (cells.length < 9) {
    const m = others[Math.floor(Math.random() * others.length)];
    if ((counts[m] || 0) >= 2) continue;
    counts[m] = (counts[m] || 0) + 1; cells.push(m);
  }
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  return { cells, win };
}

class ScratchScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'scratch', title: 'Scratchers' }, o));
    this.ticket = null; this.cur = 4; this.state = 'betting'; this.wins = 0;
    this.helpHint = 'Space buy · arrows + Enter scratch · A all · ? help';
  }
  buy() {
    if (this.state === 'playing') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.ticket = makeTicket(); this.price = this.bet;
    this.open = new Set(); this.state = 'playing'; this.net = null; this.cur = 4;
    sound.play('card');
  }
  scratch(i) {
    if (this.state !== 'playing' || this.open.has(i)) return;
    this.open.add(i); sound.play('scratch', { gain: 0.8, minGap: 30 });
    if (this.open.size === 9) this.finish();
  }
  scratchAll() { if (this.state === 'playing') for (let i = 0; i < 9; i++) this.scratch(i); }
  finish() {
    const w = this.ticket.win;
    this.net = this.settle(this.price, w * this.price);
    if (w >= 50) this.profile.unlock('h_scratch');
    this.state = 'done'; this.finishedAt = Date.now();
  }
  finishNow() { this.scratchAll(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'playing') {
      const r = Math.floor(this.cur / 3), c = this.cur % 3;
      if (K === 'left') this.cur = r * 3 + (c + 2) % 3;
      else if (K === 'right') this.cur = r * 3 + (c + 1) % 3;
      else if (K === 'up') this.cur = ((r + 2) % 3) * 3 + c;
      else if (K === 'down') this.cur = ((r + 1) % 3) * 3 + c;
      else if (K === 'enter' || K === 'space') this.scratch(this.cur);
      else if (K >= '1' && K <= '9') this.scratch(+K - 1);
      else if (K === 'a') this.scratchAll();
      return;
    }
    if (K === 'left') this.stepBet(-1);
    else if (K === 'right') this.stepBet(1);
    else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.buy();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now();
    this.drawFelt(cv, tH, { shape: 'oval' });
    const cw = Math.min(14, Math.floor((W - 30) / 3)), chh = tH >= 22 ? 4 : 3, gap = 1;
    const tw = cw * 3 + gap * 2 + 4, th = chh * 3 + gap * 2 + 5;
    const tx = Math.round(W / 2 - tw / 2), ty = Math.max(1, Math.round(tH / 2 - th / 2));
    // ticket
    const paper = [245, 236, 205];
    cv.box(tx, ty, tw, th, [200, 60, 80], paper, 'double');
    cv.center(ty + 1, '★ LUCKY  SCRATCH ★', [180, 30, 60], paper, true, tx + tw / 2);
    cv.center(ty + 2, 'match 3 to win', [120, 100, 80], paper, false, tx + tw / 2);
    const t = this.ticket, live = this.state !== 'betting' && t;
    const winning = live && this.state === 'done' && t.win;
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3), c = i % 3, x = tx + 2 + c * (cw + gap), y = ty + 3 + r * (chh + gap);
      const opened = live && this.open.has(i);
      const on = this.state === 'playing' && i === this.cur;
      if (!opened) {
        const base = on ? [200, 200, 215] : [165, 168, 180];
        for (let j = 0; j < chh; j++) for (let k = 0; k < cw; k++) cv.set(x + k, y + j, (k + j) % 3 ? '░' : '▒', shade(base, 0.8), base);
        if (on) cv.center(y + Math.floor(chh / 2), ' SCRATCH ', [20, 20, 30], [230, 230, 240], true, x + cw / 2);
        else if (this.state === 'playing') cv.center(y + Math.floor(chh / 2), String(i + 1), [90, 92, 105], base, true, x + cw / 2);
      } else {
        const m = t.cells[i], hit = winning && m === t.win;
        const bg = hit ? (Math.floor(now / 250) % 2 ? [255, 230, 120] : [250, 210, 80]) : [252, 248, 232];
        cv.fill(x, y, cw, chh, bg);
        cv.center(y + Math.floor(chh / 2), `$${fmt(m * this.price)}`, shade(COLS[m], hit ? 0.55 : 0.75), bg, true, x + cw / 2);
        if (chh >= 4) cv.center(y + 1, `${m}×`, [150, 140, 120], bg, false, x + cw / 2);
      }
      for (let j = 0; j < chh; j++) addHot(x, y + j, cw, null, () => { if (this.state === 'playing') { this.cur = i; this.scratch(i); } });
    }
    const msgY = Math.min(tH - 1, ty + th);
    if (this.state === 'done') cv.center(msgY, t.win ? `WINNER! +$${fmt(this.net)}` : 'no match this time', t.win ? T.green : T.red, null, true);
    else if (this.state === 'betting') cv.center(msgY, `ticket $${fmt(this.bet)} · top prize $${fmt(this.bet * 500)}`, T.white, null, true);
    // prize list on the right
    const px = tx + tw + 3;
    if (px + 16 < W) {
      cv.text(px, ty + 1, 'PRIZES', T.gold, null, true);
      PRIZES.slice().reverse().forEach(([m, p], i) => cv.text(px, ty + 3 + i, `${String(m).padStart(3)}×  1 in ${fmt(Math.round(1 / p))}`, COLS[m], null, false));
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `TICKET $${fmt(this.bet)}`, T.gold, null, true);
    if (this.state === 'playing') { let x = ax; x += button(cv, x, tH + 2, '⏎', 'Scratch', T.cyan); button(cv, x, tH + 2, 'A', 'Scratch all', T.purple); cv.text(ax, tH + 3, 'arrows or 1-9 pick a box', T.gray); }
    else { button(cv, ax, tH + 2, 'Space', 'Buy ticket', T.gold); cv.text(ax, tH + 3, '←→ ticket price', T.gray); }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { ScratchScreen, makeTicket, rtp, PRIZES };
