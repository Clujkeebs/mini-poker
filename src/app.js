'use strict';
const os = require('os');
const screen = require('./ui/screen');
const { Canvas, mix, shade } = screen;
const T = require('./ui/theme');
const { parseKeys } = require('./ui/input');
const { render, button, fmt } = require('./ui/table');
const { drawCard } = require('./ui/cards');
const config = require('./config');
const { OnlineConnection, SoloConnection } = require('./net/client');
const pkg = require('../package.json');

const SHARE_CMD = 'npx github:Clujkeebs/mini-poker';

let current = null;
let cfg = config.load();
let cliServer = null;

function setScreen(s) { current = s; screen.invalidate(); }

// ───────────────────────────── shared drawing ─────────────────────────────
const FONT = {
  H: ['█   █', '█   █', '█████', '█   █', '█   █'],
  O: [' ███ ', '█   █', '█   █', '█   █', ' ███ '],
  L: ['█    ', '█    ', '█    ', '█    ', '█████'],
  D: ['████ ', '█   █', '█   █', '█   █', '████ '],
  "'": ['█', '█', ' ', ' ', ' '],
  E: ['█████', '█    ', '████ ', '█    ', '█████'],
  M: ['█   █', '██ ██', '█ █ █', '█   █', '█   █'],
};

function drawTitle(cv, y) {
  const word = "HOLD'EM";
  const glyphs = [...word].map(ch => FONT[ch]);
  const width = glyphs.reduce((a, g) => a + g[0].length + 1, -1);
  const x0 = Math.round(cv.w / 2 - width / 2);
  const t = Date.now() / 1000;
  for (let pass = 0; pass < 2; pass++) {
    let x = x0;
    glyphs.forEach((g, gi) => {
      for (let r = 0; r < 5; r++) for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] !== '█') continue;
        if (pass === 0) { cv.set(x + c + 1, y + r + 1, ' ', null, [4, 4, 8]); continue; }
        const shine = Math.max(0, Math.sin(t * 2 - (x + c) / 6)) ** 8;
        const col = mix(mix([255, 220, 110], [230, 120, 40], r / 4), [255, 255, 230], shine * 0.8);
        cv.set(x + c, y + r, '█', col, null);
      }
      x += g[0].length + 1;
    });
  }
  return width;
}

function backdrop(cv) {
  const t = Date.now() / 1000;
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const dx = (x - cv.w / 2) / cv.w, dy = (y - cv.h * 0.45) / cv.h;
    const v = Math.max(0, 1 - Math.sqrt(dx * dx * 1.2 + dy * dy * 3) * 1.6);
    cv.set(x, y, ' ', null, mix([6, 7, 14], [14, 60, 40], v * 0.75));
  }
  // drifting suits
  const suits = ['♠', '♥', '♦', '♣'];
  for (let k = 0; k < 18; k++) {
    const sx = (k * 37.7 + t * (1 + (k % 3)) * 1.3) % cv.w;
    const sy = (k * 13.3 + Math.sin(t * 0.5 + k) * 2 + t * 0.6 * (k % 2 ? 1 : -1) + cv.h * 10) % cv.h;
    const s = suits[k % 4];
    const b = cv.getBg(Math.round(sx), Math.round(sy));
    cv.set(sx, sy, s, mix(b, k % 4 === 1 || k % 4 === 2 ? [200, 50, 70] : [140, 150, 170], 0.35), null);
  }
}

function centerBox(cv, w, h, title) {
  const x = Math.round(cv.w / 2 - w / 2), y = Math.round(cv.h / 2 - h / 2);
  for (let j = 1; j <= h; j++) for (let i = 2; i <= w + 1; i++) cv.set(x + i, y + j, null, null, shade(cv.getBg(x + i, y + j), 0.45));
  cv.box(x, y, w, h, T.gold, [16, 18, 32]);
  if (title) cv.center(y, ` ${title} `, T.gold, [16, 18, 32], true);
  return { x, y };
}

