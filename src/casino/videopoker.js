'use strict';
// Jacks or Better video poker, full-pay 9/6 paytable, with a hold coach.
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { drawCard, SIZES } = require('../ui/cards');
const { fullDeck, shuffle, evaluate } = require('../game/cards');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

const PAYS = [
  ['ROYAL FLUSH', 800], ['STRAIGHT FLUSH', 50], ['FOUR OF A KIND', 25], ['FULL HOUSE', 9], ['FLUSH', 6],
  ['STRAIGHT', 4], ['THREE OF A KIND', 3], ['TWO PAIR', 2], ['JACKS OR BETTER', 1],
];
function classify(cards) {
  const ev = evaluate(cards);
  switch (ev.cat) {
    case 8: return ev.ranks[0] === 14 ? 0 : 1;
    case 7: return 2; case 6: return 3; case 5: return 4; case 4: return 5; case 3: return 6; case 2: return 7;
    case 1: return ev.ranks[0] >= 11 ? 8 : -1;
    default: return -1;
  }
}

// Simplified expert hold strategy for 9/6 Jacks or Better (covers the common cases).
function coachHold(cards) {
  const idx = [0, 1, 2, 3, 4];
  const made = classify(cards);
  if (made >= 0 && made <= 5) return idx;                              // straight or better: keep all
  const byRank = {}; cards.forEach((c, i) => (byRank[c.r] = byRank[c.r] || []).push(i));
  const groups = Object.entries(byRank).map(([r, is]) => [+r, is]);
  const of = n => groups.filter(([, is]) => is.length === n);
  const suits = {}; cards.forEach((c, i) => (suits[c.s] = suits[c.s] || []).push(i));
  const flush4 = Object.values(suits).find(a => a.length === 4);
  const royalDraw = Object.values(suits).map(a => a.filter(i => cards[i].r >= 10)).find(a => a.length >= 4);
  if (of(3).length) return of(3)[0][1];                                   // trips
  if (royalDraw && royalDraw.length === 4) return royalDraw;              // 4 to a royal
  if (of(2).length === 2) return [...of(2)[0][1], ...of(2)[1][1]];        // two pair
  const high = of(2).find(([r]) => r >= 11);
  if (high) return high[1];                                                // high pair
  if (flush4) return flush4;                                               // 4 to a flush
  if (of(2).length) return of(2)[0][1];                                    // low pair
  // 4 to an outside straight
  const ranks = [...new Set(cards.map(c => c.r))].sort((a, b) => a - b);
  for (let lo = 2; lo <= 10; lo++) {
    const run = [lo, lo + 1, lo + 2, lo + 3];
    if (run.every(r => ranks.includes(r)) && lo + 3 < 14) return run.map(r => cards.findIndex(c => c.r === r));
  }
  const royal3 = Object.values(suits).map(a => a.filter(i => cards[i].r >= 10)).find(a => a.length === 3);
  if (royal3) return royal3;                                               // 3 to a royal
  const highs = idx.filter(i => cards[i].r >= 11);
  const suitedHigh = Object.values(suits).map(a => a.filter(i => cards[i].r >= 11)).find(a => a.length >= 2);
  if (suitedHigh) return suitedHigh.slice(0, 2);                           // 2 suited high cards
  if (highs.length) return highs.sort((a, b) => cards[a].r - cards[b].r).slice(0, 2); // up to 2 lowest high cards
  return [];                                                               // draw five new cards
}

class VideoPokerScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'vp', title: 'Video Poker' }, o));
    this.state = 'betting';
    this.hand = []; this.hold = [false, false, false, false, false];
    this.coach = o.cfg.vpCoach !== false;
    this.credits = 5;
    this.unit = 5;
    this.helpHint = '1-5 hold · Space deal/draw · G coach · ? help';
  }
  helpLines() {
    return ['Jacks or Better: you get 5 cards, keep any of them, redraw the rest once.',
      'A pair of Jacks or better pays. Bigger hands pay more (see the paytable).',
      'Bet 5 credits for the big Royal Flush bonus (4,000 credits instead of 1,250).',
      '', '←→ credits per hand (1-5) · ↑↓ credit value · 1-5 or click a card to HOLD',
      'Space deals, then draws · G toggles the hold coach'];
  }
  get wager() { return this.credits * this.unit; }
  deal() {
    if (!this.take(this.wager)) return this.flash('Not enough chips for that bet');
    this.deck = shuffle(fullDeck());
    this.hand = [0, 1, 2, 3, 4].map(() => this.deck.pop());
    this.hold = [false, false, false, false, false];
    this.revealAt = [0, 1, 2, 3, 4].map(i => Date.now() + 90 + i * 110 * this.speed);
    this.revealAt.forEach(t => setTimeout(() => { if (this.live) sound.play('deal'); }, t - Date.now()));
    this.state = 'holding';
    this.win = null;
    this.coachHold = coachHold(this.hand);
  }
  drawCards() {
    const now = Date.now();
    let k = 0;
    for (let i = 0; i < 5; i++) if (!this.hold[i]) { this.hand[i] = this.deck.pop(); this.revealAt[i] = now + 90 + (k++) * 120 * this.speed; setTimeout(() => { if (this.live) sound.play('deal'); }, this.revealAt[i] - now); }
    this.state = 'drawing';
    this.settleAt = now + 200 + k * 120 * this.speed;
  }
  finishNow() { if (this.state === 'holding') this.drawCards(); super.finishNow(); }
  update() {
    if (this.state === 'drawing' && Date.now() >= this.settleAt) {
      const c = classify(this.hand);
      let mult = c >= 0 ? PAYS[c][1] : 0;
      if (c === 0 && this.credits < 5) mult = 250;
      const pay = mult * this.unit * this.credits;
      if (c === 0) this.profile.unlock('h_royalvp');
      this.net = this.settle(this.wager, pay);
      this.win = c;
      this.state = 'betting';
      this.finishedAt = Date.now();
    }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'g') { this.coach = !this.coach; this.cfg.vpCoach = this.coach; return; }
    if (this.state === 'betting') {
      if (K === 'left') { this.credits = Math.max(1, this.credits - 1); sound.play('click'); }
      else if (K === 'right') { this.credits = Math.min(5, this.credits + 1); sound.play('click'); }
      else if (K === 'up' || K === 'down') {
        const units = [1, 5, 25, 100, 500, 1000, 5000].filter(u => u * 5 <= this.tableMax);
        let i = units.indexOf(this.unit); i = Math.max(0, Math.min(units.length - 1, i + (K === 'up' ? 1 : -1)));
        this.unit = units[i]; sound.play('chip');
      } else if (K === 'space' || K === 'enter' || K === 'd') this.deal();
    } else if (this.state === 'holding') {
      if (/^[1-5]$/.test(K)) { this.hold[+K - 1] = !this.hold[+K - 1]; sound.play('click'); }
      else if (K === 'space' || K === 'enter' || K === 'd') this.drawCards();
    }
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const big = W >= 90 && H >= 30;
    const size = big ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    const ph = 6, tH = H - ph;
    // cabinet background
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix([10, 14, 60], [4, 6, 24], y / tH));
    // paytable
    const ptW = Math.min(W - 4, 50), ptX = Math.round(W / 2 - ptW / 2);
    const rows = big ? PAYS.length : Math.min(PAYS.length, tH - ch - 4);
    PAYS.slice(0, rows).forEach(([name, mult], i) => {
      const hit = this.state === 'betting' && this.finishedAt && now - this.finishedAt < 8000 && this.win === i;
      const bg = hit ? mix([200, 40, 40], [255, 200, 60], 0.5 + 0.5 * Math.sin(now / 120)) : [16, 22, 90];
      cv.fill(ptX, i + 1, ptW, 1, bg);
      cv.text(ptX + 1, i + 1, name, hit ? [10, 10, 10] : [255, 230, 90], bg, true);
      const m = i === 0 && this.credits === 5 ? 800 : i === 0 ? 250 : mult;
      cv.text(ptX + ptW - 14, i + 1, `${m * this.credits}`.padStart(6) + ' cr', hit ? [10, 10, 10] : T.white, bg, true);
    });
    // cards
    const gap = big ? 2 : 1;
    const totalW = 5 * cw + 4 * gap;
    const cx0 = Math.round(W / 2 - totalW / 2), cy = rows + 2;
    for (let i = 0; i < 5; i++) {
      const x = cx0 + i * (cw + gap);
      const c = this.hand[i];
      addHot(x, cy + ch, cw, String(i + 1));
      for (let j = 0; j < ch; j++) addHot(x, cy + j, cw, String(i + 1));
      if (!c) { drawCard(cv, x, cy, null, size); continue; }
      const at = this.revealAt ? this.revealAt[i] : 0;
      if (now < at) { drawCard(cv, x, cy, null, size); continue; }
      drawCard(cv, x, cy, c, size, { glow: this.hold[i] && this.state === 'holding' });
      const lbl = this.hold[i] ? ' HELD ' : `  ${i + 1}  `;
      cv.text(x + Math.floor((cw - lbl.length) / 2), cy + ch, lbl, this.hold[i] ? [10, 10, 10] : T.gray, this.hold[i] ? T.gold : null, true);
      if (this.coach && this.state === 'holding' && this.coachHold.includes(i) && !this.hold[i]) cv.text(x + Math.floor((cw - 4) / 2), cy + ch + 1, 'keep', T.cyan, null, true);
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET ${this.credits} × $${fmt(this.unit)} = $${fmt(this.wager)}`, T.gold, null, true);
    if (this.state === 'betting') {
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', 'Deal', T.gold);
      cv.text(x, tH + 2, '←→ credits ↑↓ value', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 8000) cv.text(2, tH + 3, this.win >= 0 ? `${PAYS[this.win][0]}! +$${fmt(this.net + this.wager)}` : 'No win this time', this.win >= 0 ? T.gold : T.gray, null, true);
    } else if (this.state === 'holding') {
      let x = ax;
      x += button(cv, x, tH + 2, '1-5', 'Hold', T.cyan);
      button(cv, x, tH + 2, 'Space', 'Draw', T.gold);
      if (this.coach) cv.text(2, tH + 3, `Coach: ${this.coachHold.length ? 'keep the cards marked "keep"' : 'draw five new cards'}`, T.cyan, null, true);
    }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { VideoPokerScreen, classify, coachHold, PAYS };
