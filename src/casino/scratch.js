'use strict';
// Scratchers: buy a ticket, scratch 9 boxes, match 3 of the same prize to win it. ~95% payback.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

// prize (× ticket price) and the chance a ticket wins it
const PRIZES = [[1, 0.2], [2, 0.12], [5, 0.05], [10, 0.015], [50, 0.0015], [500, 0.00008]];
// three ticket styles, all ~95% payback: classic, rare-but-huge, frequent-small
const TICKETS = [
  { id: 'lucky', name: 'LUCKY SCRATCH', blurb: 'the classic', prizes: PRIZES,
    paper: [245, 236, 205], edge: [200, 60, 80], ink: [180, 30, 60], cover: [165, 168, 180] },
  { id: 'blast', name: 'CASH BLAST', blurb: 'rare wins, huge hits', prizes: [[2, 0.14], [5, 0.05], [20, 0.01], [100, 0.0012], [1000, 0.0001]],
    paper: [220, 240, 255], edge: [40, 110, 230], ink: [20, 70, 180], cover: [120, 150, 200] },
  { id: 'gold', name: 'GOLD RUSH', blurb: 'lots of small wins', prizes: [[1, 0.2], [2, 0.12], [3, 0.06], [5, 0.035], [10, 0.01], [100, 0.0005]],
    paper: [250, 238, 190], edge: [190, 140, 30], ink: [140, 90, 10], cover: [200, 170, 90] },
];
const rtp = (prizes = PRIZES) => prizes.reduce((a, [m, p]) => a + m * p, 0);
const RAMP = [[150, 160, 180], [90, 200, 255], [90, 230, 130], [255, 200, 70], [255, 120, 70], [230, 90, 255]];
const colOf = (prizes, m) => RAMP[Math.round(prizes.findIndex(([x]) => x === m) * (RAMP.length - 1) / Math.max(1, prizes.length - 1))];