// ───────────────────────────── menu screen ─────────────────────────────
class Menu {
  constructor(title, items, opts = {}) { this.title = title; this.items = items; this.sel = 0; this.opts = opts; }
  draw(cv) {
    backdrop(cv);
    const compact = cv.h < 26;
    const ty = compact ? 1 : Math.max(1, Math.floor(cv.h / 2 - 11));
    drawTitle(cv, ty);
    // fanned cards beside title
    if (cv.w >= 70) {
      const ax = Math.round(cv.w / 2 - 30), bx = Math.round(cv.w / 2 + 23);
      drawCard(cv, ax - 6, ty, { r: 14, s: 0 }, 'lg'); drawCard(cv, ax - 2, ty + 1, { r: 13, s: 1 }, 'lg');
      drawCard(cv, bx, ty + 1, { r: 14, s: 2 }, 'lg'); drawCard(cv, bx + 4, ty, { r: 14, s: 3 }, 'lg');
    }
    cv.center(ty + 6, 'T E X A S   H O L D \' E M   ·   T E R M I N A L   E D I T I O N', [150, 200, 170]);
    let y = ty + (compact ? 8 : 9);
    if (this.title) { cv.center(y, this.title, T.gold, null, true); y += 2; }
    const w = 40;
    const x = Math.round(cv.w / 2 - w / 2);
    this.items.forEach((it, i) => {
      const on = i === this.sel;
      const label = typeof it.label === 'function' ? it.label() : it.label;
      if (on) {
        cv.fill(x, y, w, 1, [40, 46, 84]);
        cv.text(x + 1, y, '▶', T.gold, [40, 46, 84], true);
      }
      cv.text(x + 3, y, label, on ? T.white : [170, 175, 190], on ? [40, 46, 84] : null, on);
      if (it.hint && on) cv.text(x + w + 1 > cv.w ? x : x, y + 0, '', null);
      y += compact ? 1 : 2;
    });
    const it = this.items[this.sel];
    if (it && it.hint) cv.center(Math.min(cv.h - 3, y + (compact ? 0 : 0)), it.hint, T.gray);
    cv.center(cv.h - 1, `↑↓ choose · Enter select · Esc back      v${pkg.version}${cfg.name ? '   playing as ' + cfg.name : ''}`, T.dim);
    if (this.opts.footer) cv.center(cv.h - 2, this.opts.footer, T.dim);
  }
  key(k) {
    if (k === 'up' || k === 'k') this.sel = (this.sel + this.items.length - 1) % this.items.length;
    else if (k === 'down' || k === 'j' || k === 'tab') this.sel = (this.sel + 1) % this.items.length;
    else if (k === 'enter' || k === 'space' || k === 'right') this.items[this.sel].action();
    else if (k === 'escape' || k === 'q' || k === 'left') this.opts.back ? this.opts.back() : null;
    else if (/^[1-9]$/.test(k) && this.items[+k - 1]) { this.sel = +k - 1; this.items[this.sel].action(); }
  }
}

class Prompt {
  constructor(label, initial, onDone, onCancel, opts = {}) { Object.assign(this, { label, value: initial || '', onDone, onCancel, opts }); }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 4, 56);
    const { x, y } = centerBox(cv, w, 8, this.opts.title || 'Mini Poker');
    cv.text(x + 3, y + 2, this.label, T.white, [16, 18, 32], true);
    cv.fill(x + 3, y + 4, w - 6, 1, [34, 38, 64]);
    const blink = Math.floor(Date.now() / 500) % 2 ? '▌' : ' ';
    cv.text(x + 4, y + 4, (this.value + blink).slice(-(w - 8)), T.cyan, [34, 38, 64], true);
    if (this.opts.hint) cv.text(x + 3, y + 6, this.opts.hint.slice(0, w - 6), T.gray, [16, 18, 32]);
    cv.center(cv.h - 1, 'Enter confirm · Esc back', T.dim);
  }
  key(k) {
    if (k === 'enter') { const v = this.value.trim(); if (v || this.opts.allowEmpty) this.onDone(v); }
    else if (k === 'escape') this.onCancel && this.onCancel();
    else if (k === 'backspace') this.value = this.value.slice(0, -1);
    else if (k.length === 1 && k >= ' ' && this.value.length < (this.opts.max || 40)) this.value += this.opts.upper ? k.toUpperCase() : k;
    else if (k === 'space' && this.opts.spaces !== false) this.value += ' ';
  }
}

