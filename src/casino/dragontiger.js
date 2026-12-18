'use strict';
// Dragon Tiger: one card to the Dragon, one to the Tiger; bet on the higher card. Aces are low.
// Dragon or Tiger pays 1:1. On a tie, Dragon and Tiger bets lose only half. The tie bet pays 11:1.
// 8-deck shoe. Payback: Dragon/Tiger about 96.3%, tie bet about 89.6%.
const T = require('../ui/theme');
const { addHot } = require('../ui/screen');
const { drawCard, SIZES } = require('../ui/cards');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');
const { fullDeck, shuffle } = require('../game/cards');

const val = c => (c.r === 14 ? 1 : c.r); // aces low
const RANK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// what a bet returns (stake included): side is 'dragon' | 'tiger' | 'tie'
function dtReturn(side, bet, dragon, tiger) {
  const d = val(dragon), t = val(tiger);
  if (side === 'tie') return d === t ? bet * 12 : 0;
  if (d === t) return Math.floor(bet / 2);
  return (side === 'dragon') === (d > t) ? bet * 2 : 0;
}

class DragonTigerScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'dt', title: 'Dragon Tiger' }, o));
    this.side = this.cfg.dtSide === 'tiger' ? 'tiger' : 'dragon'; this.tieBet = !!this.cfg.dtTie;
    this.state = 'betting'; this.shoe = []; this.road = [];
    this.helpHint = 'D dragon · T tiger · E tie bet · Space deal · ? help';
  }
  helpLines() {
    return ['Dragon Tiger: one card goes to the Dragon, one to the Tiger. Higher card wins.',
      'Aces are low (A = 1), kings are high. Suits do not matter.',
      'Bet on Dragon (D) or Tiger (T): pays 1:1. If the cards tie you lose only half.',
      'Tie bet (E): an extra bet the size of your main bet, pays 11:1 when the cards tie.', '',
      'The row of dots is the "road": recent winners (D red, T blue, = tie).',
      '←→ bet · D / T pick a side · E tie bet · Space deal · 8-deck shoe'];
  }
  card() { if (this.shoe.length < 30) { this.shoe = shuffle([].concat(...[...Array(8)].map(() => fullDeck()))); sound.play('shuffle', { gain: 0.5 }); } return this.shoe.pop(); }
  deal() {
    const need = this.bet * (this.tieBet ? 2 : 1);
    if (need > this.profile.bankroll) return this.flash('Not enough chips');
    if (!this.take(need)) return this.flash('Over the table max: lower your bet');
    this.dragon = this.card(); this.tiger = this.card(); this.dealtAt = Date.now();
    sound.play('deal');
    let paid = dtReturn(this.side, this.bet, this.dragon, this.tiger);
    if (this.tieBet) paid += dtReturn('tie', this.bet, this.dragon, this.tiger);
    this.net = this.settle(need, paid);
    const d = val(this.dragon), t = val(this.tiger);
    this.road.push(d > t ? 'D' : t > d ? 'T' : '='); if (this.road.length > 30) this.road.shift();
    if (d === t && this.tieBet) this.profile.unlock('h_dt_tie');
    this.state = 'done'; this.finishedAt = Date.now();
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 'left') this.stepBet(-1); else if (K === 'right') this.stepBet(1);
    else if (K === 'd' || K === 't') { this.side = K === 'd' ? 'dragon' : 'tiger'; this.cfg.dtSide = this.side; sound.play('click'); }
    else if (K === 'e') { this.tieBet = !this.tieBet; this.cfg.dtTie = this.tieBet; sound.play('click'); }
    else if (K === 'space' || K === 'enter') this.deal();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now(), ph = 6, tH = H - ph;
    this.drawFelt(cv, tH, { shape: 'moon' });
    const size = W >= 90 && tH >= 22 ? 'xl' : 'lg', [cw, ch] = SIZES[size];
    cv.center(1, 'D R A G O N   ·   T I G E R', this.ink(), null, true);
    const gap = 10, lx = Math.round(W / 2 - cw - gap / 2), rx = Math.round(W / 2 + gap / 2);
    const cy = Math.max(4, Math.round(tH / 2 - ch / 2) - 1);
    const RED = [230, 70, 60], BLUE = [80, 150, 255];
    const lab = (x, s, col, on) => cv.text(x + Math.floor(cw / 2) - Math.floor(s.length / 2), cy - 2, s, on ? [10, 10, 10] : col, on ? col : null, true);
    lab(lx, ' DRAGON ', RED, this.side === 'dragon'); lab(rx, ' TIGER ', BLUE, this.side === 'tiger');
    addHot(lx, cy - 2, cw, 'd'); addHot(rx, cy - 2, cw, 't');
    if (this.dragon) {
      const fresh = T.animations && now - this.dealtAt < 200, d = val(this.dragon), t = val(this.tiger);
      drawCard(cv, lx, cy, fresh ? null : this.dragon, size, { glow: d > t, dim: t > d });
      drawCard(cv, rx, cy, fresh && now - this.dealtAt < 100 ? null : this.tiger, size, { glow: t > d, dim: d > t });
      if (!fresh && this.state === 'done' && now - this.finishedAt < 6000) {
        const who = d > t ? 'DRAGON WINS' : t > d ? 'TIGER WINS' : `TIE ${RANK[d]}-${RANK[t]}`;
        cv.center(cy + ch + 1, ` ${who} `, [10, 10, 10], d > t ? RED : t > d ? BLUE : T.gold, true);
        cv.center(cy + ch + 2, this.net > 0 ? `WIN +$${fmt(this.net)}` : this.net < 0 ? `-$${fmt(-this.net)}` : 'Push', this.net > 0 ? T.green : this.net < 0 ? T.red : T.gray, null, true);
      }
    } else cv.center(cy + Math.floor(ch / 2), 'Pick a side, then Space to deal', T.gray, null, true);
    cv.text(Math.round(W / 2) - 1, cy + Math.floor(ch / 2), 'vs', T.gray, null, true);
    // the road
    let x = Math.round(W / 2 - this.road.length);
    this.road.forEach(r => { cv.set(x, tH - 2, r === '=' ? '=' : '●', r === 'D' ? RED : r === 'T' ? BLUE : T.gold, null, true); x += 2; });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `BET $${fmt(this.bet)} on ${this.side.toUpperCase()}`, T.gold, null, true);
    let bx = ax;
    bx += button(cv, bx, tH + 2, 'Space', 'Deal', T.gold);
    bx += button(cv, bx, tH + 2, 'D', 'Dragon', RED);
    bx += button(cv, bx, tH + 2, 'T', 'Tiger', BLUE);
    cv.text(ax, tH + 3, `←→ bet · E tie bet: ${this.tieBet ? `ON $${fmt(this.bet)} (11:1)` : 'off'}`, this.tieBet ? T.cyan : T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { DragonTigerScreen, dtReturn, val };
