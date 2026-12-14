'use strict';
// Play in the browser: the /play page runs xterm.js and talks to /play/ws. Each
// connection runs the real game (same child process as SSH, same accounts and
// saves), so the browser version is the full game, not a copy.
//
// Browser → server: JSON text frames { i: "keys" } or { r: [cols, rows] }.
// Server → browser: binary frames of terminal output. The game sends sound cues as
// a private OSC escape (\x1b]7771;sfx;name;vol\x07) that the page turns into audio.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { WebSocketServer } = require('ws');
const sound = require('../sound');

const MAX_PER_IP = 3;
// every browser game is a real game process: cap them so nobody can exhaust the server
const MAX_TOTAL = Number(process.env.WEB_MAX_GAMES) || 40;
// the proxy in front (Railway) sets X-Real-IP itself; never trust the client's own X-Forwarded-For first entry
function ipOf(req) {
  const h = req.headers || {};
  if (h['x-real-ip']) return String(h['x-real-ip']).trim().slice(0, 64);
  if (h['x-forwarded-for']) return String(h['x-forwarded-for']).split(',').pop().trim().slice(0, 64);
  return (req.socket && req.socket.remoteAddress) || '?';
}

function attachWeb(host, log = console.log) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const perIp = new Map();
  wss.on('connection', (ws, req) => {
    const ip = ipOf(req);
    let total = 0; for (const n of perIp.values()) total += n;
    if (total >= MAX_TOTAL) { ws.send(Buffer.from('\r\n  The web tables are full right now. Try again in a minute, or install the game: it plays offline.\r\n')); return ws.close(); }
    if ((perIp.get(ip) || 0) >= MAX_PER_IP) { ws.send(Buffer.from('\r\n  Too many games open from your connection. Close a tab and refresh.\r\n')); return ws.close(); }
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    const q = new URL(req.url, 'http://x').searchParams;
    const token = /^[a-f0-9]{32}$/.test(q.get('t') || '') ? q.get('t') : null;
    const cols = Math.max(40, Math.min(300, Number(q.get('cols')) || 120)), rows = Math.max(15, Math.min(120, Number(q.get('rows')) || 36));
    const pty = { cols, rows, term: 'xterm-256color' };
    let child = null;
    const stream = new EventEmitter();
    stream.write = d => { if (ws.readyState === 1) ws.send(typeof d === 'string' ? Buffer.from(d) : d); return true; };
    stream.exit = () => {};
    stream.end = () => { try { ws.close(); } catch {} };
    // flood control: a burst of 120 messages, refilled at 60/s (fast typing and key repeat fit easily)
    let budget = 120, last = Date.now();
    ws.on('message', (m, isBinary) => {
      if (isBinary) return;
      const now = Date.now(); budget = Math.min(120, budget + (now - last) * 0.06); last = now;
      if (budget < 1) return; budget--;
      let msg; try { msg = JSON.parse(String(m)); } catch { return; }
      if (typeof msg.i === 'string') stream.emit('data', msg.i.slice(0, 4096));
      else if (Array.isArray(msg.r)) {
        pty.cols = Math.max(40, Math.min(300, msg.r[0] | 0)); pty.rows = Math.max(15, Math.min(120, msg.r[1] | 0));
        if (child && child.connected) child.send({ t: 'resize', cols: pty.cols, rows: pty.rows });
      }
    });
    ws.on('close', () => { stream.mpClosed = true; perIp.set(ip, Math.max(0, (perIp.get(ip) || 1) - 1)); stream.emit('close'); });
    ws.on('error', () => {});
    // the browser keeps a random token so it's remembered like an SSH key
    const keyId = token ? 'web-' + crypto.createHash('sha256').update(token).digest('hex').slice(0, 16) : null;
    host.launch(stream, { ip, keyId, user: '', pty, args: [], web: true, onChild: c => { child = c; } });
  });
  return {
    upgrade(req, socket, head) { wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req)); },
    saves: cloudSaves(host),
  };
}