class Message {
  constructor(title, lines, onClose) { Object.assign(this, { title, lines, onClose }); }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 4, Math.max(40, ...this.lines.map(l => l.length + 6)));
    const { x, y } = centerBox(cv, w, this.lines.length + 5, this.title);
    this.lines.forEach((l, i) => cv.text(x + 3, y + 2 + i, l.slice(0, w - 6), i === 0 ? T.white : [180, 185, 200], [16, 18, 32], i === 0));
    cv.center(y + this.lines.length + 3, 'press any key', T.dim, [16, 18, 32]);
  }
  key() { this.onClose(); }
}

class Settings {
  constructor(back) {
    this.back = back; this.sel = 0;
    this.rows = [
      { label: 'Your name', get: () => cfg.name, edit: () => askName(() => setScreen(this)) },
      { label: 'Bots at your solo table', get: () => cfg.bots, adj: d => { cfg.bots = Math.max(1, Math.min(5, cfg.bots + d)); } },
      { label: 'Starting chips', get: () => fmt(cfg.startingChips), adj: d => { const v = [500, 1000, 2000, 5000, 10000, 25000]; let i = v.indexOf(cfg.startingChips); if (i < 0) i = 2; cfg.startingChips = v[Math.max(0, Math.min(v.length - 1, i + d))]; } },
      { label: 'Blinds', get: () => `${cfg.smallBlind}/${cfg.smallBlind * 2}`, adj: d => { const v = [5, 10, 25, 50, 100]; let i = v.indexOf(cfg.smallBlind); if (i < 0) i = 1; cfg.smallBlind = v[Math.max(0, Math.min(v.length - 1, i + d))]; } },
      { label: 'Show win odds', get: () => (cfg.odds ? 'ON' : 'OFF'), adj: () => { cfg.odds = !cfg.odds; } },
      { label: 'Online server', get: () => (cfg.server || 'default'), edit: () => setScreen(new Prompt('Server address (blank = default)', cfg.server, v => { cfg.server = v; config.save(cfg); setScreen(this); }, () => setScreen(this), { allowEmpty: true, hint: `default: ${config.DEFAULT_SERVER}` })) },
    ];
  }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 4, 60);
    const { x, y } = centerBox(cv, w, this.rows.length * 2 + 4, 'Settings');
    this.rows.forEach((r, i) => {
      const on = i === this.sel, yy = y + 2 + i * 2, bg = on ? [40, 46, 84] : [16, 18, 32];
      cv.fill(x + 2, yy, w - 4, 1, bg);
      cv.text(x + 3, yy, r.label, on ? T.white : T.gray, bg, on);
      const v = String(r.get());
      const shown = r.adj ? `◀ ${v} ▶` : v.length > 26 ? v.slice(0, 25) + '…' : v;
      cv.text(x + w - 3 - shown.length, yy, shown, T.gold, bg, true);
    });
    cv.center(cv.h - 1, '↑↓ choose · ←→ change · Enter edit · Esc save & back', T.dim);
  }
  key(k) {
    const r = this.rows[this.sel];
    if (k === 'up') this.sel = (this.sel + this.rows.length - 1) % this.rows.length;
    else if (k === 'down' || k === 'tab') this.sel = (this.sel + 1) % this.rows.length;
    else if ((k === 'left' || k === 'right') && r.adj) r.adj(k === 'left' ? -1 : 1);
    else if (k === 'enter') { if (r.edit) r.edit(); else if (r.adj) r.adj(1); }
    else if (k === 'escape' || k === 'q') { config.save(cfg); this.back(); }
  }
}

