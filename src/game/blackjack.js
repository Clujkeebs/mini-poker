'use strict';
// Blackjack engine: 6-deck shoe, dealer stands on soft 17 (S17), blackjack pays 3:2,
// double on any first two cards (also after split), split up to 4 hands
// (split aces get one card each), late surrender, insurance 2:1, dealer peeks.
const { fullDeck, shuffle } = require('./cards');

const cardValue = c => (c.r === 14 ? 11 : c.r >= 10 ? 10 : c.r);

function handValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardValue(c); if (c.r === 14) aces++; }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 && total <= 21 };
}
const isBlackjack = cards => cards.length === 2 && handValue(cards).total === 21;

class Blackjack {
  constructor({ decks = 6, rand = Math.random } = {}) {
    this.decks = decks; this.rand = rand;
    this.shoe = []; this.discards = 0; this.shuffled = false;
    this.state = 'betting'; // betting | insurance | player | dealer | done
    this.hands = []; this.dealer = []; this.active = 0; this.insurance = 0; this.holeHidden = true;
    this.reshuffle();
  }
  reshuffle() {
    this.shoe = [];
    for (let d = 0; d < this.decks; d++) this.shoe.push(...fullDeck());
    shuffle(this.shoe, this.rand);
    this.cutCard = Math.floor(this.shoe.length * 0.25); // reshuffle at 75% penetration
    this.shuffled = true;
    this.dealt = [];
  }
  penetration() { return 1 - this.shoe.length / (this.decks * 52); }
  draw() { const c = this.shoe.pop(); this.dealt.push(c); return c; }

  // Returns false if the round cannot start.
  deal(bet) {
    if (this.state !== 'betting' && this.state !== 'done') return false;
    this.shuffled = false;
    if (this.shoe.length < this.cutCard) this.reshuffle();
    this.hands = [{ cards: [], bet, doubled: false, done: false, fromSplit: false, splitAces: false, result: null, payout: 0 }];
    this.dealer = []; this.active = 0; this.insurance = 0; this.holeHidden = true; this.events = [];
    const h = this.hands[0];
    h.cards.push(this.draw()); this.dealer.push(this.draw()); h.cards.push(this.draw()); this.dealer.push(this.draw());
    if (this.dealer[0].r === 14 && !isBlackjack(h.cards)) { this.state = 'insurance'; return true; }
    this._afterInsurance();
    return true;
  }
  upCard() { return this.dealer[0]; }

  // take: boolean. Insurance costs half the bet; caller handles bankroll.
  takeInsurance(take) {
    if (this.state !== 'insurance') return;
    this.insurance = take ? Math.floor(this.hands[0].bet / 2) : 0;
    this._afterInsurance();
  }
  _afterInsurance() {
    const up = this.dealer[0];
    const dealerBJ = isBlackjack(this.dealer);
    const playerBJ = isBlackjack(this.hands[0].cards);
    if ((up.r === 14 || cardValue(up) === 10) && dealerBJ) { this.holeHidden = false; this._settle(); return; }
    if (playerBJ) { this.holeHidden = false; this._settle(); return; }
    this.state = 'player';
  }

  hand() { return this.hands[this.active]; }
  can() {
    if (this.state !== 'player') return {};
    const h = this.hand();
    const two = h.cards.length === 2;
    return {
      hit: !h.splitAces,
      stand: true,
      double: two && !h.splitAces,
      splitOk: two && cardValue(h.cards[0]) === cardValue(h.cards[1]) && h.cards[0].r === h.cards[1].r && this.hands.length < 4 && !h.splitAces,
      surrender: two && this.hands.length === 1 && !h.fromSplit,
    };
  }
  hit() {
    const c = this.can(); if (!c.hit) return;
    const h = this.hand();
    h.cards.push(this.draw());
    const v = handValue(h.cards).total;
    if (v >= 21) this._next();
  }
  stand() { if (this.state === 'player') this._next(); }
  double() {
    const c = this.can(); if (!c.double) return false;
    const h = this.hand();
    h.bet *= 2; h.doubled = true;
    h.cards.push(this.draw());
    this._next();
    return true;
  }
  split() {
    const c = this.can(); if (!c.splitOk) return false;
    const h = this.hand();
    const aces = h.cards[0].r === 14;
    const b = { cards: [h.cards.pop()], bet: h.bet, doubled: false, done: false, fromSplit: true, splitAces: aces, result: null, payout: 0 };
    h.fromSplit = true; h.splitAces = aces;
    this.hands.splice(this.active + 1, 0, b);
    h.cards.push(this.draw());
    b.cards.push(this.draw());
    if (aces) { h.done = true; b.done = true; this._next(true); }
    else if (handValue(h.cards).total === 21) this._next();
    return true;
  }
  surrender() {
    const c = this.can(); if (!c.surrender) return false;
    const h = this.hand();
    h.result = 'surrender'; h.done = true;
    this.holeHidden = false;
    this._settle();
    return true;
  }
  _next(all) {
    if (!all) this.hand().done = true;
    while (this.active < this.hands.length && this.hands[this.active].done) this.active++;
    if (this.active < this.hands.length) {
      const h = this.hands[this.active];
      if (h.cards.length === 1) h.cards.push(this.draw());
      if (handValue(h.cards).total === 21 || h.splitAces) this._next();
      return;
    }
    this.active = this.hands.length - 1;
    this.holeHidden = false;
    const live = this.hands.some(h => handValue(h.cards).total <= 21 && h.result !== 'surrender');
    this.state = 'dealer';
    this._dealerLive = live;
  }
  // One dealer draw per call so the UI can animate; returns true while still playing.
  dealerStep() {
    if (this.state !== 'dealer') return false;
    const v = handValue(this.dealer);
    if (this._dealerLive && (v.total < 17)) { this.dealer.push(this.draw()); return true; }
    this._settle();
    return false;
  }
  _settle() {
    const d = handValue(this.dealer);
    const dealerBJ = isBlackjack(this.dealer);
    let insuranceWin = 0;
    if (this.insurance) insuranceWin = dealerBJ ? this.insurance * 3 : 0; // returns stake + 2:1
    for (const h of this.hands) {
      const v = handValue(h.cards);
      const natural = isBlackjack(h.cards) && !h.fromSplit;
      if (h.result === 'surrender') { h.payout = Math.floor(h.bet / 2); continue; }
      if (dealerBJ) { h.result = natural ? 'push' : 'lose'; h.payout = natural ? h.bet : 0; continue; }
      if (natural) { h.result = 'blackjack'; h.payout = h.bet + Math.floor(h.bet * 1.5); continue; }
      if (v.total > 21) { h.result = 'bust'; h.payout = 0; continue; }
      if (d.total > 21 || v.total > d.total) { h.result = 'win'; h.payout = h.bet * 2; continue; }
      if (v.total === d.total) { h.result = 'push'; h.payout = h.bet; continue; }
      h.result = 'lose'; h.payout = 0;
    }
    this.insuranceWin = insuranceWin;
    this.state = 'done';
  }
  totalBet() { return this.hands.reduce((a, h) => a + h.bet, 0) + this.insurance; }
  totalPayout() { return this.hands.reduce((a, h) => a + h.payout, 0) + (this.insuranceWin || 0); }
}

