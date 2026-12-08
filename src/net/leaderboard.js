'use strict';
// Global leaderboard: installed games POST their stats; SSH players are read from
// their save folders. Everything lives in the current season's data folder.
const fs = require('fs');
const path = require('path');
const os = require('os');

const CATS = ['bankroll', 'level', 'biggestPot', 'sngWins', 'casinoBig', 'slotBiggest'];
// names are shown in everyone's terminal: plain characters only (no escape codes)
const cleanName = v => String(v || '').replace(/[^\w .'\-]/g, '').trim().slice(0, 14) || 'Player';
const PUBLIC = ({ name, bankroll, level, biggestPot, sngWins, casinoBig, slotBiggest, hands, src }) => ({ name, bankroll, level, biggestPot, sngWins, casinoBig, slotBiggest, hands, src });

class Leaderboard {
  constructor() {
    const base = process.env.DATA_DIR || path.join(os.homedir(), '.mini-poker-server');
    const season = String(process.env.SEASON || '1').replace(/[^\w-]/g, '') || '1';
    this.dir = path.join(base, `season-${season}`);
    this.file = path.join(this.dir, 'scores.json');
    // null prototype: a submitted id like "__proto__" must stay an ordinary key
    this.scores = Object.create(null);
    try { Object.assign(this.scores, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch {}
    this.last = new Map();
    this.cache = null;
  }
  save() {
    try { fs.mkdirSync(this.dir, { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.scores)); fs.renameSync(t, this.file); } catch {}
  }
  submit(body, ip) {
    if (!body || typeof body !== 'object') return false;
    const id = String(body.id || '').replace(/[^\w-]/g, '').slice(0, 32);
    if (id.length < 8 || id.startsWith('ssh-')) return false;
    const now = Date.now();
    if (now - (this.last.get(id) || 0) < 10000) return false; // rate limit per player
    if (this.last.size > 10000) for (const [k, t] of this.last) if (now - t >= 10000) this.last.delete(k);
    this.last.set(id, now);
    const n = v => Math.max(0, Math.min(1e12, Math.floor(Number(v) || 0)));
    this.scores[id] = {
      name: cleanName(body.name),
      bankroll: n(body.bankroll), level: Math.min(999, n(body.level)), xp: n(body.xp), biggestPot: n(body.biggestPot),
      sngWins: n(body.sngWins), slotBiggest: n(body.slotBiggest), casinoBig: Math.max(n(body.casinoBig), n(body.slotBiggest)), hands: n(body.hands), at: now, src: 'install', id,
    };
    this.cache = null;
    if (!this._saveTimer) this._saveTimer = setTimeout(() => { this._saveTimer = null; this.save(); }, 2000);
    return true;
  }
  // SSH players' saves on this server
  sshRows() {
    const dir = path.join(this.dir, 'players'), rows = [];
    let ids = [];
    try { ids = fs.readdirSync(dir); } catch { return rows; }
    const { levelFor } = require('../profile');
    for (const id of ids) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(dir, id, '.mini-poker', 'profile.json'), 'utf8'));
        let name = id.replace(/^acct-/, '');
        try { name = JSON.parse(fs.readFileSync(path.join(dir, id, '.mini-poker', 'settings.json'), 'utf8')).name || name; } catch {}
        name = cleanName(name);
        const s = p.stats || {};
        rows.push({ id: 'ssh-' + id, name, casinoBig: Math.max(s.casinoBiggest || 0, s.bjBiggestWin || 0, s.slotBiggest || 0), bankroll: (p.bankroll || 0) + (p.inPlay || 0), level: levelFor(p.xp || 0), xp: p.xp || 0, biggestPot: s.biggestPot || 0, sngWins: s.sngWins || 0, slotBiggest: s.slotBiggest || 0, hands: (s.hands || 0) + (s.bjHands || 0), src: 'ssh' });
      } catch {}
    }
    return rows;
  }
  all() {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.rows;
    const rows = [...Object.values(this.scores), ...this.sshRows()];
    const sorted = {};
    for (const c of CATS) sorted[c] = rows.filter(r => r[c] > 0 || c === 'bankroll').sort((a, b) => b[c] - a[c] || (b.xp || 0) - (a.xp || 0));
    this.cache = { at: Date.now(), rows, sorted };
    return rows;
  }
  // Top rows per board. With `me` (a player id) each board marks that player and
  // includes their rank even when they are outside the top `limit`.
  top(limit = 50, me = '') {
    const rows = this.all(), sorted = this.cache.sorted, data = { players: rows.length, me: {} };
    for (const c of CATS) {
      data[c] = sorted[c].slice(0, limit).map(r => Object.assign(PUBLIC(r), me && r.id === me ? { you: true } : {}));
      if (me) { const i = sorted[c].findIndex(r => r.id === me); if (i >= 0) data.me[c] = { rank: i + 1, row: PUBLIC(sorted[c][i]) }; }
    }
    return data;
  }
}

module.exports = { Leaderboard, CATS };