class Help {
  constructor(back) { this.back = back; }
  draw(cv) {
    backdrop(cv);
    const lines = [
      ['F', 'Fold'], ['C', 'Check / Call'], ['R', 'Bet / Raise (then ←→ ↑↓ 1-4, Enter)'], ['A', 'All-in (confirm with Enter)'],
      ['O', 'Toggle live win-odds meter'], ['T', 'Chat (online)'], ['B', 'Rebuy when busted'], ['Q', 'Leave table'],
    ];
    const w = Math.min(cv.w - 4, 62);
    const { x, y } = centerBox(cv, w, lines.length + 9, 'How to play');
    cv.text(x + 3, y + 2, 'Best 5-card hand from your 2 cards + 5 on the board wins.', T.white, [16, 18, 32]);
    cv.text(x + 3, y + 3, 'Royal Flush › Str. Flush › Quads › Full House › Flush ›', T.gray, [16, 18, 32]);
    cv.text(x + 3, y + 4, 'Straight › Trips › Two Pair › Pair › High Card', T.gray, [16, 18, 32]);
    lines.forEach(([k, d], i) => { button(cv, x + 3, y + 6 + i, k, '', T.gold, true, [16, 18, 32]); cv.text(x + 10, y + 6 + i, d, [200, 205, 215], [16, 18, 32]); });
    cv.center(cv.h - 1, 'press any key', T.dim);
  }
  key() { this.back(); }
}

