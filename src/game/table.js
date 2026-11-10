'use strict';
// Table controller: drives the engine with timing, bots, timeouts. Used by solo & server.
const { Engine, MAX_SEATS } = require('./engine');
const bot = require('./bot');

let nextId = 1;

class Table {
  constructor(opts = {}) {
    this.opts = Object.assign({ smallBlind: 10, bigBlind: 20, startingChips: 2000, actionTimeout: 30000, autoRefillBots: true, nextHandDelay: 5000 }, opts);
    this.engine = new Engine({ smallBlind: this.opts.smallBlind, bigBlind: this.opts.bigBlind });
    this.players = new Map(); // id -> { id, name, seat, isBot, style, send(view) }
    this.timers = new Set();
    this.running = false;
    this.paused = false;
    this.chat = [];
    this.turnDeadline = 0;
    this.listeners = [];
  }

  onChange(fn) { this.listeners.push(fn); }

  addHuman(name, send) {
    const id = 'p' + nextId++;
    const seat = this.engine.addPlayer({ id, name, chips: this.opts.startingChips });
    if (seat < 0) return null;
    this.players.set(id, { id, name, seat, isBot: false, send });
    if (this.engine.status !== 'waiting') this.engine.seats[seat].sittingOut = false;
    this._say(`${name} sits down`);
    this.broadcast();
    return id;
  }

  addBot(style) {
    const taken = [...this.players.values()].map(p => p.name);
    const [b] = bot.pickBots(1, taken);
    if (!b) return null;
    const id = 'b' + nextId++;
    const seat = this.engine.addPlayer({ id, name: b.name, chips: this.opts.startingChips, isBot: true });
    if (seat < 0) return null;
    this.players.set(id, { id, name: b.name, seat, isBot: true, style: style || b.style });
    this.broadcast();
    return id;
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.engine.removePlayer(p.seat);
    this.players.delete(id);
    this.broadcast();
    this._kick();
  }

  removeBot() {
    const bots = [...this.players.values()].filter(p => p.isBot);
    if (bots.length) this.remove(bots[bots.length - 1].id);
  }

  seatCount() { return this.engine.seats.filter(Boolean).length; }
  humans() { return [...this.players.values()].filter(p => !p.isBot); }

  rebuy(id) {
    const p = this.players.get(id);
    if (!p) return;
    const s = this.engine.seats[p.seat];
    if (s && s.chips === 0 && !s.inHand || s && s.chips === 0 && this.engine.status === 'hand_done') {
      s.chips = this.opts.startingChips;
      this._say(`${p.name} rebuys for ${this.opts.startingChips}`);
      this.broadcast();
      this._kick();
    }
  }

  setChat(name, text) {
    this.engine._say(`${name}: ${text}`, 'chat');
    this.broadcast();
  }

  _say(msg) { this.engine._say(msg, 'info'); }

  start() {
    if (this.running) return;
    this.running = true;
    this._kick();
  }

