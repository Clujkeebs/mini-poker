'use strict';
// Player cards for the website + leaderboards, and website login.
//
// Login: the game asks the server for a one-time 6-character link code
// (POST /api/link/start with the player's secret id). The player types that code on
// the website, which turns it into a session cookie. Player ids are secret (they're
// what proves you own a save), so the website only ever shows a public id (pid),
// a keyed hash of the real one.
//
// Card: tag, colors, emblem, frame, and a felt + card back taken from the game's own
// cosmetics. You can only use felts/backs you've unlocked in the game (the game
// reports them with each score), and premium frames are for Supporters.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { FELTS, BACKS } = require('../ui/theme');
const { UNLOCKS } = require('../profile');

const EMBLEMS = ['♠', '♥', '♦', '♣', '★', '♛', '♚', '✦', '⚡', '☘', '♞', '☀', '☾', '✿', '⚓', '♜', '☠', '♫', '∞', '7'];
const PREMIUM_EMBLEMS = ['♛', '♚', '☠', '∞', '⚡'];
const FRAMES = { classic: { label: 'Classic rail' }, silver: { label: 'Silver' }, gold: { label: 'Gold foil', premium: true }, holo: { label: 'Holographic', premium: true }, neon: { label: 'Neon', premium: true }, inferno: { label: 'Inferno', premium: true } };
const TAG_COLORS = ['#f2c14e', '#ff6b6b', '#4ade80', '#60a5fa', '#c084fc', '#f472b6', '#22d3ee', '#fb923c', '#e5e7eb', '#a3e635'];
const LINK_TTL = 10 * 60e3, SESSION_TTL = 90 * 864e5;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BAD = /(fuck|shit|cunt|nigg|fag|bitch|rape|nazi|hitler|kkk|porn|dick|cock|pussy|slut|whore|retard)/i;

const DEFAULT_CARD = { tag: '', tagColor: TAG_COLORS[0], felt: 'emerald', back: 'crimson', emblem: '♠', frame: 'classic', motto: '', accent: '#f2c14e' };
const FREE_UNLOCKS = new Set(UNLOCKS.filter(u => u.level === 1).map(u => u.kind + ':' + u.key));

function base() { return process.env.DATA_DIR || path.join(os.homedir(), '.mini-poker-server'); }
function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

class Cards {
  constructor(supporters) {
    this.supporters = supporters;
    this.file = path.join(base(), 'cards.json');
    const d = readJSON(this.file) || {};
    this.cards = Object.assign(Object.create(null), d.cards || {});
    this.unlocks = Object.assign(Object.create(null), d.unlocks || {});
    this.sessions = Object.assign(Object.create(null), d.sessions || {});
    this.crewInfo = Object.assign(Object.create(null), d.crews || {}); // TAG -> { owner, private, code }
    this.secret = d.secret || crypto.randomBytes(24).toString('hex');
    this.links = new Map(); // code -> { id, name, at }
    this.tries = new Map();
    this.pidMap = new Map();
    if (!d.secret) this.save();
  }
  save() {
    if (this._t) return;
    this._t = setTimeout(() => {
      this._t = null;
      try { fs.mkdirSync(base(), { recursive: true }); const f = this.file + '.tmp'; fs.writeFileSync(f, JSON.stringify({ cards: this.cards, unlocks: this.unlocks, sessions: this.sessions, crews: this.crewInfo, secret: this.secret })); fs.renameSync(f, this.file); } catch {}
    }, 500);
  }
  flush() { if (this._t) { clearTimeout(this._t); this._t = null; } try { fs.mkdirSync(base(), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify({ cards: this.cards, unlocks: this.unlocks, sessions: this.sessions, crews: this.crewInfo, secret: this.secret })); } catch {} }

  // public id: stable, unguessable from outside, reveals nothing about the real id
  pid(id) {
    let p = this.pidMap.get(id);
    if (!p) { p = crypto.createHmac('sha256', this.secret).update(String(id)).digest('base64url').slice(0, 10); this.pidMap.set(id, p); }
    return p;
  }

  // ── unlocks reported by the game ──
  // level: worked out by the server from XP. Supporter items are never taken from the
  // game's report (only from a verified purchase), and level unlocks must match the level.
  noteUnlocks(id, list, level = 0) {
    if (!Array.isArray(list)) return;
    const valid = new Set(UNLOCKS.filter(u => !u.supporter && (u.ach || u.wheel || u.level <= level)).map(u => u.kind + ':' + u.key));
    const clean = list.filter(x => typeof x === 'string' && valid.has(x)).slice(0, 200);
    const prev = this.unlocks[id] || [];
    if (clean.length !== prev.length || clean.some((x, i) => x !== prev[i])) { this.unlocks[id] = clean; this.save(); }
  }
  owned(id) {
    const s = new Set(this.unlocks[id] || []);
    for (const u of (this.extraUnlocks ? this.extraUnlocks(id) : [])) s.add(u);
    for (const f of FREE_UNLOCKS) s.add(f);
    if (this.supporters && this.supporters.isSupporter(id)) for (const u of UNLOCKS) if (u.supporter) s.add(u.kind + ':' + u.key);
    return s;
  }

