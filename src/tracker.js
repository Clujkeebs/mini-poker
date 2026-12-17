'use strict';
// Watches the stream of table views and records stats / achievements.
const { evaluate } = require('./game/cards');

class Tracker {
  // freeChips: practice/coach/online tables. Hands, XP and badges still count, but chips
  // won there never feed the money leaderboards (Net won, Top pot).
  constructor(profile, { online = false, freeChips = false } = {}) {
    this.p = profile; this.online = online; this.freeChips = freeChips;
    this.hand = -1; this.counted = true; this.lowBB = Infinity; this.lastAgg = -1; this.sessionStart = Date.now();
  }
  view(v) {
    const p = this.p, you = v.you;
    const me = you >= 0 ? v.seats[you] : null;
    if (!me) return;
    if (v.handNo !== this.hand) {
      this.hand = v.handNo;
      this.inHand = me.inHand;
      this.counted = false;
      this.start = me.chips + me.bet;
      // a rebuy between hands is not a comeback: start tracking the low point afresh
      if (this.endStack != null && this.start > this.endStack) this.lowBB = Infinity;
      this.lastAgg = -1; this._seen = null; this._aggKey = null;
      this.hole = me.hole && me.hole[0] ? me.hole : null;
      this.others = v.seats.map((s, i) => (s && s.inHand && i !== you ? i : -1)).filter(i => i >= 0);
      if (this.hole && this.hole[0].r === 14 && this.hole[1].r === 14) p.unlock('aces');
      const hr = new Date().getHours();
      if (this.inHand && hr >= 2 && hr < 5) p.unlock('night_owl');
    }
    for (let i = 0; i < v.seats.length; i++) {
      const s = v.seats[i];
      if (s && s.last && /BET|RAISE|ALL IN/.test(s.last.type)) {
        const key = i + ':' + s.last.type + ':' + s.last.amount + ':' + v.street;
        if (key !== this._aggKey && (!this._seen || !this._seen.has(key))) { this._seen = this._seen || new Set(); this._seen.add(key); this.lastAgg = i; this._aggKey = key; }
      }
    }
    if (v.bb) {
      const bbs = (me.chips + me.bet) / v.bb;
      if (me.inHand || me.chips > 0) this.lowBB = Math.min(this.lowBB, bbs);
      if (this.lowBB < 10 && bbs >= 50 && me.inHand && (v.status !== 'hand_done' || !this.counted)) p.unlock('comeback');
    }
    if (v.status === 'hand_done' && !this.counted && this.inHand && v.result) this._finishHand(v, me);
  }
  _finishHand(v, me) {
    this.counted = true;
    this._seen = null;
    this.endStack = me.chips;
    const p = this.p, s = p.stats, r = v.result, you = v.you;
    s.hands++; p.addXp(2); p.event('pokerHand');
    if (this.online) { s.onlineHands++; p.unlock('online'); }
    if (s.hands >= 25) p.unlock('hands_25');
    if (s.hands >= 100) p.unlock('hands_100');
    if (s.hands >= 1000) p.unlock('hands_1000');
    if (s.hands >= 5000) p.unlock('hands_5000');
    if (s.hands >= 10000) p.unlock('hands_10000');
    if (s.hands >= 25000) p.unlock('hands_25000');
    if (!this.freeChips) s.netWon += me.chips - this.start;
    const won = r.winnerSeats.map(Number).includes(you);
    const wonPots = r.pots.filter(pt => !pt.uncalled && pt.winners.includes(you));
    const potSize = wonPots.reduce((a, pt) => a + pt.amount, 0);
    const ev = r.evals && r.evals[you];
    const inShowdown = r.showdown && !me.folded;
    if (inShowdown) s.showdowns++;
    if (me.allIn) s.allIns++;
    if (ev && ev.cat > s.bestHandCat) { s.bestHandCat = ev.cat; s.bestHand = ev.name; }
    if (me.folded) s.folds++;
    const hole = this.hole;
    if (won) {
      s.handsWon++; p.addXp(5); p.event('potWon');
      if (s.handsWon >= 100) p.unlock('wins_100');
      if (s.handsWon >= 1000) p.unlock('wins_1000');
      p.unlock('first_pot');
      if (!this.freeChips) s.biggestPot = Math.max(s.biggestPot, potSize);
      if (potSize >= 50 * v.bb) p.unlock('big_pot');
      if (potSize >= 150 * v.bb) p.unlock('monster_pot');
      if (wonPots.some(pt => pt.winners.length > 1)) p.unlock('split');
      if (hole && hole[0].r === 14 && hole[1].r === 14) p.unlock('win_aces');
      if (hole && hole[0].s !== hole[1].s && ((hole[0].r === 7 && hole[1].r === 2) || (hole[0].r === 2 && hole[1].r === 7))) p.unlock('seven_deuce');
      if (inShowdown) {
        s.showdownsWon++; p.event('showdownWon');
        if (ev && ev.cat === 2 && ev.ranks && ev.ranks[0] === 14 && ev.ranks[1] === 8) p.unlock('h_deadman');
        if (ev && ev.cat === 0) p.unlock('h_brick');
        if (me.allIn && hole && ((hole[0].r === 7 && hole[1].r === 2) || (hole[0].r === 2 && hole[1].r === 7))) p.unlock('h_7deuce_ai');
        if (me.allIn) { s.allInsWon++; p.unlock('allin_win'); }
        if (ev) {
          if (ev.cat === 4) { p.unlock('straight'); if (ev.best && ev.best.some(c => c.r === 14) && ev.best.some(c => c.r === 2)) p.unlock('wheel'); }
          if (ev.cat === 5) p.unlock('flush');
          if (ev.cat === 6) p.unlock('full_house');
        }
      } else if (hole && this.lastAgg === you && v.board.length >= 3 && evaluate([...hole, ...v.board]).cat === 0) p.unlock('bluff');
      const ko = this.others.filter(i => v.seats[i] && v.seats[i].chips === 0);
      if (ko.length) { s.knockouts += ko.length; p.unlock('knockout'); }
    } else if (inShowdown && ev && ev.cat >= 6) { p.unlock('bad_beat'); if (ev.cat === 7) p.unlock('h_quadsbeat'); }
    if (ev && inShowdown) {
      if (ev.cat === 7) p.unlock('quads');
      if (ev.cat === 8) { p.unlock('straight_flush'); if (ev.best && ev.best.some(c => c.r === 14) && ev.best.some(c => c.r === 13)) p.unlock('royal'); }
    }
    p.save();
    return { won, potSize };
  }
  endSession() {
    this.p.stats.playMs += Date.now() - this.sessionStart;
    this.p.stats.sessions++;
    this.p.save();
  }
}

module.exports = { Tracker };