  stop() {
    this.running = false;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  _later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.running) fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  _clearTimers() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }

  // Make sure the game is progressing.
  _kick() {
    if (!this.running || this._pending) return;
    const e = this.engine;
    if (e.status === 'waiting') {
      if (e.canStart()) this._schedule(() => this._newHand(), 800);
    }
  }

  _schedule(fn, ms) {
    this._pending = true;
    this._later(() => { this._pending = false; fn(); }, ms);
  }

  _newHand() {
    const e = this.engine;
    // drop busted bots and refill
    for (const p of [...this.players.values()]) {
      const s = e.seats[p.seat];
      if (p.isBot && s && s.chips === 0) {
        this._say(`${p.name} busts out and leaves`);
        e.seats[p.seat] = null; this.players.delete(p.id);
      }
    }
    if (this.opts.autoRefillBots && this.opts.targetBots) {
      const botsNow = [...this.players.values()].filter(p => p.isBot).length;
      for (let k = botsNow; k < this.opts.targetBots && this.seatCount() < MAX_SEATS; k++) {
        const id = this.addBot();
        if (id) this._say(`${this.players.get(id).name} sits down`);
      }
    }
    // sync seat indices (engine seats may have been cleared for leavers)
    for (const p of [...this.players.values()]) if (!e.seats[p.seat] || e.seats[p.seat].id !== p.id) this.players.delete(p.id);
    if (!e.startHand()) { this.broadcast(); return; }
    this.broadcast();
    this._step();
  }

  _step() {
    const e = this.engine;
    this.turnDeadline = 0;
    if (e.status === 'betting') {
      const seat = e.toAct;
      const p = this._playerAt(seat);
      if (!p) { e.act(seat, { type: 'fold' }); return this._step(); }
      if (p.isBot) {
        const view = e.viewFor(seat);
        this._later(() => {
          if (e.status !== 'betting' || e.toAct !== seat) return;
          let a;
          try { a = bot.decide(view, p.style); } catch (err) { a = { type: 'check' }; }
          e.act(seat, a);
          this.broadcast();
          this._step();
        }, bot.thinkTime(view));
      } else {
        const s = e.seats[seat];
        const timeout = s.disconnected ? 1500 : this.opts.actionTimeout;
        if (!timeout) { this.broadcast(); return; }
        this.turnDeadline = Date.now() + timeout;
        const hand = e.handNo, street = e.street;
        this._turnTimer = this._later(() => {
          if (e.status === 'betting' && e.toAct === seat && e.handNo === hand && e.street === street) {
            const L = e.legal(seat);
            e.act(seat, { type: L && L.canCheck ? 'check' : 'fold' });
            this.broadcast();
            this._step();
          }
        }, timeout);
        this.broadcast();
      }
    } else if (e.status === 'street_done') {
      this.broadcast();
      const delay = e.revealAll ? 1800 : 900;
      this._later(() => { e.advance(); this.broadcast(); this._step(); }, delay);
    } else if (e.status === 'hand_done') {
      this.broadcast();
      const delay = this.opts.nextHandDelay + (e.result && e.result.showdown ? 1500 : 0);
      this._schedule(() => this._newHand(), delay);
    } else {
      this.broadcast();
      this._kick();
    }
  }

  _playerAt(seat) {
    const s = this.engine.seats[seat];
    return s && this.players.get(s.id);
  }

  act(id, action) {
    const p = this.players.get(id);
    if (!p) return { ok: false, error: 'not seated' };
    const e = this.engine;
    if (e.status !== 'betting' || e.toAct !== p.seat) return { ok: false, error: 'Not your turn' };
    if (this._turnTimer) { clearTimeout(this._turnTimer); this.timers.delete(this._turnTimer); this._turnTimer = null; }
    const res = e.act(p.seat, action);
    this.broadcast();
    if (res.ok) this._step();
    return res;
  }

  setDisconnected(id, flag) {
    const p = this.players.get(id);
    if (!p) return;
    const s = this.engine.seats[p.seat];
    if (s) s.disconnected = flag;
    if (flag && this.engine.toAct === p.seat && this.engine.status === 'betting') {
      // speed up their timeout
      if (this._turnTimer) { clearTimeout(this._turnTimer); this.timers.delete(this._turnTimer); }
      this._step();
    }
    this.broadcast();
  }

  viewFor(id) {
    const p = this.players.get(id);
    const v = this.engine.viewFor(p ? p.seat : -1);
    v.turnDeadline = this.turnDeadline;
    v.turnTimeout = this.opts.actionTimeout;
    v.now = Date.now();
    v.startingChips = this.opts.startingChips;
    v.running = this.running;
    v.seats.forEach((s, i) => { if (s) { const pl = this._playerAt(i); s.style = pl && pl.isBot ? bot.PERSONALITIES[pl.style].label : null; } });
    return v;
  }

  broadcast() {
    for (const p of this.players.values()) if (!p.isBot && p.send) p.send(this.viewFor(p.id));
    for (const fn of this.listeners) fn(this);
  }
}

module.exports = { Table };