function makeTicket(r = Math.random(), PRIZES = TICKETS[0].prizes) {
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
    this.kind = Math.max(0, TICKETS.findIndex(t => t.id === this.cfg.scratchKind));
    this.helpHint = 'Space buy · T ticket type · arrows + Enter scratch · A all · ? help';
  }
  buy() {
    if (this.state === 'playing') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.style = TICKETS[this.kind];
    this.ticket = makeTicket(Math.random(), this.style.prizes); this.price = this.bet;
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
    if (K === 't' || K === 'up' || K === 'down') { this.kind = (this.kind + (K === 'up' ? TICKETS.length - 1 : 1)) % TICKETS.length; this.cfg.scratchKind = TICKETS[this.kind].id; this.ticket = null; this.state = 'betting'; sound.play('click'); return; }
    if (K === 'left') this.stepBet(-1);
    else if (K === 'right') this.stepBet(1);
    else if ((K === 'space' || K === 'enter') && !this.justFinished()) this.buy();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now();
    this.drawStage(cv, tH, 'burst', [[60, 20, 70], [18, 6, 24]], [255, 200, 70]);
    const cw = Math.min(14, Math.floor((W - 30) / 3)), chh = tH >= 22 ? 4 : 3, gap = 1;
    const tw = cw * 3 + gap * 2 + 4, th = chh * 3 + gap * 2 + 5;
    const tx = Math.round(W / 2 - tw / 2), ty = Math.max(1, Math.round(tH / 2 - th / 2));
    // ticket
    const st = this.state === 'betting' || !this.style ? TICKETS[this.kind] : this.style, P = st.prizes, top = P[P.length - 1][0];
    const paper = st.paper;
    cv.box(tx, ty, tw, th, st.edge, paper, 'double');
    cv.center(ty + 1, `★ ${st.name.split('').join(' ').replace(/   /g, '  ')} ★`.slice(0, tw - 2), st.ink, paper, true, tx + tw / 2);
    cv.center(ty + 2, 'match 3 to win', shade(st.ink, 0.7), paper, false, tx + tw / 2);
    const t = this.ticket, live = this.state !== 'betting' && t;
    const winning = live && this.state === 'done' && t.win;
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3), c = i % 3, x = tx + 2 + c * (cw + gap), y = ty + 3 + r * (chh + gap);
      const opened = live && this.open.has(i);
      const on = this.state === 'playing' && i === this.cur;
      if (!opened) {
        const base = on ? mix(st.cover, [255, 255, 255], 0.3) : st.cover;
        for (let j = 0; j < chh; j++) for (let k = 0; k < cw; k++) cv.set(x + k, y + j, (k + j) % 3 ? '░' : '▒', shade(base, 0.8), base);
        if (on) cv.center(y + Math.floor(chh / 2), ' SCRATCH ', [20, 20, 30], [230, 230, 240], true, x + cw / 2);
        else if (this.state === 'playing') cv.center(y + Math.floor(chh / 2), String(i + 1), [90, 92, 105], base, true, x + cw / 2);
      } else {
        const m = t.cells[i], hit = winning && m === t.win;
        const bg = hit ? (Math.floor(now / 250) % 2 ? [255, 230, 120] : [250, 210, 80]) : [252, 248, 232];
        cv.fill(x, y, cw, chh, bg);
        cv.center(y + Math.floor(chh / 2), `$${fmt(m * this.price)}`, shade(colOf(P, m), hit ? 0.55 : 0.75), bg, true, x + cw / 2);
        if (chh >= 4) cv.center(y + 1, `${m}×`, [150, 140, 120], bg, false, x + cw / 2);
      }
      for (let j = 0; j < chh; j++) addHot(x, y + j, cw, null, () => { if (this.state === 'playing') { this.cur = i; this.scratch(i); } });
    }
    const msgY = Math.min(tH - 1, ty + th);
    if (this.state === 'done') cv.center(msgY, t.win ? `WINNER! +$${fmt(this.net)}` : 'no match this time', t.win ? T.green : T.red, null, true);
    else if (this.state === 'betting') cv.center(msgY, `${st.blurb} · ticket $${fmt(this.bet)} · top prize $${fmt(this.bet * top)}`, T.white, null, true);
    // ticket type picker above the ticket
    if (ty >= 2) {
      const labels = TICKETS.map((t, i) => ` ${t.name} `);
      let lx = Math.round(W / 2 - (labels.reduce((a, l) => a + l.length + 1, 0)) / 2);
      labels.forEach((l, i) => { const on = i === this.kind; const w = cv.text(lx, ty - 2, l, on ? [20, 10, 10] : [220, 210, 220], on ? TICKETS[i].edge : [50, 20, 50], true); addHot(lx, ty - 2, w, null, () => { if (this.state !== 'playing') { this.kind = i; this.cfg.scratchKind = TICKETS[i].id; this.ticket = null; this.state = 'betting'; } }); lx += w + 1; });
    }
    // prize list on the right
    const px = tx + tw + 3;
    if (px + 16 < W) {
      cv.text(px, ty + 1, 'PRIZES', T.gold, null, true);
      P.slice().reverse().forEach(([m, p], i) => cv.text(px, ty + 3 + i, `${String(m).padStart(4)}×  1 in ${fmt(Math.round(1 / p))}`, colOf(P, m), null, false));
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `TICKET $${fmt(this.bet)}`, T.gold, null, true);
    if (this.state === 'playing') { let x = ax; x += button(cv, x, tH + 2, '⏎', 'Scratch', T.cyan); button(cv, x, tH + 2, 'A', 'Scratch all', T.purple); cv.text(ax, tH + 3, 'arrows or 1-9 pick a box', T.gray); }
    else { let x = ax; x += button(cv, x, tH + 2, 'Space', 'Buy ticket', T.gold); button(cv, x, tH + 2, 'T', 'Ticket type', T.cyan); cv.text(ax, tH + 3, '←→ ticket price · ↑↓ ticket type', T.gray); }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { ScratchScreen, makeTicket, rtp, PRIZES, TICKETS };
