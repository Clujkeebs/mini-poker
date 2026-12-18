'use strict';
// Red Dog: two cards are dealt. Aces are high.
//  · Next to each other (like 7-8): push, your bet comes back.
//  · A pair: a third card is dealt. Three of a kind pays 11:1, anything else pushes.
//  · Otherwise the "spread" is how many ranks sit between them. You may raise (double your bet),
//    then a third card is dealt. If it falls between the two you win:
//    spread 1 pays 5:1, 2 pays 4:1, 3 pays 2:1, 4 or more pays 1:1. Otherwise you lose.
// 6-deck shoe. Raising on a spread of 7 or more is the best play (payback about 97%).
const T = require('../ui/theme');
const { drawCard, SIZES } = require('../ui/cards');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');
const { fullDeck, shuffle } = require('../game/cards');

const spreadPay = s => (s === 1 ? 5 : s === 2 ? 4 : s === 3 ? 2 : 1);
const spreadOf = (a, b) => Math.abs(a.r - b.r) - 1;
// what a round returns (stake included) for a total stake `stake`
function redDogReturn(a, b, c, stake) {
  if (a.r === b.r) return c.r === a.r ? stake * 12 : stake;
  const s = spreadOf(a, b);
  if (s === 0) return stake;
  const lo = Math.min(a.r, b.r), hi = Math.max(a.r, b.r);
  return c.r > lo && c.r < hi ? stake * (1 + spreadPay(s)) : 0;
}

class RedDogScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'reddog', title: 'Red Dog' }, o));
    this.state = 'betting'; this.shoe = [];
    this.helpHint = 'Space deal · R raise · ? help';
  }
  helpLines() {
    return ['Red Dog: two cards are dealt face up. Aces are high.',
      'If a third card lands BETWEEN them, you win. The narrower the gap, the bigger the pay:',
      '  gap of 1 rank (like 5 and 7) pays 5:1 · 2 ranks 4:1 · 3 ranks 2:1 · 4 or more 1:1',
      'After the first two cards you can RAISE (R) to double your bet, or STAND (Space).',
      'Cards next to each other (7-8) push. A pair deals a third card: three of a kind pays 11:1.', '',
      'Tip: raise when the gap is 7 ranks or more.', '←→ bet · Space deal / stand · R raise · 6-deck shoe'];
  }
  card() { if (this.shoe.length < 20) { this.shoe = shuffle([].concat(...[...Array(6)].map(() => fullDeck()))); sound.play('shuffle', { gain: 0.5 }); } return this.shoe.pop(); }
  deal() {
    if (this.bet > this.profile.bankroll) return this.flash('Not enough chips');
    if (!this.take(this.bet)) return this.flash('Over the table max: lower your bet');
    this.stake = this.bet;
    const a = this.card(), b = this.card();
    [this.a, this.b] = a.r <= b.r ? [a, b] : [b, a];
    this.c = null; this.dealtAt = Date.now(); sound.play('deal');
    const s = spreadOf(this.a, this.b);
    if (this.a.r !== this.b.r && s === 0) return this.finish(); // consecutive: push
    if (this.a.r === this.b.r) return this.third();
    this.state = 'decide';
  }
  raise() {
    if (this.state !== 'decide') return;
    if (!this.take(this.bet)) return this.flash('Not enough chips to raise: Space to stand');
    this.stake += this.bet; sound.play('raise'); this.third();
  }
  third() { this.c = this.card(); this.thirdAt = Date.now(); sound.play('flop'); this.finish(); }
  finish() {
    const paid = this.c ? redDogReturn(this.a, this.b, this.c, this.stake) : this.stake;
    this.net = this.settle(this.stake, paid);
    if (this.c && this.a.r !== this.b.r && spreadOf(this.a, this.b) === 1 && this.net > 0) this.profile.unlock('h_reddog');
    this.state = 'done'; this.finishedAt = Date.now();
  }
  finishNow() { if (this.state === 'decide') this.third(); super.finishNow(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'decide') { if (K === 'r') this.raise(); else if (K === 'space' || K === 'enter' || K === 's') this.third(); return; }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 'space' || K === 'enter') this.deal();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now(), ph = 6, tH = H - ph;
    this.drawFelt(cv, tH, { shape: 'moon' });
    const size = W >= 90 && tH >= 22 ? 'xl' : 'lg', [cw, ch] = SIZES[size];
    cv.center(1, 'R E D   D O G', this.ink(), null, true);
    const gap = 3, total = cw * 3 + gap * 2, x0 = Math.round(W / 2 - total / 2);
    const cy = Math.max(3, Math.round(tH / 2 - ch / 2) - 1);
    if (this.a) {
      const fresh = T.animations && now - this.dealtAt < 180;
      drawCard(cv, x0, cy, fresh ? null : this.a, size);
      drawCard(cv, x0 + (cw + gap) * 2, cy, fresh ? null : this.b, size);
      const mid = x0 + cw + gap, freshC = this.c && T.animations && now - this.thirdAt < 260;
      if (this.c) drawCard(cv, mid, cy, freshC ? null : this.c, size, { glow: this.state === 'done' && this.net > 0 });
      else for (let j = 0; j < ch; j++) cv.text(mid, cy + j, j === 0 || j === ch - 1 ? '┄'.repeat(cw) : '┆' + ' '.repeat(cw - 2) + '┆', T.dim);
      const pair = this.a.r === this.b.r, s = spreadOf(this.a, this.b);
      const line = pair ? 'PAIR: three of a kind pays 11:1' : s === 0 ? 'Next to each other: push' : `SPREAD ${s}: pays ${spreadPay(s)}:1`;
      cv.center(cy - 1, line, T.gold, null, true);
      if (this.state === 'decide') {
        cv.center(cy + ch + 1, `R raise (+$${fmt(this.bet)})  ·  Space stand${s >= 7 ? '   (tip: raise!)' : ''}`, T.white, null, true);
      } else if (this.state === 'done' && now - this.finishedAt < 6000 && !freshC) {
        const msg = this.net > 0 ? `WIN +$${fmt(this.net)}` : this.net < 0 ? `-$${fmt(-this.net)}` : 'Push';
        cv.center(cy + ch + 1, ` ${msg} `, [10, 10, 10], this.net > 0 ? T.green : this.net < 0 ? T.red : T.gray, true);
      }
    } else cv.center(cy + Math.floor(ch / 2), 'Space to deal', T.gray, null, true);
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)}${this.stake > this.bet && this.state !== 'betting' ? ` (raised $${fmt(this.stake)})` : ''}`, T.gold, null, true);
    let x = ax;
    if (this.state === 'decide') { x += button(cv, x, tH + 2, 'R', 'Raise', T.red); button(cv, x, tH + 2, 'Space', 'Stand', T.gray); }
    else button(cv, x, tH + 2, 'Space', 'Deal', T.gold);
    cv.text(ax, tH + 3, '←→ bet', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { RedDogScreen, redDogReturn, spreadOf, spreadPay };