// ── cloud saves: one save for the terminal game and the web version ──
// The terminal game links to a web account once with username + PIN and gets a random
// sync token (only its hash is kept here). After that it pulls the web save when it is
// newer and pushes its own when it is newer. Only these files are ever written.
const SAVE_FILES = ['profile.json', 'academy.json', 'settings.json'];
const MAX_FILE = 256 * 1024;
// uploaded saves feed the leaderboard: refuse numbers no real game can reach
function plausible(p) {
  const ok = (v, max) => v == null || (typeof v === 'number' && Number.isFinite(v) && v >= -max && v <= max);
  if (!ok(p.bankroll, 1e12) || !ok(p.inPlay, 1e12) || !ok(p.xp, 1e10)) return false;
  const s = p.stats && typeof p.stats === 'object' ? p.stats : {};
  return Object.values(s).every(v => typeof v !== 'number' || (Number.isFinite(v) && Math.abs(v) <= 1e13));
}
function cloudSaves(host) {
  const { accounts, dataDir } = host;
  const { slug, validUsername, validPin } = require('./accounts');
  const dirOf = name => path.join(dataDir, 'players', accounts.homeId(name), '.mini-poker');
  const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
  const mtimeOf = name => { try { return fs.statSync(path.join(dirOf(name), 'profile.json')).mtimeMs; } catch { return 0; } };
  const tokenOk = (name, token) => {
    const a = accounts.exists(name) && accounts.data[slug(name)];
    if (!a || !Array.isArray(a.sync) || !/^[a-f0-9]{64}$/.test(String(token || ''))) return false;
    const h = Buffer.from(sha(token), 'hex');
    return a.sync.some(x => { const w = Buffer.from(String(x), 'hex'); return w.length === h.length && crypto.timingSafeEqual(w, h); });
  };
  const read = name => { const out = {}; for (const f of SAVE_FILES) try { out[f] = fs.readFileSync(path.join(dirOf(name), f), 'utf8'); } catch {} return out; };
  return {
    // POST { user, pin, create } → { ok, token, user, mtime }
    async link(b, ip) {
      const user = String(b.user || ''), pin = String(b.pin || '');
      const bad = validUsername(user) || validPin(pin);
      if (bad) return [400, { ok: false, error: bad }];
      if (accounts.locked(user) || accounts.ipLocked(ip)) return [429, { ok: false, error: 'Too many wrong PINs. Try again later.' }];
      if (!accounts.exists(user)) {
        if (!b.create) return [404, { ok: false, error: 'No web account with that name yet', missing: true }];
        if (!(await accounts.register(user, pin))) return [409, { ok: false, error: 'That name was just taken' }];
      } else if (!(await accounts.verify(user, pin))) { accounts.fail(user); accounts.ipFail(ip); return [403, { ok: false, error: 'Wrong PIN' }]; }
      accounts.clearFails(user);
      const token = crypto.randomBytes(32).toString('hex'), a = accounts.data[slug(user)];
      a.sync = [sha(token), ...(Array.isArray(a.sync) ? a.sync : [])].slice(0, 5);
      accounts._save();
      return [200, { ok: true, token, user: accounts.display(user), mtime: mtimeOf(user) }];
    },
    // POST { user, token } → { ok, files, mtime }
    pull(b, ip) {
      if (!tokenOk(b.user, b.token)) { accounts.ipFail(ip); return [403, { ok: false, error: 'This computer is no longer linked' }]; }
      return [200, { ok: true, files: read(b.user), mtime: mtimeOf(b.user) }];
    },
    // POST { user, token, files } → { ok, mtime }
    push(b, ip) {
      if (!tokenOk(b.user, b.token)) { accounts.ipFail(ip); return [403, { ok: false, error: 'This computer is no longer linked' }]; }
      if (host.active && host.active.has(slug(b.user))) return [409, { ok: false, error: 'You are playing on the web right now', busy: true }];
      const files = b.files && typeof b.files === 'object' ? b.files : {};
      const dir = dirOf(b.user);
      fs.mkdirSync(dir, { recursive: true });
      for (const f of SAVE_FILES) {
        const txt = files[f];
        if (typeof txt !== 'string') continue;
        if (txt.length > MAX_FILE) return [413, { ok: false, error: f + ' is too big' }];
        let j; try { j = JSON.parse(txt); } catch { return [400, { ok: false, error: f + ' is not valid' }]; }
        if (!j || typeof j !== 'object' || Array.isArray(j)) return [400, { ok: false, error: f + ' is not valid' }];
        if (f === 'profile.json' && !plausible(j)) return [400, { ok: false, error: 'profile.json has impossible numbers' }];
        if (f === 'profile.json') {
          // Supporter status is bought, never uploaded: keep whatever this server already had
          let had = null; try { had = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).supporter; } catch {}
          if (had) j.supporter = had; else delete j.supporter;
        }
        const tmp = path.join(dir, f + '.sync');
        fs.writeFileSync(tmp, JSON.stringify(j, null, 2));
        fs.renameSync(tmp, path.join(dir, f));
      }
      return [200, { ok: true, mtime: mtimeOf(b.user) }];
    },
  };
}

// ── audio for the browser: the game's own synthesized sounds and music ──
// Music is stored as 44.1 kHz stereo; for the web we serve 22 kHz mono (a quarter of
// the size), converted once and kept in memory.
const audioCache = new Map();
function audio(name) {
  if (!/^[a-z0-9_]+$/.test(name)) return null;
  if (audioCache.has(name)) return audioCache.get(name);
  const { SDIR, startRender } = sound.web;
  const f = path.join(SDIR, name + '.wav');
  let data; try { data = fs.readFileSync(f); } catch { startRender(); return null; }
  if (name.startsWith('music')) data = downmix(data);
  audioCache.set(name, data);
  return data;
}
function downmix(w) {
  const n = (w.length - 44) / 4, m = Math.floor(n / 2), out = Buffer.alloc(44 + m * 2);
  w.copy(out, 0, 0, 44);
  out.writeUInt32LE(36 + m * 2, 4); out.writeUInt16LE(1, 22); out.writeUInt32LE(22050, 24); out.writeUInt32LE(44100, 28); out.writeUInt16LE(2, 32); out.writeUInt32LE(m * 2, 40);
  for (let i = 0; i < m; i++) {
    const a = 44 + i * 8;
    out.writeInt16LE(((w.readInt16LE(a) + w.readInt16LE(a + 2) + w.readInt16LE(a + 4) + w.readInt16LE(a + 6)) / 4) | 0, 44 + i * 2);
  }
  return out;
}

module.exports = { attachWeb, audio, downmix, ipOf, plausible };