  // ── link codes & sessions ──
  startLink(id, name, local) {
    id = String(id || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (id.length < 8) return { ok: false, error: 'bad id' };
    // SSH players' ids are derived from their usernames, so only their game (which runs
    // on this server and talks to it over loopback) may ask for their link code
    if (id.startsWith('ssh-') && !local) return { ok: false, error: 'SSH players: open the Card Studio from inside the game' };
    for (const [c, l] of this.links) if (Date.now() - l.at > LINK_TTL || l.id === id) this.links.delete(c);
    let code; do { const b = crypto.randomBytes(6); code = Array.from(b, x => ALPHA[x % 32]).join(''); } while (this.links.has(code));
    this.links.set(code, { id, name: String(name || '').slice(0, 14), at: Date.now() });
    return { ok: true, code, expiresIn: LINK_TTL / 1000 };
  }
  login(code, ip) {
    const now = Date.now(), t = this.tries.get(ip);
    if (t && now - t.at < 600e3 && t.n >= 12) return { ok: false, error: 'Too many tries. Wait 10 minutes.' };
    if (!t || now - t.at >= 600e3) this.tries.set(ip, { n: 1, at: now }); else t.n++;
    if (this.tries.size > 20000) this.tries.clear();
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const l = this.links.get(code);
    if (!l || now - l.at > LINK_TTL) return { ok: false, error: 'That code is wrong or expired. Get a new one in the game.' };
    this.links.delete(code);
    const token = crypto.randomBytes(32).toString('base64url');
    this.sessions[hash(token)] = { id: l.id, at: now };
    for (const [k, s] of Object.entries(this.sessions)) if (now - s.at > SESSION_TTL) delete this.sessions[k];
    this.save();
    return { ok: true, token, id: l.id };
  }
  session(token) {
    if (!token) return null;
    const s = this.sessions[hash(token)];
    if (!s || Date.now() - s.at > SESSION_TTL) return null;
    return s.id;
  }
  logout(token) { if (token) { delete this.sessions[hash(token)]; this.save(); } }

  // ── cards ──
  card(id) { return Object.assign({}, DEFAULT_CARD, this.cards[id] || {}); }
  hasCard(id) { return !!this.cards[id]; }
  setCard(id, input) {
    if (!input || typeof input !== 'object') return { ok: false, error: 'bad request' };
    const vip = this.supporters && this.supporters.isSupporter(id);
    const own = this.owned(id);
    const c = this.card(id);
    const tag = String(input.tag || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, vip ? 5 : 4);
    if (tag && (tag.length < 2 || BAD.test(tag))) return { ok: false, error: 'Tags are 2–4 letters/numbers (5 for Supporters) and must be clean' };
    const motto = String(input.motto || '').replace(/[^\w .,'!?&#$%()+\-:/]/g, '').trim().slice(0, 40);
    if (BAD.test(motto)) return { ok: false, error: 'Keep the motto clean, please' };
    if (!TAG_COLORS.includes(input.tagColor)) return { ok: false, error: 'bad tag color' };
    if (!TAG_COLORS.includes(input.accent)) return { ok: false, error: 'bad accent color' };
    if (!FELTS[input.felt] || !own.has('felt:' + input.felt)) return { ok: false, error: "You haven't unlocked that felt yet" };
    if (!BACKS[input.back] || !own.has('back:' + input.back)) return { ok: false, error: "You haven't unlocked that card back yet" };
    if (!EMBLEMS.includes(input.emblem)) return { ok: false, error: 'bad emblem' };
    if (PREMIUM_EMBLEMS.includes(input.emblem) && !vip) return { ok: false, error: 'That emblem is for Supporters' };
    if (!FRAMES[input.frame]) return { ok: false, error: 'bad frame' };
    if (FRAMES[input.frame].premium && !vip) return { ok: false, error: 'That frame is for Supporters' };
    Object.assign(c, { tag, tagColor: input.tagColor, accent: input.accent, felt: input.felt, back: input.back, emblem: input.emblem, frame: input.frame, motto });
    this.cards[id] = c; this.save();
    return { ok: true, card: c };
  }
  // Join, start or leave a crew from inside the game: only the tag (and its color) changes,
  // the rest of the card stays. A crew is everyone wearing the same tag.
  // Every crew needs its invite code to join. Public crews: every member can see and share the code.
  // Private crews: only the captain sees it.
  // The player who starts a crew is its captain; if the captain leaves, any member can take over.
  crewMembers(tag) { let n = 0; for (const k in this.cards) if (this.cards[k].tag === tag) n++; return n; }
  crewOf(tag) { const i = this.crewInfo[tag]; return { private: !!(i && i.private), owner: (i && i.owner) || null }; }
  newCrewCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (const b of crypto.randomBytes(6)) s += A[b % A.length]; return s; }
  // owner actions: action 'private' | 'public' | 'newcode'
  crewSet(id, action) {
    id = String(id || '').replace(/[^\w-]/g, '').slice(0, 40);
    const c = this.cards[id], tag = c && c.tag;
    if (!tag) return { ok: false, error: "You're not in a crew" };
    let i = this.crewInfo[tag];
    const ownerHere = i && i.owner && this.cards[i.owner] && this.cards[i.owner].tag === tag;
    if (ownerHere && i.owner !== id) return { ok: false, error: 'Only the crew captain can change that' };
    i = this.crewInfo[tag] = Object.assign(i || {}, { owner: id });
    if (!i.code) i.code = this.newCrewCode();
    if (action === 'private') i.private = true;
    else if (action === 'public') i.private = false;
    else if (action === 'newcode') i.code = this.newCrewCode();
    else return { ok: false, error: 'bad action' };
    this.save();
    return { ok: true, tag, private: !!i.private, code: i.code, captain: true };
  }
  // what a member sees about their own crew (the code only for the captain)
  crewMine(id) {
    const c = this.cards[id], tag = c && c.tag;
    if (!tag) return null;
    const i = this.crewInfo[tag] || (this.crewInfo[tag] = {}), captain = i.owner === id;
    if (!i.code) { i.code = this.newCrewCode(); this.save(); } // crews from before codes get one
    return { tag, private: !!i.private, captain, code: captain || !i.private ? i.code : undefined };
  }
  setTag(id, tag, color, local, opts = {}) {
    id = String(id || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (id.length < 8) return { ok: false, error: 'bad id' };
    if (id.startsWith('ssh-') && !local) return { ok: false, error: 'SSH players: change your crew from inside the game' };
    const vip = this.supporters && this.supporters.isSupporter(id);
    tag = String(tag || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (tag.length > (vip ? 5 : 4)) return { ok: false, error: `Crew tags are 2 to ${vip ? 5 : 4} letters or numbers` };
    if (tag && (tag.length < 2 || BAD.test(tag))) return { ok: false, error: `Crew tags are 2 to ${vip ? 5 : 4} letters or numbers, and must be clean` };
    const c = this.card(id);
    if (tag && c.tag !== tag) {
      const members = this.crewMembers(tag), info = this.crewInfo[tag];
      if (!members) this.crewInfo[tag] = { owner: id, private: !!opts.private, code: this.newCrewCode() }; // a new (or empty) crew: you are its captain
      else {
        // every existing crew needs its invite code
        const i = info || (this.crewInfo[tag] = {});
        if (!i.code) { i.code = this.newCrewCode(); this.save(); }
        if (String(opts.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '') !== i.code)
          return { ok: false, private: true, needsCode: true, error: opts.code ? 'Wrong invite code' : `[${tag}] needs an invite code: ask someone in the crew` };
      }
    }
    c.tag = tag;
    if (TAG_COLORS.includes(color)) c.tagColor = color;
    this.cards[id] = c; this.save();
    return Object.assign({ ok: true, tag, tagColor: c.tagColor }, tag ? { crew: this.crewMine(id) } : {});
  }
  // what the public sees on a leaderboard row
  publicCard(id) {
    const c = this.cards[id];
    const vip = this.supporters && this.supporters.isSupporter(id), owner = isOwner(id);
    const extra = Object.assign({}, vip ? { vip: true } : {}, owner ? { owner: true } : {});
    if (!c) return vip || owner ? extra : null;
    return Object.assign({}, c, extra);
  }
}
// The House badge: the game's owner. Their player ids live in the server's OWNER_IDS
// setting (comma separated), never in the code, so nobody can copy the badge.
function isOwner(id) {
  return !!id && String(process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean).includes(String(id));
}
function hash(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }

function catalog() {
  const fel = {}, bak = {};
  // venue-only looks belong to the casinos, not the Card Studio
  for (const [k, v] of Object.entries(FELTS)) if (!v.venue) fel[k] = v;
  for (const [k, v] of Object.entries(BACKS)) if (!v.venue) bak[k] = v;
  return { felts: fel, backs: bak, unlocks: UNLOCKS, emblems: EMBLEMS, premiumEmblems: PREMIUM_EMBLEMS, frames: FRAMES, tagColors: TAG_COLORS, defaults: DEFAULT_CARD };
}

module.exports = { Cards, catalog, EMBLEMS, FRAMES, TAG_COLORS };