// Basic strategy for multi-deck, S17, DAS, late surrender. Returns 'H'|'S'|'D'|'P'|'R'.
function basicStrategy(cards, up, { canDouble = true, canSplit = true, canSurrender = true } = {}) {
  const u = cardValue(up) === 11 ? 11 : cardValue(up);
  const v = handValue(cards);
  const pair = cards.length === 2 && cards[0].r === cards[1].r;
  if (pair && canSplit) {
    const p = cardValue(cards[0]);
    if (p === 11 || p === 8) return 'P';
    if (p === 9 && ![7, 10, 11].includes(u)) return 'P';
    if (p === 7 && u <= 7) return 'P';
    if (p === 6 && u <= 6) return 'P';
    if (p === 4 && (u === 5 || u === 6)) return 'P';
    if ((p === 2 || p === 3) && u <= 7) return 'P';
  }
  const t = v.total;
  if (v.soft && cards.length >= 2) {
    if (t >= 20) return 'S';
    if (t === 19) return u === 6 && canDouble ? 'D' : 'S';
    if (t === 18) { if (u <= 6) return canDouble ? 'D' : 'S'; if (u <= 8) return 'S'; return 'H'; }
    if (t === 17) return u >= 3 && u <= 6 && canDouble ? 'D' : 'H';
    if (t === 15 || t === 16) return u >= 4 && u <= 6 && canDouble ? 'D' : 'H';
    if (t === 13 || t === 14) return u >= 5 && u <= 6 && canDouble ? 'D' : 'H';
    return 'H';
  }
  if (canSurrender && cards.length === 2 && ((t === 16 && u >= 9) || (t === 15 && u === 10))) return 'R';
  if (t >= 17) return 'S';
  if (t >= 13) return u <= 6 ? 'S' : 'H';
  if (t === 12) return u >= 4 && u <= 6 ? 'S' : 'H';
  if (t === 11) return canDouble ? 'D' : 'H';
  if (t === 10) return u <= 9 && canDouble ? 'D' : 'H';
  if (t === 9) return u >= 3 && u <= 6 && canDouble ? 'D' : 'H';
  return 'H';
}

// Side bets, settled right after the deal.
function perfectPairs(cards) {
  const [a, b] = cards;
  if (a.r !== b.r) return 0;
  if (a.s === b.s) return 25;                                  // perfect pair
  const red = s => s === 1 || s === 2;
  return red(a.s) === red(b.s) ? 12 : 6;                       // colored / mixed pair
}
function twentyOnePlus3(cards) {
  const rs = cards.map(c => c.r).sort((x, y) => x - y);
  const flush = cards.every(c => c.s === cards[0].s);
  const trips = rs[0] === rs[1] && rs[1] === rs[2];
  const straight = !trips && ((rs[2] - rs[0] === 2 && rs[0] !== rs[1] && rs[1] !== rs[2]) || (rs[0] === 2 && rs[1] === 3 && rs[2] === 14));
  if (trips && flush) return 100;
  if (straight && flush) return 40;
  if (trips) return 30;
  if (straight) return 10;
  if (flush) return 5;
  return 0;
}
const hiLo = c => (c.r >= 2 && c.r <= 6 ? 1 : c.r >= 10 ? -1 : 0);

module.exports = { Blackjack, handValue, isBlackjack, basicStrategy, cardValue, perfectPairs, twentyOnePlus3, hiLo };