// ───────────────────────────── game screen ─────────────────────────────
class GameScreen {
  constructor(conn, { online = false, onExit }) {
    this.conn = conn; this.online = online; this.onExit = onExit;
    this.view = null; this.lobby = null; this.status = null; this.notice = null;
    this.ui = { clockSkew: 0, showOdds: cfg.odds, online, boardReveal: [], dealStart: 0, chat: null, raising: false, raiseAmt: 0 };
    this.confirmQuit = false;
    conn.on('view', (v, lobby) => this.onView(v, lobby));
    conn.on('status', s => { this.status = s; });
    conn.on('notice', m => this.flash(m));
    conn.on('fatal', m => { this.conn.close(); setScreen(new Message('Connection problem', [m, '', /not found|full/i.test(m) ? 'Double-check the room code with your friend.' : 'Tip: "Host on my Wi-Fi" works without the online server.'], this.onExit)); });
  }
  flash(msg) { this.notice = { msg, at: Date.now() }; }
  onView(v, lobby) {
    const prev = this.view;
    if (v.now) this.ui.clockSkew = Date.now() - v.now;
    if (!prev || prev.handNo !== v.handNo) { this.ui.dealStart = Date.now(); this.ui.boardReveal = []; this.ui.raising = false; }
    const prevLen = prev && prev.handNo === v.handNo ? prev.board.length : 0;
    if (v.board.length > prevLen) {
      for (let i = prevLen; i < v.board.length; i++) this.ui.boardReveal[i] = Date.now() + (i - prevLen) * 170;
    }
    const myTurnNow = v.status === 'betting' && v.toAct === v.you;
    const wasMyTurn = prev && prev.status === 'betting' && prev.toAct === prev.you && prev.handNo === v.handNo && prev.street === v.street;
    if (myTurnNow && !wasMyTurn) { this.ui.raising = false; if (this.online) process.stdout.write('\x07'); }
    if (!myTurnNow) this.ui.raising = false;
    this.view = v; this.lobby = lobby;
    if (process.env.HOLDEM_AUTOPLAY && myTurnNow && !wasMyTurn) {
      setTimeout(() => { const cur = this.view; if (cur && cur.toAct === cur.you && cur.legal) this.send(require('./game/bot').decide(cur, 'pro')); }, 1200);
    }
  }
  send(action) { this.conn.send({ t: 'act', action }); this.ui.raising = false; }
  raiseBounds() {
    const L = this.view.legal;
    return { min: L.minRaiseTo, max: L.maxRaiseTo };
  }
  setRaise(v) { const b = this.raiseBounds(); this.ui.raiseAmt = Math.max(b.min, Math.min(b.max, Math.round(v))); }
  potRaise(frac) {
    const v = this.view, L = v.legal;
    // pot-sized raise: call first, then raise by frac of the resulting pot
    const potAfterCall = v.pot + L.toCall;
    this.setRaise(v.currentBet + potAfterCall * frac);
  }
  draw(cv) {
    const W = cv.w, H = cv.h;
    const ui = this.ui;
    ui.waitingText = null;
    if (this.lobby && !this.lobby.started) ui.waitingText = ' ';
    ui.overlay = (c, L) => this.overlay(c, L);
    const frame = render(this.view, ui, W, H);
    // copy into cv
    cv.ch = frame.ch; cv.fg = frame.fg; cv.bg = frame.bg; cv.bold = frame.bold;
  }
  overlay(cv, L) {
    const v = this.view;
    if (this.lobby && !this.lobby.started) {
      const w = Math.min(cv.w - 4, 58), h = 11;
      const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(L.cy - h / 2));
      const bg = [14, 18, 30];
      for (let j = 1; j <= h; j++) for (let i = 2; i <= w + 1; i++) cv.set(x + i, y + j, null, null, shade(cv.getBg(x + i, y + j), 0.5));
      cv.box(x, y, w, h, T.gold, bg, 'round');
      cv.center(y, ' PRIVATE TABLE ', T.gold, bg, true, x + w / 2);
      cv.text(x + 3, y + 2, 'Room code', T.gray, bg);
      const code = this.lobby.code.split('').join(' ');
      cv.text(x + 14, y + 2, ` ${code} `, [10, 10, 10], T.gold, true);
      cv.text(x + 3, y + 4, 'Friends join with:', T.gray, bg);
      cv.text(x + 3, y + 5, `${SHARE_CMD} join ${this.lobby.code}`.slice(0, w - 6), T.cyan, bg, true);
      cv.text(x + 3, y + 7, `Players seated: ${this.lobby.seated}/${this.lobby.max}`, T.white, bg);
      if (this.lobby.isHost) {
        let bx = x + 3;
        bx += button(cv, bx, y + 9, 'S', 'Start', T.green, this.lobby.seated >= 2, bg);
        bx += button(cv, bx, y + 9, 'B', 'Add bot', T.cyan, this.lobby.seated < 6, bg);
        button(cv, bx, y + 9, 'X', 'Kick bot', T.gray, true, bg);
      } else cv.text(x + 3, y + 9, `Waiting for ${this.lobby.hostName || 'host'} to start…`, T.gray, bg);
    }
    if (this.status) {
      const s = ` ${this.status} `;
      cv.center(1, s, [10, 10, 10], T.orange, true);
    }
    if (this.notice && Date.now() - this.notice.at < 2500) cv.center(L.tH - 2, ` ${this.notice.msg} `, T.white, [120, 30, 40], true);
    if (this.confirmQuit) {
      const w = 34;
      const x = Math.round(cv.w / 2 - w / 2), y = Math.round(L.cy - 2);
      cv.box(x, y, w, 5, T.red, [30, 12, 18]);
      cv.center(y + 1, 'Leave the table?', T.white, [30, 12, 18], true);
      let bx = x + 6;
      bx += button(cv, bx, y + 3, 'Y', 'Leave', T.red, true, [30, 12, 18]);
      button(cv, bx, y + 3, 'N', 'Stay', T.green, true, [30, 12, 18]);
    }
    if (v && v.you >= 0 && cv.w < 80) cv.center(0, ' Tip: widen your terminal for the full table ', T.dim);
  }
  key(k) {
    const ui = this.ui, v = this.view;
    if (this.confirmQuit) {
      if (k === 'y' || k === 'Y' || k === 'enter') { this.conn.close(); this.onExit(); }
      else if (k === 'n' || k === 'N' || k === 'escape') this.confirmQuit = false;
      return;
    }
    if (ui.chat != null) {
      if (k === 'enter') { if (ui.chat.trim()) this.conn.send({ t: 'chat', text: ui.chat }); ui.chat = null; }
      else if (k === 'escape') ui.chat = null;
      else if (k === 'backspace') ui.chat = ui.chat.slice(0, -1);
      else if (k === 'space') ui.chat += ' ';
      else if (k.length === 1 && ui.chat.length < 100) ui.chat += k;
      return;
    }
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (K === 'q' || K === 'escape' && !ui.raising) { this.confirmQuit = true; return; }
    if (K === 'o') { ui.showOdds = !ui.showOdds; cfg.odds = ui.showOdds; config.save(cfg); return; }
    if (K === 't' && this.online) { ui.chat = ''; return; }
    if (K === 'b') {
      if (this.lobby && !this.lobby.started && this.lobby.isHost) return this.conn.send({ t: 'addBot' });
      return this.conn.send({ t: 'rebuy' });
    }
    if (this.lobby && !this.lobby.started && this.lobby.isHost) {
      if (K === 's' || K === 'enter') return this.conn.send({ t: 'start' });
      if (K === 'x') return this.conn.send({ t: 'removeBot' });
    }
    if (!v || !v.legal || v.toAct !== v.you || v.status !== 'betting') return;
    const L = v.legal;
    if (ui.raising) {
      const bb = v.bb;
      if (K === 'escape') ui.raising = false;
      else if (K === 'left') this.setRaise(ui.raiseAmt - bb);
      else if (K === 'right') this.setRaise(ui.raiseAmt + bb);
      else if (K === 'down') this.setRaise(ui.raiseAmt - bb * 5);
      else if (K === 'up') this.setRaise(ui.raiseAmt + bb * 5);
      else if (K === '1') this.potRaise(0.5);
      else if (K === '2') this.potRaise(0.75);
      else if (K === '3') this.potRaise(1);
      else if (K === '4' || K === 'a') this.setRaise(L.maxRaiseTo);
      else if (K === 'enter' || K === 'r' || K === 'space') {
        this.send(ui.raiseAmt >= L.maxRaiseTo ? { type: 'allin' } : { type: 'raise', amount: ui.raiseAmt });
      }
      return;
    }
    if (K === 'f') {
      if (L.canCheck) { this.flash('Folding when you can check? Press F again to confirm'); if (this._foldArm && Date.now() - this._foldArm < 2500) { this._foldArm = 0; this.notice = null; this.send({ type: 'fold' }); } else this._foldArm = Date.now(); return; }
      this.send({ type: 'fold' });
    } else if (K === 'c' || K === 'k' || K === 'space') this.send({ type: L.canCheck ? 'check' : 'call' });
    else if (K === 'r' && L.canRaise) { ui.raising = true; this.setRaise(Math.max(L.minRaiseTo, L.currentBet > 0 ? L.minRaiseTo : Math.round(v.pot * 0.66 / v.bb) * v.bb)); }
    else if (K === 'a' && (L.canRaise || L.toCall > 0)) {
      if (!L.canRaise) this.send({ type: 'call' });
      else { ui.raising = true; this.setRaise(L.maxRaiseTo); }
    }
  }
}

