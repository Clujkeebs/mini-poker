'use strict';
// Table controller: drives the engine with timing, bots, timeouts. Used by solo & server.
const { Engine, MAX_SEATS } = require('./engine');
const bot = require('./bot');

let nextId = 1;

class Table {
  constructor(opts = {}) {
    this.opts = Object.assign({
      smallBlind: 10, bigBlind: 20, startingChips: 2000, actionTimeout: 30000, autoRefillBots: true, nextHandDelay: 5000,
      speed: 1, heroId: null, foldMode: 'watch', waitForKey: false, tournament: null, botStyles: null,
    }, opts);
    this.awaitingDeal = false;
    this.finished = null;
    this.places = [];
    this.handsPlayed = 0;
    this.level = 0;
    this.engine = new Engine({ smallBlind: this.opts.smallBlind, bigBlind: this.opts.bigBlind });
    // online tables must never show anyone else's folded cards; solo tables can (bots don't mind)
    this.engine.revealFolded = this.opts.revealFolded !== false;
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
    const [b] = bot.pickBots(1, taken, { guests: !!this.opts.guests, names: this.opts.venue ? require('./venuenames').namesFor(this.opts.venue) : null });
    if (!b) return null;
    const id = 'b' + nextId++;
    const seat = this.engine.addPlayer({ id, name: b.name, chips: this.opts.startingChips, isBot: true });
    if (seat < 0) return null;
    const styles = this.opts.botStyles;
    // special guests keep their own style, even at casinos that set the bots' styles
    this.players.set(id, { id, name: b.name, seat, isBot: true, guest: b.guest || null, style: style || (b.guest ? b.style : styles ? styles[Math.floor(Math.random() * styles.length)] : b.style) });
    if (b.guest) this.engine._say(`★ Special guest! The ${b.guest.title} ${b.name.slice(2)} sits down: "${b.guest.line}"`, 'win');
    this.broadcast();
    return id;
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    const e = this.engine;
    const wasBetting = e.status === 'betting', before = e.toAct;
    e.removePlayer(p.seat);
    this.players.delete(id);
    // Leaving on someone's turn can pass the turn on or end the hand: keep the game moving.
    // (Timers scheduled for the old turn check the state and do nothing; a pending
    // street_done timer already steps on its own.)
    if (this.running && wasBetting && (e.status !== 'betting' || e.toAct !== before)) {
      if (this._turnTimer) { clearTimeout(this._turnTimer); this.timers.delete(this._turnTimer); this._turnTimer = null; }
      this._step();
      return;
    }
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
    if (!p || this.opts.tournament) return; // no rebuys in a tournament: busting out is final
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
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (!this.running) return;
      if (this.paused) { this._later(fn, 150); return; }
      fn();
    }, ms);
    this.timers.add(t);
    return t;
  }

  heroOut() {
    if (!this.opts.heroId) return false;
    const p = this.players.get(this.opts.heroId);
    const s = p && this.engine.seats[p.seat];
    return !s || !s.inHand || s.folded;
  }

  // Scale a delay by game speed and the fold fast-forward setting.
  _d(ms, kind = 'action') {
    let f = this.opts.speed || 1;
    if (this.heroOut() && this.engine.status !== 'waiting') {
      const m = this.opts.foldMode;
      if (m === 'fast') f *= kind === 'handEnd' ? 0.6 : 0.18;
      else if (m === 'skip') f *= kind === 'handEnd' ? 0.45 : 0;
    }
    return Math.round(ms * f);
  }

  deal() {
    if (!this.awaitingDeal) return;
    this.awaitingDeal = false;
    this._newHand();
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
    const T = this.opts.tournament;
    if (this.finished) return;
    if (T) {
      // record eliminations (smaller stack at start of hand busts first = worse place)
      const busted = [...this.players.values()].filter(p => { const s = e.seats[p.seat]; return s && s.chips === 0 && !p.out; });
      const alive = [...this.players.values()].filter(p => { const s = e.seats[p.seat]; return s && s.chips > 0; });
      busted.sort((a, b) => (e.seats[a.seat].startStack || 0) - (e.seats[b.seat].startStack || 0));
      let place = alive.length + busted.length;
      for (const p of busted) {
        p.out = true; p.place = place--;
        this.places.push({ name: p.name, place: p.place, id: p.id });
        this._say(`${p.name} is eliminated in ${ordinal(p.place)} place`);
        if (p.isBot) { e.seats[p.seat] = null; this.players.delete(p.id); }
      }
      const hero = this.opts.heroId && this.players.get(this.opts.heroId);
      if (hero && hero.out) { this._finish(hero.place); return; }
      if (alive.length <= 1) { this._finish(1); return; }
      const lvl = Math.min(T.levels.length - 1, Math.floor(this.handsPlayed / T.handsPerLevel));
      const [sb, bb] = T.levels[lvl];
      if (sb !== e.sb) { e.sb = sb; e.bb = bb; this._say(`Blinds up! Level ${lvl + 1}: ${sb}/${bb}`); this.levelUpAt = Date.now(); }
      this.level = lvl;
    }
    // drop busted bots and refill
    for (const p of [...this.players.values()]) {
      const s = e.seats[p.seat];
      if (!T && p.isBot && s && s.chips === 0) {
        this._say(`${p.name} busts out and leaves`);
        e.seats[p.seat] = null; this.players.delete(p.id);
      }
    }
    if (!T && this.opts.autoRefillBots && this.opts.targetBots) {
      const botsNow = [...this.players.values()].filter(p => p.isBot).length;
      for (let k = botsNow; k < this.opts.targetBots && this.seatCount() < MAX_SEATS; k++) {
        const id = this.addBot();
        if (id) this._say(`${this.players.get(id).name} sits down`);
      }
    }
    // sync seat indices (engine seats may have been cleared for leavers)
    for (const p of [...this.players.values()]) if (!e.seats[p.seat] || e.seats[p.seat].id !== p.id) this.players.delete(p.id);
    for (const st of e.seats) if (st) st.startStack = st.chips;
    // casino traits (antes, straddles, special hands) get a say before each deal
    if (this.opts.beforeHand) { try { this.opts.beforeHand(e, this, (this.handsPlayed || 0) + 1); } catch (err) { /* a trait must never stop the game */ } }
    if (!e.startHand()) { this.broadcast(); return; }
    this.handsPlayed = (this.handsPlayed || 0) + 1;
    this.broadcast();
    this._step();
  }

  // ── saving a tournament ──
  // Only between hands (no cards out), so you can't save to dodge a bad hand.
  snapshot() {
    const e = this.engine, T = this.opts.tournament;
    if (!T || this.finished || (e.status !== 'waiting' && e.status !== 'hand_done')) return null;
    const seats = [...this.players.values()].filter(p => !p.out && e.seats[p.seat]).map(p => ({
      seat: p.seat, name: p.name, chips: e.seats[p.seat].chips, isBot: p.isBot, style: p.style || null, guest: p.guest || null, hero: p.id === this.opts.heroId,
    }));
    if (!seats.some(s => s.hero)) return null;
    return { handsPlayed: this.handsPlayed, level: this.level, places: this.places.map(x => ({ name: x.name, place: x.place })), dealer: e.dealer, sb: e.sb, bb: e.bb, seats };
  }
  // Put a saved tournament back on the table (before start). Returns false if the save doesn't add up.
  restore(snap, totalChips) {
    const e = this.engine, hero = this.players.get(this.opts.heroId);
    if (!snap || !Array.isArray(snap.seats) || !hero) return false;
    const seats = snap.seats.filter(s => s && Number.isInteger(s.seat) && s.seat >= 0 && s.seat < MAX_SEATS && Number.isInteger(s.chips) && s.chips >= 0);
    if (seats.length !== snap.seats.length || seats.filter(s => s.hero).length !== 1 || new Set(seats.map(s => s.seat)).size !== seats.length) return false;
    // tournament chips never appear or vanish: the stacks must add up to what everyone started with
    if (totalChips && seats.reduce((a, s) => a + s.chips, 0) !== totalChips) return false;
    e.seats.fill(null);
    this.players.clear();
    for (const s of seats) {
      if (s.hero) { e.addPlayer({ id: hero.id, name: hero.name, chips: s.chips }, s.seat); hero.seat = s.seat; this.players.set(hero.id, hero); continue; }
      const id = 'b' + nextId++;
      e.addPlayer({ id, name: String(s.name).slice(0, 20), chips: s.chips, isBot: true }, s.seat);
      this.players.set(id, { id, name: String(s.name).slice(0, 20), seat: s.seat, isBot: true, guest: s.guest || null, style: bot.PERSONALITIES[s.style] ? s.style : 'pro' });
    }
    this.handsPlayed = Math.max(0, snap.handsPlayed | 0); this.level = Math.max(0, snap.level | 0);
    this.places = Array.isArray(snap.places) ? snap.places.slice(0, 10) : [];
    if (Number.isInteger(snap.dealer)) e.dealer = snap.dealer;
    if (snap.sb > 0 && snap.bb > 0) { e.sb = snap.sb; e.bb = snap.bb; }
    this.broadcast();
    return true;
  }

  _finish(place) {
    const T = this.opts.tournament;
    const total = Math.max(this.places.length + 1, (T && T.entrants) || 0);
    this.finished = { place, of: Math.max(total, place), at: Date.now() };
    if (place === 1) this._say('Tournament over: we have a champion!');
    this.broadcast();
    this.stop();
    this.running = false;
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
        }, this._d(bot.thinkTime(view)));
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
      const delay = this._d(e.revealAll ? 2000 : 1100, 'street');
      this._later(() => { e.advance(); this.broadcast(); this._step(); }, delay);
    } else if (e.status === 'hand_done') {
      if (this._guestHand !== e.handNo) { this._guestHand = e.handNo; this._checkGuests(); }
      if (this.opts.afterHand && this._traitHand !== e.handNo) { this._traitHand = e.handNo; try { this.opts.afterHand(e, this); } catch (err) { /* ignore */ } }
      this._banter();
      this.broadcast();
      const delay = this._d(this.opts.nextHandDelay + (e.result && e.result.showdown ? 2000 : 0), 'handEnd');
      if (this.opts.waitForKey) {
        this._later(() => { this.awaitingDeal = true; this.broadcast(); }, Math.min(delay, 1200));
      } else this._schedule(() => this._newHand(), delay);
    } else {
      this.broadcast();
      this._kick();
    }
  }

  // you knocked out a special guest: they lost all their chips in a hand you won
  _checkGuests() {
    const e = this.engine, r = e.result, hero = this.opts.heroId && this.players.get(this.opts.heroId);
    if (!r || !hero || !this.opts.onGuestBeaten) return;
    const won = r.winnerSeats.map(Number).includes(hero.seat);
    for (const p of this.players.values()) {
      const st = e.seats[p.seat];
      if (p.guest && st && st.chips === 0 && st.inHand && won && !p.beaten) {
        p.beaten = true;
        e._say(`★ You knocked out ${p.name.slice(2)}!`, 'win');
        try { this.opts.onGuestBeaten(p.guest, e); } catch (err) { /* never break the table */ }
      }
    }
  }

  _banter() {
    const e = this.engine, r = e.result;
    if (!r || Math.random() > 0.35) return;
    const LINES = {
      win: ['Ship it!', 'Thank you very much.', 'Read you like a book.', 'Too easy.', 'I knew it!', 'Come to papa.', 'Never in doubt.'],
      bigwin: ['WHAT A POT!', 'Drinks are on me!', 'That is how it is done!', 'Retirement fund, here I come.'],
      lose: ['Unbelievable.', 'Rigged, I tell you.', 'Nice hand.', 'I had to call…', 'One of these days.', 'Ugh, the river.', 'Well played.'],
      bust: ['I will be back.', 'GG everyone.', 'That is poker, baby.', 'Off to the buffet.'],
    };
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const bots = [...this.players.values()].filter(p => p.isBot && e.seats[p.seat]);
    const winners = new Set(r.winnerSeats.map(Number));
    const pot = r.pots.reduce((a, p) => a + (p.uncalled ? 0 : p.amount), 0);
    const w = bots.find(p => winners.has(p.seat));
    const busted = bots.find(p => e.seats[p.seat].chips === 0 && e.seats[p.seat].inHand);
    let who, line;
    if (busted && Math.random() < 0.8) { who = busted; line = pick(LINES.bust); }
    else if (w && r.showdown) { who = w; line = pick(pot >= e.bb * 40 ? LINES.bigwin : LINES.win); }
    else { const l = bots.find(p => !winners.has(p.seat) && e.seats[p.seat].inHand && !e.seats[p.seat].folded); if (l && r.showdown) { who = l; line = pick(LINES.lose); } }
    if (who && line) e._say(`${who.name}: ${line}`, 'chat');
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
    v.awaitingDeal = this.awaitingDeal;
    v.finished = this.finished;
    v.heroOut = this.heroOut();
    v.foldMode = this.opts.foldMode;
    if (this.opts.tournament) {
      const T = this.opts.tournament;
      const lvl = this.level || 0;
      const next = T.levels[Math.min(T.levels.length - 1, lvl + 1)];
      v.tournament = {
        level: lvl + 1, sb: this.engine.sb, bb: this.engine.bb, next,
        handsLeft: T.handsPerLevel - ((this.handsPlayed || 1) - 1) % T.handsPerLevel,
        alive: this.engine.seats.filter(st => st && st.chips > 0).length,
        entrants: T.entrants, levelUpAt: this.levelUpAt || 0,
      };
    }
    v.seats.forEach((s, i) => { if (s) { const pl = this._playerAt(i); s.style = pl && pl.isBot ? bot.PERSONALITIES[pl.style].label : null; } });
    return v;
  }

  broadcast() {
    for (const p of this.players.values()) if (!p.isBot && p.send) p.send(this.viewFor(p.id));
    for (const fn of this.listeners) fn(this);
  }
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

module.exports = { Table, ordinal };
