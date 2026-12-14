'use strict';
// Casino War: you and the dealer each get one card, high card wins even money.
// On a tie: surrender half your bet, or go to war (match your bet, burn 3, draw again).
// Winning (or tying) the war pays even money on the raise; the original bet pushes. Optional tie bet pays 10:1.
const T = require('../ui/theme');
const { addHot } = require('../ui/screen');
const { drawCard, SIZES } = require('../ui/cards');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');
const { fullDeck, shuffle } = require('../game/cards');

const RANK = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

class WarScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'war', title: 'Casino War' }, o));
    this.state = 'betting'; this.tieBet = !!this.cfg.warTie; this.shoe = []; this.streak = 0;
    this.helpHint = 'Space deal · T tie bet · ? help';
  }
  helpLines() {
    return ['Casino War: you and the dealer each get one card. Higher card wins 1:1. Aces are high.',
      'On a tie you choose:',
      '  W  Go to war: add a bet equal to your first one. Three cards are burned and',
      '     you each get a new card. Win or tie the war: your raise wins 1:1, first bet pushes.',
      '  S  Surrender: get half your bet back.',
      'Tie bet (T): an extra bet the size of your main bet that pays 10:1 if the first cards tie.', '',
      '←→ bet · T toggle tie bet · Space deal · 6-deck shoe'];
  }
  card() { if (this.shoe.length < 20) { this.shoe = shuffle([].concat(...[...Array(6)].map(() => fullDeck()))); sound.play('shuffle', { gain: 0.5 }); } return this.shoe.pop(); }
  deal() {
    const need = this.bet * (this.tieBet ? 2 : 1);
    if (need > this.profile.bankroll) return this.flash('Not enough chips');
    if (!this.take(need)) return this.flash(this.tieBet ? 'Bet + tie bet is over the table max: lower your bet' : 'Over the table max'); this.staked = need; this.paid = 0;
    this.you = this.card(); this.dealer = this.card(); this.war = null; this.dealtAt = Date.now();
    sound.play('deal');
    if (this.tieBet && this.you.r === this.dealer.r) this.paid += this.bet * 11;
    if (this.you.r === this.dealer.r) { this.state = 'tie'; sound.play('check'); return; }
    this.finish(this.you.r > this.dealer.r ? this.bet * 2 : 0);
  }
  goWar() {
    if (this.state !== 'tie') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips to go to war: surrender (S)');
    this.staked += this.bet;
    this.card(); this.card(); this.card();
    this.war = { you: this.card(), dealer: this.card(), at: Date.now() };
    sound.play('allin', { gain: 0.6 });
    const won = this.war.you.r >= this.war.dealer.r;
    if (won) this.profile.stats.warWarsWon = (this.profile.stats.warWarsWon || 0) + 1;
    this.finish(won ? this.bet * 3 : 0); // original pushes (bet back) + raise pays 1:1 (2× raise)
  }
  surrender() { if (this.state === 'tie') this.finish(Math.floor(this.bet / 2)); }
  finish(pay) {
    this.paid += pay;
    this.net = this.settle(this.staked, this.paid);
    this.streak = this.net > 0 ? this.streak + 1 : 0;
    if (this.streak >= 10) this.profile.unlock('h_war');
    this.state = 'done'; this.finishedAt = Date.now();
  }
  finishNow() { if (this.state === 'tie') this.surrender(); super.finishNow(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'tie') { if (K === 'w' || K === 'enter' || K === 'space') this.goWar(); else if (K === 's') this.surrender(); return; }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 't') { this.tieBet = !this.tieBet; this.cfg.warTie = this.tieBet; sound.play('click'); }
    else if (K === 'space' || K === 'enter') this.deal();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH, { shape: 'moon' });
    const size = W >= 90 && tH >= 22 ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    cv.center(1, 'C A S I N O   W A R', this.ink(), null, true);
    const gap = 6, lx = Math.round(W / 2 - cw - gap / 2), rx = Math.round(W / 2 + gap / 2);
    const cy = Math.max(3, Math.round(tH / 2 - ch / 2) - (this.war ? 2 : 0));
    cv.text(lx + Math.floor(cw / 2) - 3, cy - 1, 'DEALER', this.ink2(), null, true);
    cv.text(rx + Math.floor(cw / 2) - 2, cy - 1, 'YOU', this.ink2(), null, true);
    if (this.you) {
      const fresh = T.animations && now - this.dealtAt < 180;
      const lose = this.state === 'done' && this.net < 0, win = this.state === 'done' && this.net > 0;
      drawCard(cv, lx, cy, fresh ? null : this.dealer, size, { dim: this.war && win });
      drawCard(cv, rx, cy, fresh ? null : this.you, size, { glow: win && !this.war, dim: this.war && lose });
      cv.text(Math.round(W / 2) - 1, cy + Math.floor(ch / 2), 'vs', T.gray, null, true);
      if (this.war) {
        const wy = cy + ch + 1, wsz = 'md';
        cv.center(wy, ' W A R ', [10, 10, 10], T.red, true);
        const fresh2 = T.animations && now - this.war.at < 300;
        drawCard(cv, lx + 1, wy + 1, fresh2 ? null : this.war.dealer, wsz);
        drawCard(cv, rx + 1, wy + 1, fresh2 ? null : this.war.you, wsz, { glow: win });
      }
    } else cv.center(cy + Math.floor(ch / 2), 'Space to deal', T.gray, null, true);
    if (this.state === 'tie') {
      cv.center(cy + ch + 1, ` TIE! ${RANK[this.you.r]} vs ${RANK[this.dealer.r]} `, [10, 10, 10], T.gold, true);
      cv.center(cy + ch + 2, `W go to war (+$${fmt(this.bet)})   ·   S surrender (get $${fmt(Math.floor(this.bet / 2))} back)`, T.white, null, true);
      addHot(0, cy + ch + 2, Math.round(W / 2), 'w'); addHot(Math.round(W / 2), cy + ch + 2, Math.round(W / 2), 's');
    }
    if (this.state === 'done' && now - this.finishedAt < 6000) {
      const msg = this.net > 0 ? `WIN +$${fmt(this.net)}` : this.net < 0 ? `Dealer wins  -$${fmt(-this.net)}` : 'Push';
      cv.center(Math.max(2, cy - 2), ` ${msg} `, [10, 10, 10], this.net > 0 ? T.green : this.net < 0 ? T.red : T.gray, true);
    }
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}`, T.gold, null, true);
    cv.text(ax + 14, tH + 1, this.tieBet ? `+ tie $${fmt(this.bet)} (10:1)` : 'no tie bet', this.tieBet ? T.cyan : T.dim);
    let x = ax;
    if (this.state === 'tie') { x += button(cv, x, tH + 2, 'W', 'War', T.red); button(cv, x, tH + 2, 'S', 'Surrender', T.gray); }
    else { x += button(cv, x, tH + 2, 'Space', 'Deal', T.gold); button(cv, x, tH + 2, 'T', 'Tie bet', T.cyan); }
    cv.text(ax, tH + 3, '←→ bet', T.gray);
    if (this.streak > 1) cv.text(2, tH + 3, `${this.streak} wins in a row`, T.green, null, true);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { WarScreen };
