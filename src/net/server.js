'use strict';
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Table } = require('../game/table');
const { BJTable } = require('./bjtable');
const { Leaderboard } = require('./leaderboard');
const { MAX_SEATS } = require('../game/engine');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PROTOCOL = 1;

function makeCode(rooms) {
  for (;;) {
    let c = '';
    // 6 characters ≈ 890 million codes: private tables can't be found by guessing
    for (let i = 0; i < 6; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

function cleanName(n) {
  return String(n || 'Player').replace(/[^\w .'\-]/g, '').trim().slice(0, 14) || 'Player';
}

// Chat text: drop control characters (C0, DEL, C1 incl. the 8-bit CSI \x9b) and
// invisible bidi/zero-width marks so nobody can inject terminal escape sequences.
function cleanChat(t) {
  return String(t == null ? '' : t).replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').slice(0, 100).trim();
}

// room codes are echoed back in errors: keep them to plain letters/digits
function roomCode(c) { return String(c).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

// settings come straight from the client: anything that isn't a finite number falls back
function num(v, dflt) { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : dflt; }

// The player's address. Behind Railway's proxy the socket is the proxy, so use the
// header it sets (X-Real-IP, else the last X-Forwarded-For hop, which the proxy appends).
function clientIp(req) {
  const h = req.headers || {};
  if (h['x-real-ip']) return String(h['x-real-ip']).trim().slice(0, 64);
  if (h['x-forwarded-for']) return String(h['x-forwarded-for']).split(',').pop().trim().slice(0, 64);
  return (req.socket && req.socket.remoteAddress) || '?';
}

// Counts strikes per key in a sliding window (wrong room codes, new leaderboard ids…).
class Limiter {
  constructor(max, windowMs) { this.max = max; this.win = windowMs; this.m = new Map(); }
  _get(k) { const e = this.m.get(k); if (!e || Date.now() - e.at > this.win) return null; return e; }
  blocked(k) { const e = this._get(k); return !!(e && e.n >= this.max); }
  hit(k) {
    if (this.m.size > 20000) for (const [key, e] of this.m) if (Date.now() - e.at > this.win) this.m.delete(key);
    const e = this._get(k);
    if (e) e.n++; else this.m.set(k, { n: 1, at: Date.now() });
  }
}

// private tables at once (each runs bots and timers); public tables always exist
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 400;

let packed = null;
function packGame() {
  if (packed) return packed;
  packed = new Promise((resolve, reject) => {
    const path = require('path'), os = require('os'), fs = require('fs'), { execFile } = require('child_process');
    const root = path.join(__dirname, '..', '..');
    let dest;
    try { dest = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-pack-')); } catch (e) { packed = null; return reject(e); }
    execFile('npm', ['pack', '--silent', '--pack-destination', dest], { cwd: root, timeout: 120000 }, (err, out) => {
      const file = !err && path.join(dest, String(out).trim().split('\n').pop().trim());
      if (err || !file || !file.endsWith('.tgz') || !fs.existsSync(file)) { packed = null; return reject(err || new Error('npm pack produced no file')); }
      resolve(file);
    });
  });
  return packed;
}

function startServer({ port = 7777, host = '0.0.0.0', quiet = false } = {}) {
  const log = (...a) => { if (!quiet) console.log(new Date().toISOString(), ...a); };
  const rooms = new Map();

  const board = new Leaderboard();
  const supporters = new (require('./supporters').Supporters)();
  const site = require('./site');
  const cards = new (require('./cards').Cards)(supporters);
  // SSH players' unlocks come straight from their save on this server
  cards.extraUnlocks = id => { const r = id.startsWith('ssh-') && board.all().find(x => x.id === id); return (r && r.unlocks) || []; };
  const web = site.makeSite({ board, supporters, cards, rooms: () => rooms.size, clientIp, log });
  const readBody = (req, max, cb) => { let body = ''; req.on('data', d => { body += d; if (body.length > max) req.destroy(); }); req.on('end', () => { let j = null; try { j = JSON.parse(body); } catch {} cb(j); }); };
  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-cache' }); res.end(JSON.stringify(obj)); };
  const isAdmin = req => { const want = process.env.ADMIN_TOKEN || '', got = String(req.headers['x-admin-token'] || ''); return want.length >= 16 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)); };
  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    const wantsHtml = /text\/html/.test(String(req.headers.accept || ''));
    if (url === '/api/tables' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ tables: tableList(), online: [...rooms.values()].reduce((a, r) => a + r.sockets.size, 0) }));
      return;
    }
    if (url === '/leaderboard' && req.method === 'GET' && !wantsHtml) {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
      const me = (/[?&]id=([\w-]{8,40})/.exec(req.url || '') || [])[1] || '';
      // the game shows tags from player cards; it never needs other players' ids
      const tagOf = r => { const c = cards.publicCard(r.id); return c && c.tag ? { tag: c.tag, tagColor: c.tagColor, private: cards.crewOf(c.tag).private } : null; };
      const data = board.top(50, me, r => { const c = cards.publicCard(r.id); return c ? { vip: !!c.vip, owner: c.owner || undefined, tag: c.tag || undefined, tagColor: c.tag ? c.tagColor : undefined } : null; });
      res.end(JSON.stringify(Object.assign(data, board.crews(tagOf, me), { myCrewInfo: me ? cards.crewMine(me) : null })));
      return;
    }
    if (url === '/gifts' && req.method === 'GET') {
      const id = (/[?&]id=([\w-]{8,40})/.exec(req.url || '') || [])[1] || '';
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
      res.end(JSON.stringify(id ? board.giftsFor(id) : []));
      return;
    }
    // Admin: send chips to a player. Disabled unless ADMIN_TOKEN is set on the server.
    if (url === '/admin/gift' && req.method === 'POST') {
      const want = process.env.ADMIN_TOKEN || '', got = String(req.headers['x-admin-token'] || '');
      const ok = want.length >= 16 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
      if (!ok) { res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"ok":false,"error":"forbidden"}'); return; }
      let body = '';
      req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
      req.on('end', () => {
        let r; try { const b = JSON.parse(body); r = board.addGift(b.to, b.amount, b.note, { spins: b.spins, superSpins: b.superSpins, megaSpins: b.megaSpins, big: b.big === true, scratch: b.scratch === true }); } catch { r = { ok: false, error: 'bad json' }; }
        log('admin gift', JSON.stringify(r));
        res.writeHead(r.ok ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify(r));
      });
      return;
    }
    if (url === '/supporter' && req.method === 'GET') {
      const id = (/[?&]id=([\w-]{8,40})/.exec(req.url || '') || [])[1] || '';
      return json(res, 200, { supporter: supporters.isSupporter(id) });
    }
    if (url === '/redeem' && req.method === 'POST') {
      return readBody(req, 1000, b => { const r = b ? supporters.redeem(b.id, b.code, clientIp(req)) : { ok: false, error: 'bad json' }; log('redeem', r.ok ? 'ok' : r.error); json(res, r.ok ? 200 : 400, r); });
    }
    // Admin: take a player off the leaderboard (test entries, duplicates)
    if (url === '/admin/remove' && req.method === 'POST') {
      if (!isAdmin(req)) return json(res, 403, { ok: false, error: 'forbidden' });
      return readBody(req, 1000, b => { const r = board.remove(b && b.id); log('admin remove', JSON.stringify(r)); json(res, r.ok ? 200 : 400, r); });
    }
    if (url === '/admin/codes' && req.method === 'POST') {
      if (!isAdmin(req)) return json(res, 403, { ok: false, error: 'forbidden' });
      return readBody(req, 1000, b => json(res, 200, { ok: true, codes: supporters.mint((b && b.count) || 1, (b && b.note) || 'admin') }));
    }
    if (url === '/thanks') {
      const sid = (/[?&]session_id=([\w]{10,200})/.exec(req.url || '') || [])[1] || '';
      supporters.fromStripeSession(sid).then(r => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(site.thanks(r)); });
      return;
    }
    const sv = /^\/api\/save\/(link|pull|push)$/.exec(url);
    if (sv && req.method === 'POST') {
      if (!webPlay || !webPlay.saves) return json(res, 503, { ok: false, error: 'Web accounts are not available on this server' });
      return readBody(req, 1024 * 1024, b => {
        if (!b || typeof b !== 'object') return json(res, 400, { ok: false, error: 'bad json' });
        Promise.resolve(webPlay.saves[sv[1]](b, clientIp(req))).then(([code, out]) => { if (sv[1] !== 'pull') log('save', sv[1], code); json(res, code, out); }).catch(() => json(res, 500, { ok: false, error: 'server error' }));
      });
    }
    if (url === '/stats.json') {
      return json(res, 200, { version: require('../../package.json').version, players: board.all().length, rooms: rooms.size });
    }
    if ((url !== '/' || wantsHtml) && web(req, res, url)) return;
    if (url === '/score' && req.method === 'POST') {
      let body = '';
      req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); });
      req.on('end', () => {
        let ok = false;
        try { const b = JSON.parse(body); ok = board.submit(b, clientIp(req)); if (ok && b && Array.isArray(b.unlocks)) cards.noteUnlocks(String(b.id), b.unlocks, require('../profile').levelFor(Number(b.xp) || 0)); } catch {}
        res.writeHead(ok ? 200 : 429, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok }));
      });
      return;
    }
    const au = /^\/audio\/([a-z0-9_]+)\.wav$/.exec(url);
    if (au && req.method === 'GET') {
      const data = require('./web').audio(au[1]);
      if (!data) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': data.length, 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' }); res.end(data); return; // CORS: the itch.io build fetches these
    }
    if (url === '/version') {
      res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-cache' });
      res.end(require('../../package.json').version + '\n');
      return;
    }
    if (url === '/mini-poker.tgz') {
      // the game itself, packed from this server's own copy (no npm needed)
      packGame().then(file => {
        const fs = require('fs');
        let size;
        try { size = fs.statSync(file).size; } catch { packed = null; throw new Error('packed file vanished'); }
        res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': size, 'cache-control': 'no-cache' });
        // an unhandled stream error would crash the whole server
        fs.createReadStream(file).on('error', () => { packed = null; res.destroy(); }).pipe(res);
      }).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end('pack failed\n'); } else res.destroy(); });
      return;
    }
    if (url === '/install' || url === '/install.sh' || url === '/install.ps1') {
      const file = require('path').join(__dirname, '..', '..', 'install', url === '/install.ps1' ? 'install.ps1' : 'install.sh');
      try {
        const body = require('fs').readFileSync(file);
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
        res.end(body);
      } catch { res.writeHead(500); res.end('installer missing\n'); }
      return;
    }
    if (url === '/health' || url === '/') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`mini-poker server OK · ${rooms.size} room(s)\n\nInstall (Mac/Linux):  curl -fsSL https://mini-poker.up.railway.app/install | sh\nInstall (Windows):    irm https://mini-poker.up.railway.app/install.ps1 | iex\nThen type:            mini poker\n`);
      return;
    }
    if (/text\/html/.test(String(req.headers.accept || ''))) { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end(site.notFound()); return; }
    res.writeHead(404); res.end();
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  // one HTTP port: /play/ws is the browser version (web.js), everything else is the game protocol
  let webPlay = null;
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    if (/^\/play\/ws(\?|$)/.test(req.url || '')) { if (webPlay) return webPlay.upgrade(req, socket, head); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  // ws re-emits the http server's errors (e.g. EADDRINUSE for LAN hosting); the
  // listen() promise below reports those, this just keeps them from being fatal
  wss.on('error', () => {});

  function lobbyInfo(room, pid) {
    return {
      code: room.code, started: room.started, isHost: room.hostId === pid,
      hostName: room.table.players.get(room.hostId) ? room.table.players.get(room.hostId).name : '',
      seated: room.table.seatCount(), max: MAX_SEATS,
    };
  }

  // Public tables: always open, anyone can sit down, bots fill the empty seats.
  const PUBLIC_TABLES = {
    OPEN: { name: 'Beginner Table', smallBlind: 5, startingChips: 1000, blurb: 'Small blinds, friendly bots' },
    MIDS: { name: 'Main Event', smallBlind: 25, startingChips: 5000, blurb: 'The busiest table' },
    HIGH: { name: 'High Rollers', smallBlind: 250, startingChips: 50000, blurb: 'Big stacks, big pots' },
  };
  function publicRoom(code = 'OPEN') {
    const def = PUBLIC_TABLES[code] || PUBLIC_TABLES.OPEN;
    let r = rooms.get(code);
    if (!r) {
      r = createRoom({ smallBlind: def.smallBlind, startingChips: def.startingChips }, code);
      r.isPublic = true; r.started = true; r.name = def.name;
      for (let i = 0; i < 4; i++) r.table.addBot();
      r.table.setChat('Dealer', `Welcome to the ${def.name}! Anyone online can sit down.`);
      r.table.start();
    }
    return r;
  }
  // the lobby list: public tables, player-made listed tables and public blackjack
  function tableList() {
    const out = [];
    const humansOf = r => r.kind === 'bj' ? r.table.seats.filter(Boolean).filter(x => !x.bot).map(x => x.name) : r.table.humans().map(p => p.name);
    for (const [code, def] of Object.entries(PUBLIC_TABLES)) {
      const r = rooms.get(code), names = r && r.sockets.size ? humansOf(r) : [];
      out.push({ code, kind: 'poker', name: def.name, blurb: def.blurb, sb: def.smallBlind, bb: def.smallBlind * 2, chips: def.startingChips, players: r ? r.sockets.size : 0, names: names.slice(0, 4), seats: r ? r.table.seatCount() : 4, max: MAX_SEATS, fixed: true });
    }
    const bj = rooms.get(BJ_PUBLIC);
    out.push({ code: BJ_PUBLIC, kind: 'bj', name: 'Blackjack Pit', blurb: 'Public blackjack, 5 seats', sb: 0, bb: 0, chips: 5000, players: bj ? bj.sockets.size : 0, names: bj ? humansOf(bj).slice(0, 4) : [], seats: bj ? bj.table.seats.filter(Boolean).length : 0, max: 5, fixed: true });
    for (const r of rooms.values()) {
      if (!r.listed || r.sockets.size === 0) continue;
      out.push({ code: r.code, kind: 'poker', name: r.name || 'Open table', blurb: r.started ? 'Playing now' : 'Waiting for players', sb: r.table.opts.smallBlind, bb: r.table.opts.bigBlind, chips: r.startingChips || 0, players: r.sockets.size, names: humansOf(r).slice(0, 4), seats: r.table.seatCount(), max: MAX_SEATS, fixed: false });
    }
    return out;
  }
  // keep 4+ players at the public table: bots step in and out around the humans
  function balancePublic(r) {
    if (!r || !r.isPublic) return;
    const t = r.table;
    const humans = t.humans().length;
    while (t.seatCount() < Math.max(4, humans + 1) && t.seatCount() < MAX_SEATS) { if (!t.addBot()) break; }
    r.table.paused = r.sockets.size === 0; // nobody watching: don't burn CPU
    t._kick();
  }

  function createRoom(settings, fixedCode) {
    if (!settings || typeof settings !== 'object') settings = {};
    const code = fixedCode || makeCode(rooms);
    const sb = Math.max(1, Math.min(1000, num(settings.smallBlind, 10)));
    const table = new Table({
      smallBlind: sb, bigBlind: sb * 2,
      startingChips: Math.max(sb * 20, Math.min(1e6, num(settings.startingChips, 2000))),
      actionTimeout: 30000, nextHandDelay: 4500, autoRefillBots: false, revealFolded: false,
    });
    const room = { code, table, started: false, hostId: null, sockets: new Map(), tokens: new Map(), dropTimers: new Map(), emptySince: null };
    rooms.set(code, room);
    log('room created', code);
    return room;
  }

  function sendTo(room, pid, msg) {
    const ws = room.sockets.get(pid);
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function attachSend(room, pid) {
    const p = room.table.players.get(pid);
    if (p) p.send = view => sendTo(room, pid, { t: 'view', view, lobby: lobbyInfo(room, pid) });
  }

  function pickNewHost(room) {
    const next = [...room.sockets.keys()].find(id => room.table.players.has(id));
    room.hostId = next || null;
    if (next) room.table.setChat('Dealer', `${room.table.players.get(next).name} is now the host`);
  }

  const BJ_PUBLIC = 'BJ21';
  function bjRoom(code) {
    const room = { code, kind: 'bj', sockets: new Map(), emptySince: null };
    room.table = new BJTable(() => {
      for (const [id, s] of room.sockets) if (s.readyState === 1) s.send(JSON.stringify({ t: 'view', view: room.table.viewFor(id), lobby: { code: room.code, started: true, kind: 'bj', public: room.code === BJ_PUBLIC } }));
    });
    rooms.set(code, room);
    log('blackjack room created', code);
    return room;
  }

  const badCodes = new Limiter(12, 10 * 60000); // wrong room codes per IP per 10 minutes
  const conns = new Map(); // open sockets per IP
  wss.on('connection', (ws, req) => {
    const ip = clientIp(req);
    if ((conns.get(ip) || 0) >= 24) { try { ws.close(1013, 'too many connections'); } catch {} return; }
    conns.set(ip, (conns.get(ip) || 0) + 1);
    ws.on('close', () => { const n = (conns.get(ip) || 1) - 1; if (n > 0) conns.set(ip, n); else conns.delete(ip); });
    // flood control: a token bucket of 30 messages, refilled at 15/s; chat at most every 0.6s
    let tokens = 30, lastFill = Date.now(), lastChat = 0;
    const allow = () => { const now = Date.now(); tokens = Math.min(30, tokens + (now - lastFill) * 0.015); lastFill = now; if (tokens < 1) return false; tokens--; return true; };
    const chatOk = () => { const now = Date.now(); if (now - lastChat < 600) return false; lastChat = now; return true; };
    // a wrong code costs a strike; too many and that address can't look up private codes for a while
    const lookup = code => {
      if (badCodes.blocked(ip)) return { blocked: true };
      const r = rooms.get(code);
      if (!r) badCodes.hit(ip);
      return { r };
    };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    // without a listener, a bad frame or an oversized message (> maxPayload) is
    // thrown as an uncaught error and takes every room down with it
    ws.on('error', () => {});
    let room = null, pid = null;
    const err = msg => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'error', msg })); };

    ws.on('message', raw => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (!allow()) return;
      if (m.t === 'chat' && !chatOk()) return;
      // one client's bad message must never crash the server for everybody
      try { onMessage(m); } catch (e) { log('message error:', e && e.stack || e); }
    });

    function onMessage(m) {
      if (m.t === 'hello' && m.game === 'bj') {
        if (room) return;
        const want = m.room ? roomCode(m.room) : null;
        let r = null;
        if (want === BJ_PUBLIC) r = rooms.get(BJ_PUBLIC) || bjRoom(BJ_PUBLIC);
        else if (want) { const q = lookup(want); if (q.blocked) return err('Too many wrong table codes. Wait a few minutes and try again.'); r = q.r; }
        if (want && !r) return err(`Table ${want} not found`);
        if (r && r.kind !== 'bj') return err(`${want} is a poker table, not blackjack`);
        if (!r) { if (rooms.size >= MAX_ROOMS) return err('The server is full right now. Try a public table.'); r = bjRoom(makeCode(rooms)); }
        let nm = cleanName(m.name);
        const taken = new Set(r.table.seats.filter(Boolean).map(s => s.name.toLowerCase()));
        for (let k = 2; taken.has(nm.toLowerCase()); k++) nm = `${cleanName(m.name).slice(0, 12)}${k}`;
        pid = 'bj' + crypto.randomBytes(5).toString('hex');
        room = r;
        room.sockets.set(pid, ws);
        if (room.table.join(pid, nm) < 0) { room.sockets.delete(pid); room = null; return err('That blackjack table is full (5 players)'); }
        room.emptySince = null;
        ws.send(JSON.stringify({ t: 'joined', code: room.code, token: null, protocol: PROTOCOL }));
        room.table.changed();
        log(`${room.code}: ${nm} joined blackjack (${room.sockets.size} online)`);
        return;
      }
      if (room && room.kind === 'bj') {
        const t = room.table;
        if (m.t === 'bj_bet') t.bet(pid, m.amount);
        else if (m.t === 'bj_sitout') t.sitOut(pid);
        else if (m.t === 'bj_act') t.act(pid, String(m.move || '').toUpperCase());
        else if (m.t === 'rebuy') t.rebuy(pid);
        else if (m.t === 'chat') { const text = cleanChat(m.text); const s = t.seats[t.seatOf(pid)]; if (text && s) { t.say(`${s.name}: ${text}`); t.changed(); } }
        return;
      }

      if (m.t === 'hello') {
        if (room) return;
        const name = cleanName(m.name);
        let r;
        if (m.room && PUBLIC_TABLES[roomCode(m.room)]) r = publicRoom(roomCode(m.room));
        else if (m.room) {
          const want = roomCode(m.room);
          const q = lookup(want);
          if (q.blocked) return err('Too many wrong room codes. Wait a few minutes and try again.');
          r = q.r;
          if (!r) return err(`Room ${want} not found`);
          if (r.kind === 'bj') return err(`${want} is a blackjack table, not poker`);
        } else {
          if (rooms.size >= MAX_ROOMS) return err('The server is full right now. Try a public table.');
          r = createRoom(m.settings);
          // a player-made table can be listed in the public lobby
          if (m.settings && m.settings.listed) { r.listed = true; r.name = `${name}'s table`.slice(0, 24); r.startingChips = Math.max(1, num(m.settings.startingChips, 2000)); }
        }
        // reconnect with token
        if (m.token && r.tokens.has(m.token) && r.table.players.has(r.tokens.get(m.token))) {
          pid = r.tokens.get(m.token);
          const old = r.sockets.get(pid);
          if (old && old !== ws) { try { old.close(); } catch {} }
          clearTimeout(r.dropTimers.get(pid)); r.dropTimers.delete(pid);
        } else {
          if (r.table.seatCount() >= MAX_SEATS) {
            // make room by removing a bot
            const b = [...r.table.players.values()].find(p => p.isBot);
            if (b) r.table.remove(b.id); else return err('Room is full (6 players)');
          }
          let nm = name;
          const names = new Set([...r.table.players.values()].map(p => p.name.toLowerCase()));
          for (let k = 2; names.has(nm.toLowerCase()); k++) nm = `${name.slice(0, 12)}${k}`;
          pid = r.table.addHuman(nm, null);
          if (!pid) return err('Could not take a seat');
        }
        room = r;
        room.sockets.set(pid, ws);
        if (room.isPublic) { room.hostId = null; balancePublic(room); }
        room.emptySince = null;
        const token = m.token && room.tokens.get(m.token) === pid ? m.token : crypto.randomBytes(12).toString('hex');
        room.tokens.set(token, pid);
        if (!room.isPublic && (!room.hostId || !room.table.players.has(room.hostId))) room.hostId = pid;
        attachSend(room, pid);
        ws.send(JSON.stringify({ t: 'joined', code: room.code, token, protocol: PROTOCOL }));
        room.table.setDisconnected(pid, false);
        room.table.broadcast();
        log(`${room.code}: ${room.table.players.get(pid).name} joined (${room.sockets.size} online)`);
        return;
      }
      if (!room || !room.table.players.has(pid)) return;
      const t = room.table;
      const isHost = room.hostId === pid;
      switch (m.t) {
        case 'act': {
          const res = t.act(pid, m.action || {});
          if (!res.ok) err(res.error);
          break;
        }
        case 'chat': {
          const text = cleanChat(m.text);
          if (text) t.setChat(t.players.get(pid).name, text);
          break;
        }
        case 'start':
          if (!isHost) return err('Only the host can start');
          if (room.started) return;
          if (t.seatCount() < 2) return err('Need at least 2 players (press B to add a bot)');
          room.started = true;
          t.setChat('Dealer', 'Shuffle up and deal!');
          t.start();
          break;
        case 'addBot':
          if (!isHost) return err('Only the host can add bots');
          if (t.seatCount() >= MAX_SEATS) return err('Table is full');
          t.addBot(); t._kick();
          break;
        case 'removeBot':
          if (!isHost) return;
          t.removeBot();
          break;
        case 'rebuy':
          t.rebuy(pid);
          break;
        case 'ping':
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'pong', at: Number(m.at) || 0 }));
          break;
      }
    }

    ws.on('close', () => {
      if (room && room.kind === 'bj') {
        room.sockets.delete(pid);
        room.table.leave(pid);
        if (room.sockets.size === 0) { if (room.code === 'BJ21') room.emptySince = null; else room.emptySince = Date.now(); }
        return;
      }
      if (!room || !pid) return;
      if (room.sockets.get(pid) !== ws) return; // replaced by a reconnect
      room.sockets.delete(pid);
      const p = room.table.players.get(pid);
      if (p) log(`${room.code}: ${p.name} disconnected`);
      room.table.setDisconnected(pid, true);
      const r = room, id = pid;
      r.dropTimers.set(id, setTimeout(() => {
        r.dropTimers.delete(id);
        if (!r.sockets.has(id) && r.table.players.has(id)) {
          r.table.setChat('Dealer', `${r.table.players.get(id).name} left the table`);
          r.table.remove(id);
        }
        // forget their reconnect tokens (the public room lives forever, so these would pile up)
        if (!r.table.players.has(id)) for (const [tok, p] of r.tokens) if (p === id) r.tokens.delete(tok);
      }, r.started ? 90000 : 15000));
      if (r.hostId === id) pickNewHost(r);
      if (r.sockets.size === 0) r.emptySince = Date.now();
      if (r.isPublic) setTimeout(() => balancePublic(r), 100);
    });
  });

  const sweeper = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false; ws.ping();
    }
    for (const [code, r] of rooms) {
      if (!r.isPublic && r.sockets.size === 0 && r.emptySince && Date.now() - r.emptySince > 5 * 60000) {
        r.table.stop(); rooms.delete(code); log('room closed', code);
      }
    }
  }, 25000);

  return new Promise((resolve, reject) => {
    server.once('error', e => { clearInterval(sweeper); reject(e); }); // e.g. LAN port busy: don't leave the sweeper running
    server.listen(port, host, () => {
      log(`mini-poker server listening on ${host}:${server.address().port}`);
      resolve({ server, wss, rooms, port: server.address().port, setWebPlay: w => { webPlay = w; }, close: () => {
        clearInterval(sweeper);
        for (const r of rooms.values()) { r.table.stop(); if (r.dropTimers) for (const t of r.dropTimers.values()) clearTimeout(t); }
        // wss.close() leaves open sockets alone: drop them so LAN guests notice the host left
        for (const c of wss.clients) c.terminate();
        wss.close(); server.close();
      } });
    });
  });
}

module.exports = { startServer, PROTOCOL };
