'use strict';
// Punto Banco baccarat: 8-deck shoe, standard tableau, Banker pays 0.95:1, Tie 8:1.
const T = require('../ui/theme');
const { mix } = require('../ui/screen');
const { drawCard, drawSlot, SIZES } = require('../ui/cards');
const { addHot } = require('../ui/screen');
const { fullDeck, shuffle } = require('../game/cards');
const { CasinoScreen, chipStack, button, fmt } = require('./base');
const sound = require('../sound');

const val = c => (c.r === 14 ? 1 : c.r >= 10 ? 0 : c.r);
const total = cards => cards.reduce((a, c) => a + val(c), 0) % 10;

class BaccaratGame {
  constructor() { this.reshuffle(); }
  reshuffle() { this.shoe = []; for (let d = 0; d < 8; d++) this.shoe.push(...fullDeck()); shuffle(this.shoe); this.cut = 16; }
  draw() { return this.shoe.pop(); }
  // Plays one coup; returns the full card sequence so the UI can reveal it.
  coup() {
    if (this.shoe.length < this.cut) this.reshuffle();
    const P = [this.draw()], B = [this.draw()];
    P.push(this.draw()); B.push(this.draw());
    const seq = [['P', 0], ['B', 0], ['P', 1], ['B', 1]];
    let pt = total(P), bt = total(B);
    if (pt < 8 && bt < 8) {
      let p3 = null;
      if (pt <= 5) { p3 = this.draw(); P.push(p3); seq.push(['P', 2]); }
      const v3 = p3 ? val(p3) : null;
      bt = total(B);
      let bankerDraws;
      if (p3 === null) bankerDraws = bt <= 5;
      else if (bt <= 2) bankerDraws = true;
      else if (bt === 3) bankerDraws = v3 !== 8;
      else if (bt === 4) bankerDraws = v3 >= 2 && v3 <= 7;
      else if (bt === 5) bankerDraws = v3 >= 4 && v3 <= 7;
      else if (bt === 6) bankerDraws = v3 === 6 || v3 === 7;
      else bankerDraws = false;
      if (bankerDraws) { B.push(this.draw()); seq.push(['B', 2]); }
    }
    pt = total(P); bt = total(B);
    return { P, B, seq, pt, bt, winner: pt > bt ? 'P' : bt > pt ? 'B' : 'T', natural: P.length === 2 && B.length === 2 && (pt >= 8 || bt >= 8) };
  }
}

const SPOTS = { P: { label: 'PLAYER', pays: '1 : 1', color: [70, 140, 255] }, B: { label: 'BANKER', pays: '0.95 : 1', color: [235, 70, 80] }, T: { label: 'TIE', pays: '8 : 1', color: [70, 200, 120] } };

class BaccaratScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'bac', title: 'Baccarat' }, o));
    this.g = new BaccaratGame();
    this.bets = { P: 0, B: 0, T: 0 };
    this.state = 'betting';
    this.road = [];
    this.helpHint = 'P B T bet · Space deal · ? help';
  }
  helpLines() {
    return ['Bet on which hand will be closer to 9: Player, Banker, or a Tie.',
      'Cards 2-9 count face value, 10/J/Q/K count 0, Ace counts 1. Only the last digit counts (7+8 = 5).',
      'The dealer follows fixed drawing rules; you just bet and watch.',
      'Player pays 1:1 · Banker pays 1:1 minus 5% · Tie pays 8:1 (Player/Banker bets push on a tie).',
      '', '←→ chip size · P / B / T place chips · C clear · Space deal · click spots with the mouse'];
  }
  staked() { return this.bets.P + this.bets.B + this.bets.T; }
  place(spot) {
    if (this.state !== 'betting') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips');
    this.bets[spot] += this.bet; sound.play('chip');
  }
  clear() { const s = this.staked(); this.profile.bankroll += s; this.profile.inPlay -= s; this.bets = { P: 0, B: 0, T: 0 }; this.profile.save(); }
  deal() {
    if (this.state !== 'betting') return;
    if (!this.staked()) { if (this.lastBets && this.lastBets.P + this.lastBets.B + this.lastBets.T <= this.profile.bankroll) { for (const k of 'PBT') if (this.lastBets[k]) { this.take(this.lastBets[k]); this.bets[k] = this.lastBets[k]; } } else return this.flash('Place a bet first: P, B or T'); }
    this.lastBets = { ...this.bets };
    this.result = this.g.coup();
    this.revealAt = [];
    const now = Date.now();
    let t = now + 200;
    this.result.seq.forEach((s, i) => { t += i >= 4 ? 1100 * this.speed : 550 * this.speed; this.revealAt.push(t); setTimeout(() => { if (this.live) sound.play(i >= 4 ? 'card' : 'deal'); }, t - now); });
    this.doneAt = t + 500;
    this.state = 'dealing';
  }
  update() {
    if (this.state === 'dealing' && Date.now() >= this.doneAt) {
      const r = this.result, b = this.bets;
      let paid = 0;
      if (r.winner === 'P') paid += b.P * 2;
      if (r.winner === 'B') paid += b.B + Math.floor(b.B * 0.95);
      if (r.winner === 'T') { paid += b.T * 9 + b.P + b.B; if (b.T) this.profile.unlock('h_tie'); }
      this.net = this.settle(this.staked(), paid);
      this.road.push(r.winner); if (this.road.length > 60) this.road.shift();
      this.bets = { P: 0, B: 0, T: 0 };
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
    if (K === 'left' || K === 'down') this.stepBet(-1);
    else if (K === 'right' || K === 'up') this.stepBet(1);
    else if (K === 'p') this.place('P');
    else if (K === 'b') this.place('B');
    else if (K === 't') this.place('T');
    else if (K === 'c') this.clear();
    else if (K === 'space' || K === 'enter' || K === 'd') this.deal();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const big = W >= 90 && H >= 30;
    const size = big ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH);
    const cx = W / 2;
    cv.center(Math.round(tH * 0.5) + (big ? 3 : 2), big ? 'B A C C A R A T   ·   P U N T O   B A N C O' : 'BACCARAT · PUNTO BANCO', this.ink(), null, true);
    // hands
    const r = this.result && (this.state === 'dealing' || this.finishedAt) ? this.result : null;
    const handY = big ? 3 : 1;
    const drawHand = (who, x0) => {
      const sp = SPOTS[who];
      cv.text(x0, handY - (big ? 1 : 0) + (big ? 0 : 0), sp.label, sp.color, null, true);
      const cards = r ? r[who] : [];
      let shown = 0;
      for (let i = 0; i < 3; i++) {
        const x = x0 + i * (cw + 1), y = handY + 1;
        const c = cards[i];
        if (!c) { if (i < 2) drawSlot(cv, x, y, size); continue; }
        const idx = r.seq.findIndex(s => s[0] === who && s[1] === i);
        const at = this.state === 'dealing' ? this.revealAt[idx] : 0;
        if (now < at - 300) continue;
        if (now < at) { drawCard(cv, x, y, null, size); continue; }
        const ft = now - at;
        if (T.animations && ft < 160) { drawCard(cv, x, y, ft < 80 ? null : c, size, { frame: 'half' }); continue; }
        drawCard(cv, x, y, c, size, { glow: this.state === 'betting' && r.winner === who });
        shown++;
      }
      if (shown >= 2) {
        const vis = cards.filter((c, i) => { const idx = r.seq.findIndex(s => s[0] === who && s[1] === i); return this.state !== 'dealing' || now >= this.revealAt[idx]; });
        cv.text(x0 + 3 * (cw + 1) - 4, handY, ` ${total(vis)} `, [10, 10, 14], sp.color, true);
      }
    };
    const handW = 3 * (cw + 1);
    drawHand('P', Math.round(cx - handW - 3));
    drawHand('B', Math.round(cx + 3));
    // result banner
    if (r && this.state === 'betting' && this.finishedAt && now - this.finishedAt < 6000) {
      const label = r.winner === 'T' ? `TIE ${r.pt}-${r.bt}` : `${SPOTS[r.winner].label} WINS ${Math.max(r.pt, r.bt)} over ${Math.min(r.pt, r.bt)}${r.natural ? ' · NATURAL' : ''}`;
      cv.center(handY + ch + 2, ` ${label} `, [10, 10, 14], SPOTS[r.winner].color, true);
    }
    // betting spots
    const spotY = tH - (big ? 6 : 4);
    const spotW = big ? 22 : 18;
    ['P', 'T', 'B'].forEach((k, i) => {
      const sp = SPOTS[k];
      const x = Math.round(cx - (spotW * 3 + 4) / 2 + i * (spotW + 2));
      const hot = r && this.state === 'betting' && this.finishedAt && now - this.finishedAt < 6000 && r.winner === k;
      const bg = mix(T.feltCenter, sp.color, hot ? 0.45 : 0.18);
      cv.box(x, spotY, spotW, 3, mix(sp.color, [255, 255, 255], 0.3), bg);
      cv.center(spotY + 1, `${k === 'T' ? 'T' : k} ${sp.label} ${sp.pays}`.slice(0, spotW - 2), [240, 240, 240], bg, true, x + spotW / 2);
      addHot(x, spotY, spotW, null, () => this.place(k)); addHot(x, spotY + 1, spotW, null, () => this.place(k)); addHot(x, spotY + 2, spotW, null, () => this.place(k));
      if (this.bets[k]) { chipStack(cv, x + Math.floor(spotW / 2), spotY - 1, this.bets[k], 2); cv.text(x + Math.floor(spotW / 2) + 4, spotY - 1, '$' + fmt(this.bets[k]), T.gold, null, true); }
    });
    // bead road (top right)
    // shrink the road so it never covers the Banker hand (its third card and total) on narrow screens
    const handRight = Math.round(cx + 3) + handW;
    const cols = Math.min(big ? 12 : 8, Math.floor((W - 3 - handRight - 2) / 2)), rows = 6;
    const rx = W - cols * 2 - 3, ry = 1;
    if (cols >= 3) {
      cv.fill(rx - 1, ry - 1, cols * 2 + 2, rows + 2, [18, 18, 26]);
      cv.text(rx, ry - 1, 'ROAD', T.gray, [18, 18, 26]);
      const road = this.road.slice(-cols * rows);
      road.forEach((w, i) => { const c = Math.floor(i / rows), rr = i % rows; cv.set(rx + c * 2, ry + rr, '●', SPOTS[w].color, [18, 18, 26], true); });
    }
    // panel
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    if (this.state === 'betting') {
      cv.text(ax, tH + 1, 'CHIP', T.gold, null, true); cv.text(ax + 5, tH + 1, '$' + fmt(this.bet), T.white, null, true);
      let x = ax;
      x += button(cv, x, tH + 2, 'P', 'Player', [70, 140, 255]);
      x += button(cv, x, tH + 2, 'B', 'Banker', [235, 70, 80]);
      button(cv, x, tH + 2, 'T', 'Tie', [70, 200, 120]);
      x = ax;
      x += button(cv, x, tH + 3, 'Space', this.staked() ? 'Deal' : 'Rebet & deal', T.gold);
      x += button(cv, x, tH + 3, 'C', 'Clear', T.gray, this.staked() > 0);
      cv.text(ax, tH + 4, '←→ chip size', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 6000) cv.text(2, tH + 3, this.net > 0 ? `You won $${fmt(this.net)}!` : this.net < 0 ? `You lost $${fmt(-this.net)}` : 'Push', this.net > 0 ? T.gold : this.net < 0 ? T.red : T.cyan, null, true);
    } else cv.text(ax, tH + 2, 'Cards are out…', T.gray, null, true);
    if (this.staked()) cv.text(2, tH + 4, `On the table: $${fmt(this.staked())}`, T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { BaccaratScreen, BaccaratGame, total };