// ───────────────────────────── flows ─────────────────────────────
function askName(next) {
  setScreen(new Prompt('What should the table call you?', cfg.name, v => {
    cfg.name = v.replace(/[^\w .'\-]/g, '').slice(0, 14) || 'Player';
    config.save(cfg);
    next();
  }, () => (cfg.name ? next() : quit()), { title: 'Welcome to the table', max: 14, hint: 'Letters, numbers, spaces' }));
}

function startSolo() {
  const conn = new SoloConnection({ name: cfg.name || 'You', bots: cfg.bots, startingChips: cfg.startingChips, smallBlind: cfg.smallBlind });
  setScreen(new GameScreen(conn, { online: false, onExit: mainMenu }));
}

function startOnline(url, room) {
  const conn = new OnlineConnection(url, { name: cfg.name || 'Player', room, settings: { startingChips: cfg.startingChips, smallBlind: cfg.smallBlind } });
  setScreen(new GameScreen(conn, { online: true, onExit: () => { if (lanServer) { lanServer.close(); lanServer = null; } mainMenu(); } }));
}

let lanServer = null;
function lanIPs() {
  return Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
}
async function hostLan() {
  try {
    if (!lanServer) lanServer = await require('./net/server').startServer({ port: 7777, quiet: true });
  } catch (e) {
    setScreen(new Message('Could not host', [`Port 7777 is busy (${e.code || e.message}).`, 'Is another game already hosting on this computer?'], onlineMenu));
    return;
  }
  const ips = lanIPs();
  setScreen(new Message('Hosting on your network', [
    'Your table is live on this computer!',
    '',
    `Friends on the same Wi-Fi run:`,
    `  ${SHARE_CMD} lan ${ips[0] || 'YOUR-IP'}`,
    ips.length > 1 ? `  (other addresses: ${ips.slice(1).join(', ')})` : '',
    '',
    'Then they enter the room code shown on your table.',
  ].filter(l => l !== null), () => startOnline('ws://localhost:7777', null)));
}

function joinPrompt(url, back) {
  setScreen(new Prompt('Enter the 4-letter room code', '', code => startOnline(url, code.toUpperCase()), back, { upper: true, max: 6, spaces: false, title: 'Join a table' }));
}

function onlineMenu() {
  const url = config.serverUrl(cfg, cliServer);
  setScreen(new Menu('PLAY WITH FRIENDS', [
    { label: 'Create a private table', hint: 'Get a room code to share with friends', action: () => startOnline(url, null) },
    { label: 'Join with a room code', hint: 'Your friend sees the code on their table', action: () => joinPrompt(url, onlineMenu) },
    { label: 'Host on my Wi-Fi (LAN)', hint: 'No internet server needed: friends on your network connect to you', action: hostLan },
    { label: 'Join a LAN game by IP', hint: 'Use the address shown on the host\'s screen', action: () => setScreen(new Prompt('Host IP address (e.g. 192.168.1.20)', '', ip => joinPrompt(config.serverUrl(cfg, ip), onlineMenu), onlineMenu, { title: 'LAN game', spaces: false })) },
    { label: 'Back', action: mainMenu },
  ], { back: mainMenu, footer: `server: ${url}` }));
}

function mainMenu() {
  setScreen(new Menu(null, [
    { label: '♠  Play solo vs bots', hint: `${cfg.bots} bots · ${fmt(cfg.startingChips)} chips · blinds ${cfg.smallBlind}/${cfg.smallBlind * 2}`, action: startSolo },
    { label: '♥  Play online with friends', hint: 'Private tables with room codes', action: onlineMenu },
    { label: '♦  Settings', hint: 'Name, bots, chips, blinds, odds meter', action: () => setScreen(new Settings(mainMenu)) },
    { label: '♣  How to play', hint: 'Controls & hand rankings', action: () => setScreen(new Help(mainMenu)) },
    { label: '   Quit', action: quit },
  ], { back: quit }));
}

function quit() {
  if (lanServer) lanServer.close();
  screen.leave();
  console.log('\n  Thanks for playing Mini Poker! ♠♥♦♣\n');
  process.exit(0);
}

// ───────────────────────────── main loop ─────────────────────────────
function run(argv) {
  const args = argv.slice();
  const flag = name => { const i = args.indexOf(name); if (i >= 0) { const v = args[i + 1]; args.splice(i, 2); return v; } return null; };
  const nameFlag = flag('--name');
  cliServer = flag('--server');
  if (nameFlag) { cfg.name = nameFlag.slice(0, 14); config.save(cfg); }
  const cmd = (args[0] || '').toLowerCase();

  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    console.error('Mini Poker needs an interactive terminal. Run it directly in Terminal / iTerm / Windows Terminal.');
    process.exit(1);
  }
  screen.enter();
  process.on('uncaughtException', e => { screen.leave(); console.error(e); process.exit(1); });
  process.stdout.on('resize', () => screen.invalidate());
  process.stdin.on('data', buf => {
    for (const k of parseKeys(buf)) {
      if (k === 'ctrl-c') return quit();
      if (current) current.key(k);
    }
  });
  setInterval(() => {
    if (!current) return;
    const { w, h } = screen.size();
    const cv = new Canvas(w, h, T.bg);
    current.draw(cv);
    screen.draw(cv);
  }, 50);

  const go = () => {
    if (cmd === 'solo') startSolo();
    else if (cmd === 'join' && args[1]) startOnline(config.serverUrl(cfg, cliServer), args[1].toUpperCase());
    else if (cmd === 'join') joinPrompt(config.serverUrl(cfg, cliServer), mainMenu);
    else if (cmd === 'host' || cmd === 'create') startOnline(config.serverUrl(cfg, cliServer), null);
    else if (cmd === 'lan' && args[1]) {
      const url = config.serverUrl(cfg, args[1]);
      if (args[2]) startOnline(url, args[2].toUpperCase()); else joinPrompt(url, mainMenu);
    } else if (cmd === 'lan') hostLan();
    else mainMenu();
  };
  if (!cfg.name) askName(go); else go();
}

module.exports = { run, _test: { Menu, GameScreen, Prompt, Settings, Help, setCfg: c => { cfg = c; } } };
