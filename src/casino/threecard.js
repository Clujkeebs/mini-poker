'use strict';
// Three Card Poker: Ante/Play vs the dealer (dealer qualifies with Queen-high),
// Ante bonus, optional Pair Plus side bet. Standard casino pay tables.
const T = require('../ui/theme');
const { drawCard, drawSlot, SIZES } = require('../ui/cards');
const { fullDeck, shuffle, RANK_CHARS } = require('../game/cards');
const { CasinoScreen, chipStack, button, fmt } = require('./base');
const sound = require('../sound');

// 3-card hand rank: [category, tiebreakers…]; categories 5 SF, 4 trips, 3 straight, 2 flush, 1 pair, 0 high
function rank3(cards) {
  const rs = cards.map(c => c.r).sort((a, b) => b - a);
  const flush = cards.every(c => c.s === cards[0].s);
  let straight = rs[0] - rs[1] === 1 && rs[1] - rs[2] === 1;
  let hi = rs[0];
  if (!straight && rs[0] === 14 && rs[1] === 3 && rs[2] === 2) { straight = true; hi = 3; }
  if (rs[0] === rs[1] && rs[1] === rs[2]) return [4, rs[0]];
  if (straight && flush) return [5, hi];
  if (straight) return [3, hi];
  if (flush) return [2, ...rs];
  if (rs[0] === rs[1]) return [1, rs[0], rs[2]];
  if (rs[1] === rs[2]) return [1, rs[1], rs[0]];
  return [0, ...rs];
}
const NAMES = ['High card', 'Pair', 'Flush', 'Straight', 'Three of a kind', 'Straight flush'];
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
const ANTE_BONUS = { 5: 5, 4: 4, 3: 1 };
const PAIR_PLUS = { 5: 40, 4: 30, 3: 6, 2: 3, 1: 1 };
// optimal strategy: play Q-6-4 or better
const shouldPlay = r => r[0] > 0 || cmp(r, [0, 12, 6, 4]) >= 0;

class ThreeCardScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'tcp', title: 'Three Card Poker' }, o));
    this.state = 'betting'; this.pairPlus = false; this.coach = true;
    this.helpHint = 'Space deal · P play · F fold · ? help';
  }
  helpLines() {
    return ['Three Card Poker: you and the dealer each get 3 cards.',
      'After seeing yours, Play (match your Ante) or Fold (lose the Ante).',
      'Dealer needs Queen-high to qualify. If not, Ante pays 1:1 and Play pushes.',
      'Ranks: Straight flush › Three of a kind › Straight › Flush › Pair › High card',
      'Ante bonus: straight 1:1 · trips 4:1 · straight flush 5:1 (paid even if you lose)',
      'Pair Plus side bet (key 2): pair 1 · flush 3 · straight 6 · trips 30 · str. flush 40',
      '', 'Coach: play with Queen-6-4 or better, fold the rest.'];
  }
  deal() {
    const side = this.pairPlus ? this.bet : 0;
    if (this.bet * 2 + side > this.profile.bankroll) return this.flash('You need enough chips for Ante + Play' + (side ? ' + Pair Plus' : ''));
    // Ante, Play and Pair Plus must all fit under the table max before any card is dealt
    if (!this.canTake(this.bet * 2 + side)) return this.flash('Ante + Play' + (side ? ' + Pair Plus' : '') + ' is over the table max: lower your ante');
    if (!this.take(this.bet + side)) return this.flash('Over the table max');
    const d = shuffle(fullDeck());
    this.you = [d.pop(), d.pop(), d.pop()]; this.dealer = [d.pop(), d.pop(), d.pop()];
    this.side = side; this.state = 'deciding'; this.dealtAt = Date.now();
    [0, 1, 2].forEach(i => setTimeout(() => { if (this.live) sound.play('deal'); }, i * 120));
  }
  decide(play) {
    if (this.state !== 'deciding') return;
    const yr = rank3(this.you), dr = rank3(this.dealer);
    let staked = this.bet + this.side, paid = 0;
    const lines = [];
    if (this.side) { const m = PAIR_PLUS[yr[0]] || 0; if (m) { paid += this.side * (m + 1); lines.push(`Pair Plus +$${fmt(this.side * m)}`); } else lines.push('Pair Plus lost'); }
    if (play) {
      if (!this.take(this.bet)) return this.flash('Over the table max');
      staked += this.bet;
      const bonus = ANTE_BONUS[yr[0]] || 0;
      if (bonus) { paid += this.bet * bonus; lines.push(`Ante bonus +$${fmt(this.bet * bonus)}`); }
      const qualifies = cmp(dr, [0, 12, 0, 0]) >= 0 && (dr[0] > 0 || dr[1] >= 12);
      const c = cmp(yr, dr);
      if (!qualifies) { paid += this.bet * 2 + this.bet; lines.unshift("Dealer doesn't qualify: Ante wins, Play pushes"); }
      else if (c > 0) { paid += this.bet * 4; lines.unshift(`You win with ${NAMES[yr[0]]}!`); }
      else if (c === 0) { paid += this.bet * 2; lines.unshift('Push'); }
      else lines.unshift(`Dealer wins with ${NAMES[dr[0]]}`);
    } else lines.unshift('You folded');
    this.net = this.settle(staked, paid);
    this.outcome = lines; this.state = 'done'; this.finishedAt = Date.now();
  }
  finishNow() { if (this.state === 'deciding') this.decide(false); super.finishNow(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'g') { this.coach = !this.coach; return; }
    if (this.state === 'deciding') { if (K === 'p' || K === 'enter') this.decide(true); else if (K === 'f') this.decide(false); return; }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === '2') { this.pairPlus = !this.pairPlus; sound.play('chip'); }
    else if (K === 'space' || K === 'enter' || K === 'd') this.deal();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH);
    const big = W >= 90 && H >= 30;
    const size = big ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    const handW = 3 * cw + 2;
    const hx = Math.round(W / 2 - handW / 2);
    cv.text(hx - 9 > 0 ? hx - 9 : 1, 2, 'DEALER', this.ink2(), null, true);
    const showDealer = this.state === 'done';
    for (let i = 0; i < 3; i++) {
      const x = hx + i * (cw + 1);
      if (!this.dealer) drawSlot(cv, x, 1, size); else drawCard(cv, x, 1, showDealer ? this.dealer[i] : null, size);
      const y = tH - ch - (big ? 4 : 2);
      if (!this.you) drawSlot(cv, x, y, size);
      else drawCard(cv, x, y, now - (this.dealtAt || 0) < 120 * i ? null : this.you[i], size);
    }
    cv.center(1 + ch + 1, big ? 'D E A L E R   P L A Y S   Q U E E N   H I G H   O R   B E T T E R' : 'DEALER QUALIFIES WITH QUEEN HIGH', this.ink(), null, true);
    if (this.you) cv.center(tH - ch - (big ? 5 : 3), ` ${NAMES[rank3(this.you)[0]]} `, [10, 10, 14], T.white, true);
    if (showDealer) cv.text(hx + handW + 2, 2, ` ${NAMES[rank3(this.dealer)[0]]} `, [10, 10, 14], T.white, true);
    // outcome lines sit between the dealer's caption and your cards (up to 3 lines: result, Pair Plus, Ante bonus)
    const oy = this.outcome ? Math.min(Math.round(tH / 2), tH - ch - (big ? 5 : 3) - this.outcome.length + 1) : 0;
    if (this.state === 'done' && this.outcome) this.outcome.forEach((l, i) => cv.center(oy + i, l, i === 0 ? (this.net > 0 ? T.gold : this.net < 0 ? T.red : T.cyan) : T.gray, null, i === 0));
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `ANTE $${fmt(this.bet)}${this.pairPlus ? ` · PAIR+ $${fmt(this.bet)}` : ''}`, T.gold, null, true);
    if (this.state === 'deciding') {
      let x = ax;
      x += button(cv, x, tH + 2, 'P', `Play $${fmt(this.bet)}`, T.green);
      button(cv, x, tH + 2, 'F', 'Fold', T.gray);
      if (this.coach) cv.text(2, tH + 3, `Coach: ${shouldPlay(rank3(this.you)) ? 'PLAY this hand' : 'fold (worse than Q-6-4)'}`, T.cyan, null, true);
    } else {
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', 'Deal', T.gold);
      button(cv, x, tH + 2, '2', `Pair Plus${this.pairPlus ? ' ✓' : ''}`, this.pairPlus ? T.purple : T.dim);
      cv.text(ax, tH + 3, '←→ ante', T.gray);
      if (this.net != null && this.finishedAt && now - this.finishedAt < 6000) cv.text(2, tH + 3, this.net > 0 ? `+$${fmt(this.net)}` : this.net < 0 ? `-$${fmt(-this.net)}` : 'even', this.net > 0 ? T.gold : this.net < 0 ? T.red : T.cyan, null, true);
    }
    this.drawOverlays(cv, tH);
  }
}

module.exports = { ThreeCardScreen, rank3, shouldPlay };
