'use strict';
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
// Multiplayer blackjack client screen (server runs the table: src/net/bjtable.js).
const T = require('../ui/theme');
const { mix, shade, addHot } = require('../ui/screen');
const { drawCard, drawSlot, SIZES } = require('../ui/cards');
const { handValue, isBlackjack } = require('../game/blackjack');
const { CasinoScreen, chipStack, BET_STEPS, button, fmt } = require('./base');
const sound = require('../sound');

class BJOnlineScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'bjo', title: 'BJ Online' }, o));
    this.conn = o.conn; this.share = o.share; this.academy = o.academy || null;
    this.view = null; this.code = null; this.status = 'Connecting…';
    this.bet = 100; this.chat = null;
    this.helpHint = 'Space bet · H S D P · T chat';
    this.conn.on('joined', m => { this.code = m.code; this.status = null; });
    this.conn.on('status', s => { this.status = s; });
    this.conn.on('notice', m => this.flash(m));
    this.conn.on('fatal', m => { this.status = null; this.flash(m); setTimeout(() => this.leave(), 2500); });
    this.conn.on('view', v => this.onView(v));
  }
  onView(v) {
    const prev = this.view;
    this.clockSkew = Date.now() - v.now;
    if (prev) {
      const count = x => x.dealer.length + x.seats.reduce((a, s) => a + (s ? s.hands.reduce((b, h) => b + h.cards.length, 0) : 0), 0);
      if (count(v) > count(prev)) sound.play('deal', { minGap: 40 });
      if (v.phase === 'playing' && v.active === v.you && (prev.active !== v.you || prev.phase !== 'playing')) sound.play('turn');
      if (v.phase === 'payout' && prev.phase !== 'payout') {
        const me = v.seats[v.you];
        if (me && me.hands.length) {
          const net = me.hands.reduce((a, h) => a + h.payout - h.bet, 0);
          sound.play(net > 0 ? 'win' : net < 0 ? 'lose' : 'check', { gain: net < 0 ? 0.5 : 1 });
          this.profile.stats.bjoHands = (this.profile.stats.bjoHands || 0) + 1;
          this.session.rounds++;
          if (me.hands.some(h => h.result === 'blackjack')) this.profile.unlock('bj_natural');
          this.profile.unlock('online');
        }
      }
    }
    if (v.phase === 'betting' && (!prev || prev.phase !== 'betting')) { const me = v.seats[v.you]; if (me) this.bet = Math.min(me.lastBet || this.bet, me.chips) || 10; }
    this.view = v;
  }
  me() { return this.view && this.view.you >= 0 ? this.view.seats[this.view.you] : null; }
  leave() {
    // a 'fatal' timer can fire after the player already left: never exit twice
    if (this.left) return;
    this.left = true; this.live = false;
    clearInterval(this.tick);
    try { this.conn.close(); } catch {}
    this.profile.save();
    this.onExit(0, this.session.rounds, null);
  }
  helpLines() {
    return ['Up to 5 friends at one blackjack table, same shoe, same dealer.',
      'Everyone bets during the countdown, then plays their hand in turn.',
      'Dealer stands on all 17s · Blackjack pays 3:2 · table chips start at $5,000',
      '', '←→ bet size · Space place bet · X sit out a hand',
      'H hit · S stand · D double · P split · T chat · B rebuy when out of chips'];
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.chat != null) {
      if (k === 'enter') { if (this.chat.trim()) this.conn.send({ t: 'chat', text: this.chat }); this.chat = null; }
      else if (k === 'escape') this.chat = null;
      else if (k === 'backspace') this.chat = this.chat.slice(0, -1);
      else if (k === 'space') this.chat += ' ';
      else if (k.length === 1 && this.chat.length < 80) this.chat += k;
      return;
    }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (K === 't') { this.chat = ''; return; }
    const v = this.view, me = this.me();
    if (!v || !me) return;
    if (K === 'b') return this.conn.send({ t: 'rebuy' });
    if (v.phase === 'betting' && !me.ready) {
      if (K === 'left' || K === 'down') this.step(-1, me);
      else if (K === 'right' || K === 'up') this.step(1, me);
      else if (K === 'space' || K === 'enter') { this.conn.send({ t: 'bj_bet', amount: this.bet }); sound.play('chip'); }
      else if (K === 'x') this.conn.send({ t: 'bj_sitout' });
      return;
    }
    if (v.phase === 'playing' && v.active === v.you) {
      const map = { h: 'H', s: 'S', d: 'D', p: 'P', space: 'H', enter: 'S' };
      if (map[K] && this.academy) {
        // grade the move against basic strategy (no surrender at online tables)
        const me = v.seats[v.you], h = me && me.hands[v.activeHand], up = v.dealer.find(c => c);
        if (h && up) {
          const two = h.cards.length === 2;
          const r = this.academy.noteBlackjack(map[K], h.cards, up, { canDouble: two && me.chips >= h.bet, canSplit: two && h.cards[0].r === h.cards[1].r && me.chips >= h.bet, canSurrender: false });
          if (r) this.grade = { at: Date.now(), ok: r.ok, text: `${r.ok ? '✓' : '✗'} ${r.why}   Skill ${this.academy.rating} (${signed(Math.round(r.delta))})` };
        }
      }
      if (map[K]) { this.conn.send({ t: 'bj_act', move: map[K] }); if (map[K] === 'D' || map[K] === 'P') sound.play('bet'); }
    }
  }
  step(d, me) {
    let i = BET_STEPS.findIndex(s => s >= this.bet); if (i < 0) i = BET_STEPS.length - 1;
    i = Math.max(1, Math.min(BET_STEPS.length - 1, i + d));
    while (i > 1 && BET_STEPS[i] > me.chips) i--;
    this.bet = BET_STEPS[i]; sound.play('chip', { gain: 0.5, minGap: 30 });
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    this.drawFelt(cv, tH);
    const v = this.view;
    if (!v) { cv.center(Math.round(tH / 2), this.status || 'Joining table…', T.gray); this.drawPanel(cv, tH, ph); this.drawOverlays(cv, tH); return; }
    const big = W >= 110 && H >= 34;
    const size = big ? 'lg' : 'md';
    const [cw, ch] = SIZES[size];
    const fan = big ? 4 : 3;
    // dealer
    const dW = cw + Math.max(0, v.dealer.length - 1) * (fan + 1);
    const dX = Math.round(W / 2 - dW / 2);
    cv.text(dX - 8 > 0 ? dX - 8 : 1, 2, 'DEALER', this.ink2(), null, true);
    if (!v.dealer.length) drawSlot(cv, Math.round(W / 2 - cw / 2), 1, size);
    v.dealer.forEach((c, i) => drawCard(cv, dX + i * (fan + 1), 1, c, size));
    if (v.dealer.length) {
      const vis = v.dealer.filter(Boolean), dv = handValue(vis);
      const lbl = v.dealer.some(c => !c) ? `${dv.total}` : dv.total > 21 ? `BUST ${dv.total}` : isBlackjack(v.dealer) ? 'BLACKJACK' : `${dv.total}`;
      cv.text(dX + dW + 2, 2, ` ${lbl} `, [10, 10, 14], dv.total > 21 ? T.red : T.white, true);
    }
    cv.center(1 + ch + 2, big ? 'B L A C K J A C K   P A Y S   3   T O   2' : 'BLACKJACK PAYS 3 TO 2', this.ink(), null, true);
    // table code for friends
    if (this.code) {
      const label = this.code === 'BJ21' ? 'PUBLIC TABLE' : `TABLE ${this.code}`;
      cv.text(1, 0, ` ${label} `, [10, 10, 14], T.gold, true);
      if (this.code !== 'BJ21') cv.text(1, 1, `friends: ${this.share} → code ${this.code}`.slice(0, Math.max(10, Math.round(W / 2) - dW / 2 - 4)), T.gray);
    }
    // seats along the rail
    const n = 5, slotW = Math.floor((W - 4) / n);
    const seatY = tH - ch - 5;
    v.seats.forEach((s, i) => {
      const sx = 2 + i * slotW;
      const mine = i === v.you, active = v.phase === 'playing' && v.active === i;
      if (!s) { cv.text(sx + 2, seatY + ch + 2, '· open seat ·', shade(T.gray, 0.6)); return; }
      const nameBg = active ? mix([90, 70, 10], [150, 120, 20], 0.5 + 0.5 * Math.sin(now / 160)) : mine ? [22, 34, 58] : T.panel;
      cv.fill(sx, seatY + ch + 2, slotW - 2, 2, nameBg);
      cv.text(sx + 1, seatY + ch + 2, (mine ? '★ ' : '') + s.name.slice(0, slotW - 6), mine ? T.cyan : T.white, nameBg, true);
      cv.text(sx + 1, seatY + ch + 3, '$' + fmt(s.chips), T.gold, nameBg, true);
      if (v.phase === 'betting') { const st = s.ready ? (s.bet ? `BET $${fmt(s.bet)}` : 'SITTING OUT') : 'betting…'; cv.text(sx + slotW - 3 - st.length, seatY + ch + 3, st, s.ready ? T.green : T.gray, nameBg); }
      // hands (fanned; split hands side by side)
      s.hands.forEach((h, hi) => {
        const hx = sx + hi * Math.max(cw + fan * 2, Math.floor((slotW - 2) / Math.max(1, s.hands.length)));
        if (active && hi === v.activeHand) cv.tint(hx - 1, seatY - 1, cw + (h.cards.length - 1) * fan + 2, ch + 2, T.gold, 0.25);
        h.cards.forEach((c, ci) => drawCard(cv, hx + ci * fan, seatY, c, size, { dim: v.phase === 'payout' && ['lose', 'bust'].includes(h.result) }));
        const hv = handValue(h.cards);
        const lbl = isBlackjack(h.cards) && !h.fromSplit ? 'BJ' : hv.total > 21 ? 'BUST' : String(hv.total);
        cv.text(hx, seatY - 1, ` ${lbl} `, [10, 10, 14], hv.total > 21 ? T.red : hv.total === 21 ? T.gold : T.white, true);
        if (v.phase === 'payout' && h.result) {
          const R = { win: ['+' + fmt(h.payout - h.bet), T.green], blackjack: ['+' + fmt(h.payout - h.bet), T.gold], push: ['PUSH', T.cyan], lose: ['-' + fmt(h.bet), T.red], bust: ['-' + fmt(h.bet), T.red] }[h.result];
          cv.text(hx + 6, seatY - 1, ` ${R[0]} `, [10, 10, 14], R[1], true);
        }
        chipStack(cv, hx + 2, seatY + ch + 1, h.bet, 1);
      });
    });
    // panel
    this.drawPanel(cv, tH, ph);
    const me = this.me();
    const ax = Math.max(34, W - 46);
    const left = v.deadline ? Math.max(0, Math.ceil((v.deadline - (now - this.clockSkew)) / 1000)) : 0;
    if (me) cv.text(2, tH + 3, `Table chips $${fmt(me.chips)}`, T.gold, null, true);
    if (this.chat != null) {
      cv.text(ax, tH + 1, 'Say:', T.magenta, null, true);
      cv.fill(ax, tH + 2, W - ax - 1, 1, [30, 30, 50]);
      cv.text(ax + 1, tH + 2, (this.chat + '▌').slice(-(W - ax - 3)), T.white, [30, 30, 50]);
    } else if (me && v.phase === 'betting' && !me.ready) {
      cv.text(ax, tH + 1, `PLACE YOUR BET $${fmt(this.bet)}`, T.gold, null, true);
      if (left) cv.text(ax + 26, tH + 1, `${left}s`, left <= 3 ? T.red : T.gray, null, true);
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', 'Bet', T.green);
      x += button(cv, x, tH + 2, 'X', 'Sit out', T.gray);
      cv.text(ax, tH + 3, '←→ bet size', T.gray);
      if (me.chips < 10) button(cv, ax, tH + 4, 'B', 'Rebuy $5,000', T.green);
    } else if (me && v.phase === 'playing' && v.active === v.you) {
      cv.text(ax, tH + 1, 'YOUR TURN', T.gold, null, true);
      if (left) cv.text(ax + 11, tH + 1, `${left}s`, left <= 5 ? T.red : T.gray, null, true);
      const h = me.hands[v.activeHand];
      const two = h && h.cards.length === 2;
      let x = ax;
      x += button(cv, x, tH + 2, 'H', 'Hit', T.green);
      x += button(cv, x, tH + 2, 'S', 'Stand', T.cyan);
      x = ax;
      x += button(cv, x, tH + 3, 'D', 'Double', T.orange, two && me.chips >= h.bet);
      button(cv, x, tH + 3, 'P', 'Split', T.purple, two && h.cards[0].r === h.cards[1].r && me.chips >= h.bet);
    } else {
      const who = v.phase === 'playing' && v.seats[v.active] ? `${v.seats[v.active].name} is playing…` : v.phase === 'dealer' ? 'Dealer plays…' : v.phase === 'payout' ? 'Paying out…' : 'Waiting for bets…';
      cv.text(ax, tH + 2, who, T.gray, null, true);
    }
    const lastLog = v.log[v.log.length - 1];
    if (lastLog) cv.text(2, tH + 4, lastLog.msg.slice(0, ax - 4), T.dim);
    if (this.status) cv.center(0, ` ${this.status} `, [10, 10, 10], T.orange, true);
    this.drawOverlays(cv, tH);
  }
}

// show the basic-strategy grade for a few seconds after each move
const baseDraw = BJOnlineScreen.prototype.draw;
BJOnlineScreen.prototype.draw = function (cv) {
  baseDraw.call(this, cv);
  const g = this.grade;
  if (g && Date.now() - g.at < 3200) cv.center(cv.h - 8, ` ${g.text} `, g.ok ? [200, 255, 210] : [255, 215, 215], g.ok ? [20, 70, 40] : [90, 26, 34], true);
};
module.exports = { BJOnlineScreen };
