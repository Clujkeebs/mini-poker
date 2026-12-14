'use strict';
// Pure No-Limit Texas Hold'em engine. No timers, no I/O.
const { fullDeck, shuffle, evaluate, handName, bestFive } = require('./cards');

const MAX_SEATS = 6;
const STREETS = ['preflop', 'flop', 'turn', 'river'];

class Engine {
  constructor({ smallBlind = 10, bigBlind = 20 } = {}) {
    this.sb = smallBlind;
    this.bb = bigBlind;
    this.ante = 0;        // everyone puts this in before the cards (dead money)
    this.straddle = false; // the seat after the big blind posts a 2x-big-blind straddle
    this.seats = new Array(MAX_SEATS).fill(null);
    this.dealer = -1;
    this.handNo = 0;
    this.status = 'waiting'; // waiting | betting | street_done | hand_done
    this.board = [];
    this.street = null;
    this.log = [];
    this.result = null;
    this.lastActions = {};
    this.revealAll = false;
  }

  addPlayer(p, seat) {
    if (seat == null) seat = this.seats.findIndex(s => s === null);
    if (seat < 0 || this.seats[seat]) return -1;
    this.seats[seat] = {
      id: p.id, name: p.name, chips: p.chips, isBot: !!p.isBot, avatar: p.avatar || null,
      hole: [], bet: 0, total: 0, folded: true, allIn: false, inHand: false, sittingOut: false,
    };
    return seat;
  }

  removePlayer(seat) {
    const p = this.seats[seat];
    if (!p) return;
    if (p.inHand && (this.status === 'betting' || this.status === 'street_done')) {
      p.leaving = true;
      if (!p.folded) {
        p.folded = true;
        this._say(`${p.name} left the table`, 'fold');
        if (this.status === 'betting') {
          this.needs.delete(seat);
          if (this.toAct === seat) this._afterAction(seat);
          else this._checkOnlyOne();
        } else this._checkOnlyOne();
      }
    } else if (p.inHand && this.status === 'hand_done') p.leaving = true;
    else this.seats[seat] = null;
  }

  playersInHand() { return this.seats.map((p, i) => ({ p, i })).filter(x => x.p && x.p.inHand); }
  activeSeats() { return this.seats.map((p, i) => (p && !p.sittingOut && !p.leaving && p.chips > 0 ? i : -1)).filter(i => i >= 0); }
  canStart() { return this.activeSeats().length >= 2; }
  pot() { return this.seats.reduce((a, p) => a + (p ? p.total : 0), 0); }
  collected() { return this.seats.reduce((a, p) => a + (p ? p.total - p.bet : 0), 0); }

  _next(from, pred) {
    for (let k = 1; k <= MAX_SEATS; k++) {
      const i = (from + k) % MAX_SEATS;
      if (this.seats[i] && pred(this.seats[i], i)) return i;
    }
    return -1;
  }

