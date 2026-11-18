'use strict';
// Multiplayer blackjack table (server side): up to 5 players, one shoe, one dealer.
// Phases: betting → playing (seat by seat) → dealer → payout → betting …
const { fullDeck, shuffle } = require('../game/cards');
const { handValue, isBlackjack, cardValue } = require('../game/blackjack');

const SEATS = 5;
const START_CHIPS = 5000;
const BET_WINDOW = 12000, TURN_TIME = 20000, PAYOUT_TIME = 4500, DEALER_STEP = 800;

class BJTable {
  constructor(onChange) {
    this.onChange = onChange;
    this.seats = new Array(SEATS).fill(null);
    this.phase = 'betting';
    this.dealer = []; this.holeHidden = true;
    this.active = -1; this.activeHand = 0;
    this.deadline = 0; this.timer = null;
    this.log = [];
    this.round = 0;
    this.reshuffle();
  }
  reshuffle() { this.shoe = []; for (let d = 0; d < 6; d++) this.shoe.push(...fullDeck()); shuffle(this.shoe); this.say('Fresh 6-deck shoe'); }
  draw() { if (this.shoe.length < 60) this.reshuffle(); return this.shoe.pop(); }
  say(msg) { this.log.push({ msg, t: Date.now() }); if (this.log.length > 30) this.log.shift(); }
  changed() { this.onChange && this.onChange(); }
  later(fn, ms) { clearTimeout(this.timer); this.deadline = Date.now() + ms; this.timer = setTimeout(fn, ms); }
  stop() { clearTimeout(this.timer); }

  join(id, name) {
    const i = this.seats.findIndex(s => s === null);
    if (i < 0) return -1;
    this.seats[i] = { id, name, chips: START_CHIPS, bet: 0, ready: false, hands: [], lastBet: 100, connected: true };
    this.say(`${name} sits down`);
    this.changed();
    return i;
  }
  seatOf(id) { return this.seats.findIndex(s => s && s.id === id); }
  leave(id) {
    const i = this.seatOf(id);
    if (i < 0) return;
    const s = this.seats[i];
    this.say(`${s.name} leaves`);
    if (this.phase === 'playing' && this.active === i) { s.hands.forEach(h => (h.done = true)); this.seats[i] = null; this.nextTurn(); }
    else this.seats[i] = null;
    if (this.phase === 'betting') this.maybeDeal();
    this.changed();
  }
  rebuy(id) { const s = this.seats[this.seatOf(id)]; if (s && s.chips < 10 && this.phase === 'betting') { s.chips = START_CHIPS; this.say(`${s.name} rebuys`); this.changed(); } }

  // ── betting ──
  bet(id, amount) {
    if (this.phase !== 'betting') return;
    const s = this.seats[this.seatOf(id)];
    if (!s) return;
    const a = Math.max(0, Math.min(s.chips, Math.floor(Number(amount) || 0)));
    if (a < 10) return;
    s.bet = a; s.ready = true; s.lastBet = a;
    if (!this.timer || this.deadline < Date.now()) this.later(() => this.deal(), BET_WINDOW);
    this.maybeDeal();
    this.changed();
  }
  sitOut(id) { const s = this.seats[this.seatOf(id)]; if (s && this.phase === 'betting') { s.bet = 0; s.ready = true; this.maybeDeal(); this.changed(); } }
  maybeDeal() {
    const live = this.seats.filter(s => s && s.chips >= 10);
    if (live.length && live.every(s => s.ready) && live.some(s => s.bet > 0)) this.later(() => this.deal(), 900);
  }
  deal() {
    const players = this.seats.map((s, i) => (s && s.bet > 0 ? i : -1)).filter(i => i >= 0);
    if (!players.length) { this.deadline = 0; this.timer = null; this.changed(); return; }
    this.round++;
    this.dealer = []; this.holeHidden = true;
    for (const i of players) { const s = this.seats[i]; s.chips -= s.bet; s.hands = [{ cards: [], bet: s.bet, doubled: false, done: false, fromSplit: false, result: null, payout: 0 }]; }
    for (let r = 0; r < 2; r++) { for (const i of players) this.seats[i].hands[0].cards.push(this.draw()); this.dealer.push(this.draw()); }
    const up = this.dealer[0];
    if ((up.r === 14 || cardValue(up) === 10) && isBlackjack(this.dealer)) { this.say('Dealer has blackjack'); this.holeHidden = false; return this.settle(); }
    for (const i of players) { const h = this.seats[i].hands[0]; if (isBlackjack(h.cards)) h.done = true; }
    this.phase = 'playing';
    this.active = -1; this.activeHand = 0;
    this.nextTurn();
  }

