'use strict';
// Global leaderboard: installed games POST their stats; SSH players are read from
// their save folders. Everything lives in the current season's data folder.
const fs = require('fs');
const path = require('path');
const os = require('os');

const CATS = ['bankroll', 'net', 'level', 'biggestPot', 'sngWins', 'casinoBig', 'slotBiggest', 'rating'];
// names are shown in everyone's terminal: plain characters only (no escape codes)
const cleanName = v => String(v || '').replace(/[^\w .'\-]/g, '').trim().slice(0, 14) || 'Player';
const cleanNote = v => String(v || 'From the house').replace(/[^\w .,'!?$&()+\-]/g, '').trim().slice(0, 60) || 'From the house';
// play styles the Academy can give you (anything else is dropped)
const STYLES = ['Rock', 'Calling Station', 'Maniac', 'Tight-Passive', 'Loose-Passive', 'TAG', 'LAG'];
const rankName = l => require('../profile').rankFor(l || 1).name;
const PUBLIC = ({ name, bankroll, net, level, prestige, biggestPot, sngWins, casinoBig, slotBiggest, hands, src, rating, streak, prov, style }) => ({ name, bankroll, net: net || 0, level, rank: rankName(level), prestige: prestige || 0, biggestPot, sngWins, casinoBig, slotBiggest, hands, src, rating: rating || 0, streak: streak || 0, prov: !!prov, style: STYLES.includes(style) ? style : '' });
// lifetime winnings across poker, blackjack and every casino game (can be negative)
const netOf = s => Object.keys(s || {}).reduce((a, k) => a + (/Net$/.test(k) || k === 'netWon' ? Number(s[k]) || 0 : 0), 0);
const NEW_IDS_PER_IP = 6; // fresh leaderboard entries one address may create per day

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
    this.newIds = new Map(); // ip -> { n, at }
    // chips sent by the house to a player (claimed by their game, once each, by gift id)
    this.giftFile = path.join(this.dir, 'gifts.json');
    this.gifts = Object.create(null);
    try { Object.assign(this.gifts, JSON.parse(fs.readFileSync(this.giftFile, 'utf8'))); } catch {}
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
    const prev = this.scores[id];
    if (this.last.size > 10000) for (const [k, t] of this.last) if (now - t >= 10000) this.last.delete(k);
    this.last.set(id, now);
    const n = v => Math.max(0, Math.min(1e15, Math.floor(Number(v) || 0)));
    const signed = v => Math.max(-1e15, Math.min(1e15, Math.floor(Number(v) || 0)));
    const { levelFor, PRESTIGE_MAX } = require('../profile');
    // sanity checks: values a real game can't produce are rejected outright, and
    // the level is worked out here from XP instead of trusting the number sent
    const xp = n(body.xp), bankroll = n(body.bankroll);
    if (n(body.biggestPot) > 1e15 || n(body.casinoBig) > 1e15 || bankroll > 1e15) return false;
    // a bankroll can't jump from nothing to a fortune between two saves a few seconds apart
    if (prev && bankroll > Math.max(prev.bankroll * 60, prev.bankroll + 5e6) && now - prev.at < 60000) return false;
    if (!prev) { // limit how many brand-new players one address can invent
      const e = this.newIds.get(ip);
      if (e && now - e.at < 864e5 && e.n >= NEW_IDS_PER_IP) return false;
      if (this.newIds.size > 20000) this.newIds.clear();
      if (!e || now - e.at >= 864e5) this.newIds.set(ip, { n: 1, at: now }); else e.n++;
    }
    this.scores[id] = {
      name: cleanName(body.name),
      bankroll, net: signed(body.net), level: Math.min(1000, levelFor(xp)), xp, prestige: Math.min(PRESTIGE_MAX, n(body.prestige)), biggestPot: n(body.biggestPot),
      sngWins: n(body.sngWins), slotBiggest: n(body.slotBiggest), casinoBig: Math.max(n(body.casinoBig), n(body.slotBiggest)), hands: n(body.hands), rating: Math.min(3000, n(body.rating)), streak: Math.min(3650, n(body.streak)), prov: !!body.prov, style: STYLES.includes(body.style) ? body.style : '', at: now, src: 'install', id,
    };
    this.cache = null;
    if (!this._saveTimer) this._saveTimer = setTimeout(() => { this._saveTimer = null; this.save(); }, 2000);
    return true;
  }
  // Take one leaderboard entry off by its exact id (installs only: SSH players are their save folders)
  remove(id) {
    const r = this.scores[String(id || '')];
    if (!r) return { ok: false, error: 'no such id' };
    delete this.scores[r.id || id]; delete this.gifts[r.id || id]; this.cache = null; this.save();
    return { ok: true, name: r.name, id };
  }
  giftsFor(id) { return (this.gifts[id] || []).slice(-50); }
  // Send chips to a player, found by leaderboard id or exact display name.
  // extra.spins / extra.superSpins send lucky-wheel and super-wheel spins (chips can then be 0).
  addGift(target, amount, note, extra = {}) {
    amount = Math.floor(Number(amount) || 0);
    const spins = Math.floor(Number(extra.spins) || 0), superSpins = Math.floor(Number(extra.superSpins) || 0), megaSpins = Math.floor(Number(extra.megaSpins) || 0);
    const cap = extra.scratch ? 1e7 : 1e6; // a scratcher ticket from the house can hold up to $10M
    if (amount < 0 || amount > cap) return { ok: false, error: `amount must be 0 to ${cap.toLocaleString('en-US')}` };
    if (extra.scratch && !amount) return { ok: false, error: 'a scratcher needs chips on it' };
    if (spins < 0 || spins > 1000 || superSpins < 0 || superSpins > 1000 || megaSpins < 0 || megaSpins > 1000) return { ok: false, error: 'spins must be 0 to 1,000' };
    if (!amount && !spins && !superSpins && !megaSpins) return { ok: false, error: 'send some chips or spins' };
    const want = String(target || '').trim().toLowerCase();
    const rows = this.all().filter(r => r.id === target || r.name.toLowerCase() === want);
    if (rows.length !== 1) return { ok: false, error: rows.length ? `${rows.length} players are called that: use their id` : 'no such player', matches: rows.map(r => ({ id: r.id, name: r.name, bankroll: r.bankroll })) };
    const r = rows[0], gift = { id: 'srv-' + Date.now().toString(36) + require('crypto').randomBytes(3).toString('hex'), amount, note: cleanNote(note) };
    if (spins) gift.spins = spins;
    if (superSpins) gift.superSpins = superSpins;
    if (megaSpins) gift.megaSpins = megaSpins;
    if (extra.big) gift.big = true; // shown as a full-screen splash instead of a small toast
    if (extra.scratch) gift.scratch = true; // arrives as a scratch ticket the player scratches open
    if (r.src === 'ssh') { // SSH players' games read gifts.json from their own save folder
      const f = path.join(this.dir, 'players', r.id.replace(/^ssh-/, ''), '.mini-poker', 'gifts.json');
      let list = []; try { list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
      if (!Array.isArray(list)) list = [];
      list.push(gift); fs.writeFileSync(f, JSON.stringify(list, null, 2));
    } else {
      (this.gifts[r.id] = this.gifts[r.id] || []).push(gift);
      try { fs.mkdirSync(this.dir, { recursive: true }); const t = this.giftFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.gifts)); fs.renameSync(t, this.giftFile); } catch (e) { return { ok: false, error: 'could not save' }; }
    }
    return { ok: true, name: r.name, id: r.id, amount, spins, superSpins, megaSpins, gift: gift.id };
  }
  // SSH players' saves on this server
  sshRows() {
    const dir = path.join(this.dir, 'players'), rows = [];
    let ids = [];
    try { ids = fs.readdirSync(dir); } catch { return rows; }
    const { levelFor, UNLOCKS, PRESTIGE_MAX } = require('../profile');
    for (const id of ids) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(dir, id, '.mini-poker', 'profile.json'), 'utf8'));
        let name = id.replace(/^acct-/, '');
        try { name = JSON.parse(fs.readFileSync(path.join(dir, id, '.mini-poker', 'settings.json'), 'utf8')).name || name; } catch {}
        name = cleanName(name);
        const s = p.stats || {};
        const lv = levelFor(p.xp || 0), ach = p.achievements || {};
        let rating = 0, streak = 0, prov = false;
        try { const a = JSON.parse(fs.readFileSync(path.join(dir, id, '.mini-poker', 'academy.json'), 'utf8')); if (a.rated >= 5) rating = Math.round(a.rating) || 0; streak = a.streak || 0; prov = (a.rd || 350) > 110; } catch {}
        const pres = Math.min(PRESTIGE_MAX, Math.max(0, Math.floor(Number(p.prestige) || 0))), best = Math.max(lv, Number(p.peakLevel) || 0);
        const unlocks = UNLOCKS.filter(u => !u.supporter && (u.ach ? ach[u.ach] : best >= u.level)).map(u => u.kind + ':' + u.key);
        rows.push({ unlocks, id: 'ssh-' + id, name, net: netOf(s), casinoBig: Math.max(s.casinoBiggest || 0, s.bjBiggestWin || 0, s.slotBiggest || 0), bankroll: (p.bankroll || 0) + (p.inPlay || 0), level: levelFor(p.xp || 0), prestige: pres, xp: p.xp || 0, biggestPot: s.biggestPot || 0, sngWins: s.sngWins || 0, slotBiggest: s.slotBiggest || 0, hands: (s.hands || 0) + (s.bjHands || 0), rating, streak, prov, src: 'ssh' });
      } catch {}
    }
    return rows;
  }
  all() {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.rows;
    const rows = [...Object.values(this.scores), ...this.sshRows()];
    const sorted = {};
    for (const c of CATS) sorted[c] = rows.filter(r => r[c] > 0 || c === 'bankroll' || (c === 'net' && (r.hands || r.net))).sort((a, b) => (c === 'level' ? (b.prestige || 0) - (a.prestige || 0) : 0) || (b[c] || 0) - (a[c] || 0) || (b.xp || 0) - (a.xp || 0)); // prestige outranks level
    this.cache = { at: Date.now(), rows, sorted };
    return rows;
  }
  // Top rows per board. With `me` (a player id) each board marks that player and
  // includes their rank even when they are outside the top `limit`.
  // decorate(row) adds extra public fields (player card, public id) to each listed row
  top(limit = 50, me = '', decorate = () => null) {
    const rows = this.all(), sorted = this.cache.sorted, data = { players: rows.length, me: {} };
    for (const c of CATS) {
      data[c] = sorted[c].slice(0, limit).map(r => Object.assign(PUBLIC(r), me && r.id === me ? { you: true } : {}, r === sorted.bankroll[0] ? { king: true } : {}, decorate(r) || {}));
      if (me) {
        const i = sorted[c].findIndex(r => r.id === me);
        // your rival: the player one place above you, so you know who to catch
        if (i >= 0) data.me[c] = Object.assign({ rank: i + 1, row: PUBLIC(sorted[c][i]) }, i > 0 ? { ahead: { name: sorted[c][i - 1].name, value: sorted[c][i - 1][c] || 0 } } : {});
      }
    }
    return data;
  }
  // Crews: players who share a tag (from their player card) ranked by their chips together.
  // tagOf(row) → { tag, tagColor } or null. Returns { crews, myTag, myCrew: { rank, crew } }.
  crews(tagOf, me = '', limit = 50) {
    const groups = new Map();
    let myTag = '';
    for (const r of this.all()) {
      const t = tagOf(r), tag = t && t.tag;
      if (!tag) continue;
      if (me && r.id === me) myTag = tag;
      let g = groups.get(tag);
      if (!g) groups.set(tag, g = { tag, tagColor: t.tagColor, private: !!t.private, members: 0, bankroll: 0, levels: 0, sngWins: 0, captain: null });
      g.members++; g.bankroll += r.bankroll || 0; g.levels += r.level || 0; g.sngWins += r.sngWins || 0;
      if (!g.captain || (r.bankroll || 0) > g.captain.bankroll) g.captain = { name: r.name, bankroll: r.bankroll || 0 };
    }
    const list = [...groups.values()].sort((a, b) => b.bankroll - a.bankroll || b.members - a.members)
      .map(g => ({ tag: g.tag, tagColor: g.tagColor, private: g.private || undefined, members: g.members, bankroll: g.bankroll, avgLevel: Math.round(g.levels / g.members), sngWins: g.sngWins, captain: g.captain.name, you: !!myTag && g.tag === myTag || undefined }));
    const i = myTag ? list.findIndex(g => g.tag === myTag) : -1;
    return { crews: list.slice(0, limit), myTag, myCrew: i >= 0 ? { rank: i + 1, crew: list[i] } : null };
  }
}

module.exports = { Leaderboard, CATS, netOf };