  _say(msg, kind = 'info') {
    // readable numbers (77,775) and "You call", not "You calls"
    msg = msg.replace(/(^|[^#\d,.])(\d{4,})(?![\d,.])/g, (m, pre, n) => pre + Number(n).toLocaleString('en-US'));
    msg = msg.replace(/(^|── )You (calls|raises|checks|folds|bets|goes|posts|wins|shows|mucks|has|splits|collects|is|sits|leaves|antes)\b/g, (m, pre, v) => pre + 'You ' + ({ goes: 'go', has: 'have', is: 'are' }[v] || v.replace(/s$/, '')));
    this.log.push({ msg, kind, t: Date.now() }); if (this.log.length > 60) this.log.shift(); }

  startHand(rand = Math.random) {
    // clean up leavers / reset
    for (let i = 0; i < MAX_SEATS; i++) if (this.seats[i] && this.seats[i].leaving) this.seats[i] = null;
    const active = this.activeSeats();
    if (active.length < 2) { this.status = 'waiting'; return false; }
    this.handNo++;
    this.board = [];
    this.result = null;
    this.lastActions = {};
    this.revealAll = false;
    this.deck = shuffle(fullDeck(), rand);
    for (const p of this.seats) if (p) Object.assign(p, { hole: [], bet: 0, total: 0, folded: true, allIn: false, inHand: false, shown: false });
    for (const i of active) Object.assign(this.seats[i], { folded: false, inHand: true });

    this.dealer = this._next(this.dealer < 0 ? MAX_SEATS - 1 : this.dealer, p => p.inHand);
    const headsUp = active.length === 2;
    this.sbSeat = headsUp ? this.dealer : this._next(this.dealer, p => p.inHand);
    this.bbSeat = this._next(this.sbSeat, p => p.inHand);
    this._say(`── Hand #${this.handNo} ── ${this.seats[this.dealer].name} has the dealer button`, 'hand');
    this._post(this.sbSeat, this.sb, 'SB');
    this._post(this.bbSeat, this.bb, 'BB');
    if (this.ante > 0) {
      for (const i of active) {
        const p = this.seats[i], a = Math.min(this.ante, p.chips);
        p.chips -= a; p.total += a;
        if (p.chips === 0) p.allIn = true;
      }
      this._say(`Everyone antes ${this.ante}`);
    }
    let lastBlind = this.bbSeat, toCallNow = this.bb;
    if (this.straddle && active.length >= 4) {
      const st = this._next(this.bbSeat, p => p.inHand && !p.allIn);
      if (st >= 0 && st !== this.dealer && st !== this.sbSeat) { this._post(st, this.bb * 2, 'STRADDLE'); lastBlind = st; toCallNow = this.bb * 2; }
    }
    // deal two rounds starting left of dealer
    for (let r = 0; r < 2; r++) {
      let i = this.dealer;
      for (let k = 0; k < active.length; k++) { i = this._next(i, p => p.inHand); this.seats[i].hole.push(this.deck.pop()); }
    }
    this.street = 'preflop';
    this.currentBet = toCallNow;
    this.minRaise = this.bb;
    this.needs = new Set(this.playersInHand().filter(x => !x.p.allIn).map(x => x.i));
    this.toAct = this._next(lastBlind, (p, i) => this.needs.has(i));
    this.status = 'betting';
    this._settleIfNoAction();
    return true;
  }

  _post(seat, amt, label) {
    const p = this.seats[seat];
    const a = Math.min(amt, p.chips);
    p.chips -= a; p.bet += a; p.total += a;
    if (p.chips === 0) p.allIn = true;
    this.lastActions[seat] = { type: label, amount: a };
    this._say(`${p.name} posts ${label} ${a}`, 'blind');
  }

  legal(seat = this.toAct) {
    const p = this.seats[seat];
    if (!p || this.status !== 'betting' || seat !== this.toAct) return null;
    const toCall = Math.min(this.currentBet - p.bet, p.chips);
    const maxTo = p.bet + p.chips;
    const minTo = Math.min(this.currentBet + this.minRaise, maxTo);
    const othersCanAct = this.playersInHand().some(x => x.i !== seat && !x.p.folded && !x.p.allIn);
    return {
      seat, canCheck: toCall === 0, toCall, minRaiseTo: minTo, maxRaiseTo: maxTo,
      canRaise: maxTo > this.currentBet && othersCanAct,
      currentBet: this.currentBet, pot: this.pot(), bet: p.bet, chips: p.chips,
    };
  }

  // action: { type: 'fold'|'check'|'call'|'raise'|'allin', amount? (raise-to) }
  act(seat, action) {
    const L = this.legal(seat);
    if (!L) return { ok: false, error: 'Not your turn' };
    const p = this.seats[seat];
    let { type } = action;
    if (type === 'check' && !L.canCheck) type = 'call';
    if (type === 'call' && L.toCall === 0) type = 'check';
    if (type === 'allin') {
      if (L.canRaise && L.maxRaiseTo > this.currentBet) { type = 'raise'; action = { amount: L.maxRaiseTo }; }
      else type = L.toCall > 0 ? 'call' : 'check';
    }
    if (type === 'raise' && !L.canRaise) type = L.toCall > 0 ? 'call' : 'check';

    switch (type) {
      case 'fold':
        p.folded = true;
        this.lastActions[seat] = { type: 'FOLD' };
        this._say(`${p.name} folds`, 'fold');
        break;
      case 'check':
        this.lastActions[seat] = { type: 'CHECK' };
        this._say(`${p.name} checks`, 'check');
        break;
      case 'call': {
        const a = L.toCall;
        p.chips -= a; p.bet += a; p.total += a;
        if (p.chips === 0) p.allIn = true;
        this.lastActions[seat] = { type: p.allIn ? 'ALL IN' : 'CALL', amount: a };
        this._say(`${p.name} ${p.allIn ? 'calls all-in' : 'calls'} ${a}`, 'call');
        break;
      }
      case 'raise': {
        let to = Math.floor(Number(action.amount) || 0);
        to = Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, to));
        const add = to - p.bet;
        const raiseBy = to - this.currentBet;
        p.chips -= add; p.bet = to; p.total += add;
        if (p.chips === 0) p.allIn = true;
        const wasBet = this.currentBet === 0;
        if (raiseBy >= this.minRaise) {
          this.minRaise = raiseBy;
          this.needs = new Set(this.playersInHand().filter(x => x.i !== seat && !x.p.folded && !x.p.allIn).map(x => x.i));
        } else {
          // short all-in: players who haven't matched must act again
          for (const x of this.playersInHand()) if (x.i !== seat && !x.p.folded && !x.p.allIn && x.p.bet < to) this.needs.add(x.i);
        }
        this.currentBet = to;
        const label = p.allIn ? 'ALL IN' : wasBet ? 'BET' : 'RAISE';
        this.lastActions[seat] = { type: label, amount: to };
        this._say(`${p.name} ${p.allIn ? 'goes all-in for' : wasBet ? 'bets' : 'raises to'} ${to}`, p.allIn ? 'allin' : 'raise');
        break;
      }
      default:
        return { ok: false, error: 'Unknown action' };
    }
    this.needs.delete(seat);
    this._afterAction(seat);
    return { ok: true };
  }

  _checkOnlyOne() {
    const live = this.playersInHand().filter(x => !x.p.folded);
    if (live.length === 1 && this.status !== 'hand_done') {
      this._award([{ amount: this.pot(), eligible: [live[0].i] }], false);
      return true;
    }
    return false;
  }

  _afterAction(seat) {
    if (this._checkOnlyOne()) return;
    // drop folded / all-in from needs
    for (const i of [...this.needs]) { const q = this.seats[i]; if (!q || q.folded || q.allIn) this.needs.delete(i); }
    if (this.needs.size === 0) { this._endStreet(); return; }
    this.toAct = this._next(seat, (p, i) => this.needs.has(i));
  }

  _settleIfNoAction() {
    for (const i of [...this.needs]) { const q = this.seats[i]; if (q.folded || q.allIn) this.needs.delete(i); }
    // a lone player who already matched the bet has nothing to decide
    if (this.needs.size === 1) {
      const i = [...this.needs][0];
      const othersCanAct = this.playersInHand().some(x => x.i !== i && !x.p.folded && !x.p.allIn);
      if (!othersCanAct && this.seats[i].bet >= this.currentBet) this.needs.clear();
    }
    if (this.needs.size === 0) this._endStreet();
    else if (!this.needs.has(this.toAct)) this.toAct = this._next(this.toAct, (p, i) => this.needs.has(i));
  }

  _endStreet() {
    this.status = 'street_done';
    this.toAct = -1;
    const live = this.playersInHand().filter(x => !x.p.folded);
    const canAct = live.filter(x => !x.p.allIn);
    if (canAct.length <= 1 && live.length > 1 && !this.revealAll) {
      this.revealAll = true; // all-in runout: show hands
      this._say('All in! Cards are turned face up.', 'allin');
    }
  }

  // Called by controller after a pause when status === 'street_done'
  advance() {
    if (this.status !== 'street_done') return;
    for (const p of this.seats) if (p) p.bet = 0;
    const idx = STREETS.indexOf(this.street);
    if (idx === 3) { this._showdown(); return; }
    this.street = STREETS[idx + 1];
    this.deck.pop(); // burn
    const n = this.street === 'flop' ? 3 : 1;
    for (let k = 0; k < n; k++) this.board.push(this.deck.pop());
    this._say(`${this.street.toUpperCase()}: ${this.board.map(c => require('./cards').cardStr(c)).join(' ')}`, 'street');
    this.currentBet = 0;
    this.minRaise = this.bb;
    this.lastActions = {};
    this.needs = new Set(this.playersInHand().filter(x => !x.p.folded && !x.p.allIn).map(x => x.i));
    this.status = 'betting';
    this.toAct = this._next(this.dealer, (p, i) => this.needs.has(i));
    this._settleIfNoAction();
  }

  _pots() {
    const rem = this.seats.map((p, i) => (p && p.total > 0 ? { i, amt: p.total, folded: p.folded } : null)).filter(Boolean);
    const pots = [];
    // The part of the biggest bet nobody matched goes straight back to its owner
    // (kept apart so dead money from folded players is still a pot that was won).
    let uncalled = null;
    const byAmt = rem.slice().sort((a, b) => b.amt - a.amt);
    if (byAmt.length && !byAmt[0].folded) {
      const excess = byAmt[0].amt - (byAmt[1] ? byAmt[1].amt : 0);
      if (excess > 0) { byAmt[0].amt -= excess; uncalled = { amount: excess, eligible: [byAmt[0].i], uncalled: true }; }
    }
    while (rem.some(r => r.amt > 0)) {
      const live = rem.filter(r => r.amt > 0 && !r.folded);
      if (!live.length) { const rest = rem.reduce((a, r) => a + r.amt, 0); if (pots.length) pots[pots.length - 1].amount += rest; break; }
      const level = Math.min(...live.map(r => r.amt));
      let amount = 0;
      for (const r of rem) { const t = Math.min(r.amt, level); amount += t; r.amt -= t; }
      const eligible = live.map(r => r.i);
      const last = pots[pots.length - 1];
      if (last && last.eligible.length === eligible.length && last.eligible.every(e => eligible.includes(e))) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    if (uncalled) pots.push(uncalled);
    return pots;
  }

  _showdown() {
    this.revealAll = true;
    this._award(this._pots(), true);
  }

  _award(pots, showdown) {
    for (const p of this.seats) if (p) p.bet = 0;
    const evals = {};
    for (const x of this.playersInHand()) {
      if (!x.p.folded && this.board.length + x.p.hole.length >= 5) {
        const ev = evaluate([...x.p.hole, ...this.board]);
        evals[x.i] = { ...ev, name: handName(ev), best: bestFive([...x.p.hole, ...this.board]) };
      }
    }
    const winnings = {};
    const potResults = [];
    pots.forEach((pot, k) => {
      let winners;
      if (pot.eligible.length === 1 || !showdown) winners = [pot.eligible[0]];
      else {
        const best = Math.max(...pot.eligible.map(i => evals[i].score));
        winners = pot.eligible.filter(i => evals[i].score === best);
      }
      // order winners left of dealer for odd chips
      winners.sort((a, b) => ((a - this.dealer + MAX_SEATS) % MAX_SEATS) - ((b - this.dealer + MAX_SEATS) % MAX_SEATS));
      const share = Math.floor(pot.amount / winners.length);
      let odd = pot.amount - share * winners.length;
      for (const w of winners) { const amt = share + (odd-- > 0 ? 1 : 0); winnings[w] = (winnings[w] || 0) + amt; this.seats[w].chips += amt; }
      const uncalled = !!pot.uncalled;
      potResults.push({ amount: pot.amount, winners, eligible: pot.eligible.slice(), uncalled, label: k === 0 ? 'Main pot' : `Side pot ${k}` });
    });
    for (const pr of potResults) {
      const names = pr.winners.map(w => this.seats[w].name).join(' & ');
      if (pr.uncalled) this._say(`${pr.amount} returned to ${names}`, 'info');
      else if (showdown) this._say(`${names} wins ${pr.amount}${potResults.filter(q => !q.uncalled).length > 1 ? ` (${pr.label})` : ''} with ${evals[pr.winners[0]].name}`, 'win');
      else this._say(`${names} wins ${pr.amount}`, 'win');
    }
    const realPots = potResults.filter(p => !p.uncalled);
    const winnerSeats = new Set(realPots.flatMap(p => p.winners));
    let rabbit = null;
    if (!showdown && this.board.length < 5 && this.deck && this.deck.length > 6) {
      // Deal out the rest of the board as it would have run: a burn card goes before
      // the flop, the turn and the river, exactly as in advance().
      const d = this.deck.slice(), out = [];
      const need = 5 - this.board.length;
      const take = () => d.pop();
      for (let i = 0; i < need; i++) {
        const nextStreet = this.board.length + i; // board size before this card lands
        if (i === 0 || nextStreet === 3 || nextStreet === 4) take(); // burn
        out.push(take());
      }
      rabbit = out;
    }
    this.result = { showdown, winnings, pots: potResults, evals, winnerSeats: [...winnerSeats], at: Date.now(), rabbit };
    this.status = 'hand_done';
    this.toAct = -1;
  }

  // Serializable view for one viewer (seat index or -1 for spectator).
  viewFor(viewerSeat) {
    const showdownReveal = this.revealAll;
    // Solo tables only: once you've folded you're out of the hand, so you get to see
    // what everyone else was holding (great for learning). Online tables never do this.
    const me = viewerSeat >= 0 ? this.seats[viewerSeat] : null;
    const peek = !!(this.revealFolded && me && me.inHand && me.folded);
    const seats = this.seats.map((p, i) => {
      if (!p) return null;
      const reveal = i === viewerSeat || (showdownReveal && p.inHand && !p.folded) || p.shown || (this.revealFolded && p.inHand && p.folded && !p.leaving) || (peek && p.inHand && !p.leaving);
      return {
        name: p.name, chips: p.chips, bet: p.bet, isBot: p.isBot, avatar: p.avatar,
        folded: p.folded, allIn: p.allIn, inHand: p.inHand, sittingOut: p.sittingOut, disconnected: !!p.disconnected,
        hole: p.inHand ? (reveal ? p.hole : p.hole.map(() => null)) : [],
        last: this.lastActions[i] || null,
      };
    });
    const r = this.result;
    return {
      handNo: this.handNo, status: this.status, street: this.street, board: this.board,
      dealer: this.dealer, sbSeat: this.sbSeat, bbSeat: this.bbSeat, toAct: this.status === 'betting' ? this.toAct : -1,
      pot: this.pot(), collected: this.collected(), currentBet: this.currentBet || 0, sb: this.sb, bb: this.bb,
      seats, you: viewerSeat, legal: viewerSeat >= 0 ? this.legal(viewerSeat) : null,
      log: this.log.slice(-40),
      result: r && {
        showdown: r.showdown, winnings: r.winnings, winnerSeats: r.winnerSeats, at: r.at,
        pots: r.pots, rabbit: r.rabbit,
        evals: Object.fromEntries(Object.entries(r.evals).filter(([i]) => showdownReveal || peek || +i === viewerSeat).map(([i, e]) => [i, { name: e.name, best: e.best, cat: e.cat, ranks: e.ranks }])),
      },
    };
  }
}

module.exports = { Engine, MAX_SEATS };