  // ── playing ──
  nextTurn() {
    for (;;) {
      const s = this.active >= 0 && this.seats[this.active];
      if (s) {
        const idx = s.hands.findIndex(h => !h.done);
        if (idx >= 0) {
          const h = s.hands[idx];
          if (h.cards.length === 1) h.cards.push(this.draw());
          if (handValue(h.cards).total >= 21 || (h.splitAces && h.cards.length === 2)) { h.done = true; continue; }
          this.activeHand = idx;
          this.later(() => this.act(s.id, 'S', true), s.connected ? TURN_TIME : 1500);
          this.changed();
          return;
        }
      }
      // next seat with an unfinished hand
      let n = -1;
      for (let k = this.active + 1; k < SEATS; k++) if (this.seats[k] && this.seats[k].hands.some(h => !h.done) && this.phase === 'playing' && this.seats[k].hands.length && this.seats[k].hands[0].cards.length) { n = k; break; }
      if (n < 0) return this.dealerPlay();
      this.active = n;
    }
  }
  act(id, move, auto) {
    if (this.phase !== 'playing') return;
    const i = this.seatOf(id);
    if (i !== this.active) return;
    const s = this.seats[i], h = s.hands[this.activeHand];
    if (!h || h.done) return;
    const two = h.cards.length === 2;
    if (move === 'H') { h.cards.push(this.draw()); if (handValue(h.cards).total >= 21) h.done = true; }
    else if (move === 'S') { h.done = true; if (auto) this.say(`${s.name} timed out and stands`); }
    else if (move === 'D' && two && s.chips >= h.bet) { s.chips -= h.bet; h.bet *= 2; h.doubled = true; h.cards.push(this.draw()); h.done = true; this.say(`${s.name} doubles down`); }
    else if (move === 'P' && two && h.cards[0].r === h.cards[1].r && s.hands.length < 4 && s.chips >= h.bet) {
      s.chips -= h.bet;
      const aces = h.cards[0].r === 14;
      const b = { cards: [h.cards.pop()], bet: h.bet, doubled: false, done: false, fromSplit: true, splitAces: aces, result: null, payout: 0 };
      h.fromSplit = true; h.splitAces = aces;
      h.cards.push(this.draw());
      s.hands.splice(this.activeHand + 1, 0, b);
      if (aces) { h.done = true; b.cards.push(this.draw()); b.done = true; }
      this.say(`${s.name} splits`);
    } else return;
    this.nextTurn();
  }

  // ── dealer & payout ──
  dealerPlay() {
    this.phase = 'dealer'; this.active = -1; this.holeHidden = false;
    const live = this.seats.some(s => s && s.hands.some(h => handValue(h.cards).total <= 21));
    const step = () => {
      const v = handValue(this.dealer);
      if (live && v.total < 17) { this.dealer.push(this.draw()); this.changed(); this.later(step, DEALER_STEP); }
      else this.settle();
    };
    this.changed();
    this.later(step, DEALER_STEP);
  }
  settle() {
    const d = handValue(this.dealer), dealerBJ = isBlackjack(this.dealer);
    for (const s of this.seats) {
      if (!s || !s.hands.length) continue;
      let won = 0;
      for (const h of s.hands) {
        const v = handValue(h.cards), natural = isBlackjack(h.cards) && !h.fromSplit;
        if (dealerBJ) { h.result = natural ? 'push' : 'lose'; h.payout = natural ? h.bet : 0; }
        else if (natural) { h.result = 'blackjack'; h.payout = h.bet + Math.floor(h.bet * 1.5); }
        else if (v.total > 21) { h.result = 'bust'; h.payout = 0; }
        else if (d.total > 21 || v.total > d.total) { h.result = 'win'; h.payout = h.bet * 2; }
        else if (v.total === d.total) { h.result = 'push'; h.payout = h.bet; }
        else { h.result = 'lose'; h.payout = 0; }
        s.chips += h.payout; won += h.payout - h.bet;
      }
      if (won > 0) this.say(`${s.name} wins $${won.toLocaleString('en-US')}`);
    }
    this.phase = 'payout'; this.active = -1;
    this.changed();
    this.later(() => this.newRound(), PAYOUT_TIME);
  }
  newRound() {
    for (const s of this.seats) if (s) { s.hands = []; s.bet = 0; s.ready = false; }
    this.dealer = []; this.holeHidden = true;
    this.phase = 'betting'; this.deadline = 0; this.timer = null;
    this.changed();
  }

  viewFor(id) {
    const me = this.seatOf(id);
    return {
      game: 'bj', phase: this.phase, you: me, active: this.active, activeHand: this.activeHand, deadline: this.deadline, now: Date.now(), round: this.round,
      dealer: this.dealer.map((c, i) => (i === 1 && this.holeHidden ? null : c)),
      seats: this.seats.map(s => s && { name: s.name, chips: s.chips, bet: s.bet, ready: s.ready, lastBet: s.lastBet, connected: s.connected, hands: s.hands.map(h => ({ cards: h.cards, bet: h.bet, doubled: h.doubled, done: h.done, result: h.result, payout: h.payout, fromSplit: h.fromSplit })) }),
      log: this.log.slice(-6), shoeLeft: this.shoe.length,
    };
  }
}

module.exports = { BJTable, START_CHIPS };
