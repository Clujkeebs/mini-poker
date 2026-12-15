'use strict';
const { EventEmitter } = require('events');
const WebSocket = require('ws');

// Online connection with auto-reconnect. Emits: view, joined, notice, status, fatal
class OnlineConnection extends EventEmitter {
  constructor(url, { name, room, settings, game }) {
    super();
    this.url = url; this.name = name; this.room = room || null; this.settings = settings; this.game = game || null;
    this.token = null; this.closed = false; this.tries = 0;
    // connect on the next tick so the caller can attach 'fatal'/'status' listeners first
    process.nextTick(() => this._connect());
  }
  _connect() {
    this._timer = null;
    if (this.closed) return; // left the table while a reconnect was pending
    this.emit('status', this.tries ? `Reconnecting… (${this.tries})` : 'Connecting…');
    let ws;
    try { ws = new WebSocket(this.url, { handshakeTimeout: 8000 }); } catch (e) { this.emit('fatal', `Bad server address: ${this.url}`); return; }
    this.ws = ws;
    let joined = false; // per socket: an error before 'joined' means this hello was refused
    ws.on('open', () => {
      this.tries = 0;
      ws.send(JSON.stringify({ t: 'hello', name: this.name, room: this.room, token: this.token, settings: this.settings, game: this.game }));
    });
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'joined') { joined = true; this.room = m.code; this.token = m.token; this.emit('status', null); this.emit('joined', m); }
      else if (m.t === 'view') this.emit('view', m.view, m.lobby);
      else if (m.t === 'error') {
        // refused on (re)join, e.g. the room vanished in a server restart: give up
        // instead of sitting on an open socket that will never join anything
        if (!joined) { this.closed = true; this.emit('fatal', m.msg); ws.close(); }
        else this.emit('notice', m.msg);
      }
    });
    ws.on('error', e => { this._lastErr = e.message; });
    ws.on('close', () => {
      if (this.closed) return;
      if (!this.token && this.tries >= 2) { this.emit('fatal', `Can't reach server ${this.url}${this._lastErr ? ` (${this._lastErr})` : ''}`); return; }
      if (this.tries >= 30) { this.emit('fatal', 'Lost connection to server'); return; }
      this.tries++;
      this._timer = setTimeout(() => this._connect(), Math.min(5000, 500 * this.tries));
    });
  }
  send(msg) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  close() { this.closed = true; clearTimeout(this._timer); try { if (this.ws) this.ws.close(); } catch {} }
}

// Local solo connection: same interface, wraps a Table in-process.
class SoloConnection extends EventEmitter {
  constructor(o) {
    super();
    const { Table } = require('../game/table');
    this.table = new Table({
      smallBlind: o.smallBlind, bigBlind: o.smallBlind * 2, startingChips: o.startingChips, actionTimeout: 0,
      targetBots: o.bots, autoRefillBots: !o.tournament, nextHandDelay: 3500,
      speed: o.speed || 1, foldMode: o.foldMode || 'watch', waitForKey: !!o.waitForKey,
      tournament: o.tournament || null, botStyles: o.botStyles || null,
      beforeHand: o.beforeHand || null, afterHand: o.afterHand || null,
      guests: o.guests !== false, onGuestBeaten: o.onGuestBeaten || null,
    });
    this.id = this.table.addHuman(o.name, view => this.emit('view', view, null));
    this.table.opts.heroId = this.id;
    // a saved tournament brings its own players back; a save that doesn't add up starts nothing
    if (o.restore) this.restored = this.table.restore(o.restore, o.restoreChips);
    else for (let i = 0; i < o.bots; i++) this.table.addBot();
    setImmediate(() => this.table.start());
  }
  setOptions(o) { Object.assign(this.table.opts, o); }
  pause(flag) { this.table.paused = flag; }
  send(msg) {
    if (msg.t === 'act') this.table.act(this.id, msg.action);
    else if (msg.t === 'rebuy') this.table.rebuy(this.id);
    else if (msg.t === 'deal') this.table.deal();
  }
  close() { this.table.stop(); }
}

module.exports = { OnlineConnection, SoloConnection };
