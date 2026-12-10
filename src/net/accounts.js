'use strict';
// Player accounts for the SSH server: a username + PIN per person, so everyone
// can use the same `ssh play@host` command and still get their own save.
// PINs are stored only as salted scrypt hashes in <dataDir>/accounts.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RESERVED = new Set(['play', 'guest', 'poker', 'root', 'admin', 'user', 'ubuntu', 'pi', 'dealer', 'player', 'bot']);

// Folder-safe form of a username; also how usernames are compared (case-insensitive).
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 16);

function validUsername(name) {
  const s = slug(name);
  if (s.length < 3) return 'Usernames need at least 3 letters or numbers';
  if (RESERVED.has(s)) return `"${s}" is reserved, pick another`;
  return null;
}

function validPin(pin) {
  return /^\d{4,8}$/.test(String(pin || '')) ? null : 'PINs are 4 to 8 digits';
}

class Accounts {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'accounts.json');
    this.dataDir = dataDir;
    // null prototype: usernames like "__proto__" or "constructor" are plain keys, not Object internals
    this.data = Object.create(null);
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch {}
  }
  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  exists(name) { return Object.prototype.hasOwnProperty.call(this.data, slug(name)); }
  create(name, pin) {
    const id = slug(name);
    if (this.exists(id)) return false;
    const salt = crypto.randomBytes(16).toString('hex');
    this.data[id] = { salt, hash: crypto.scryptSync(String(pin), salt, 32).toString('hex'), display: String(name).slice(0, 14), created: Date.now() };
    this._save();
    return true;
  }
  check(name, pin) {
    const a = this.data[slug(name)];
    if (!a || typeof a.salt !== 'string' || typeof a.hash !== 'string') return false;
    const h = crypto.scryptSync(String(pin), a.salt, 32), want = Buffer.from(a.hash, 'hex');
    return want.length === h.length && crypto.timingSafeEqual(h, want);
  }
  // Async versions for the server: scryptSync blocks the event loop (every room)
  // for tens of ms per attempt, so a stream of PIN guesses would lag all tables.
  verify(name, pin) {
    const a = this.data[slug(name)];
    if (!a || typeof a.salt !== 'string' || typeof a.hash !== 'string') return Promise.resolve(false);
    return new Promise(res => crypto.scrypt(String(pin), a.salt, 32, (e, h) => {
      const want = Buffer.from(a.hash, 'hex');
      res(!e && want.length === h.length && crypto.timingSafeEqual(h, want));
    }));
  }
  register(name, pin) {
    const salt = crypto.randomBytes(16).toString('hex');
    return new Promise((res, rej) => crypto.scrypt(String(pin), salt, 32, (e, h) => {
      if (e) return rej(e);
      const id = slug(name);
      if (this.exists(id)) return res(false); // taken while we were hashing
      this.data[id] = { salt, hash: h.toString('hex'), display: String(name).slice(0, 14), created: Date.now() };
      try { this._save(); } catch (err) { delete this.data[id]; return rej(err); }
      res(true);
    }));
  }
  // slow down PIN guessing: 6 wrong PINs locks an account for 10 minutes
  locked(name) { const f = this._fails && this._fails.get(slug(name)); return !!(f && f.n >= 6 && Date.now() - f.at < 10 * 60000); }
  fail(name) {
    this._fails = this._fails || new Map();
    if (this._fails.size > 5000) for (const [k, f] of this._fails) if (Date.now() - f.at > 10 * 60000) this._fails.delete(k);
    const id = slug(name), f = this._fails.get(id);
    if (!f || Date.now() - f.at > 10 * 60000) this._fails.set(id, { n: 1, at: Date.now() });
    else { f.n++; f.at = Date.now(); }
  }
  // per-connection limit too, so one person can't spread guesses over many accounts:
  // 15 wrong PINs from one IP address blocks it for an hour
  ipLocked(ip) { const f = this._ipFails && this._ipFails.get(ip); return !!(f && f.n >= 15 && Date.now() - f.at < 60 * 60000); }
  ipFail(ip) {
    this._ipFails = this._ipFails || new Map();
    if (this._ipFails.size > 5000) for (const [k, f] of this._ipFails) if (Date.now() - f.at > 60 * 60000) this._ipFails.delete(k);
    const f = this._ipFails.get(ip);
    if (!f || Date.now() - f.at > 60 * 60000) this._ipFails.set(ip, { n: 1, at: Date.now() }); else { f.n++; f.at = Date.now(); }
  }
  clearFails(name) { if (this._fails) this._fails.delete(slug(name)); }
  display(name) { const a = this.data[slug(name)]; return a ? a.display : String(name); }
  // where this account's settings and bankroll live
  homeId(name) { return `acct-${slug(name)}`; }
  // "Remember this computer": link an SSH public-key fingerprint to an account
  _keys() {
    if (!this.keyFile) { this.keyFile = path.join(this.dataDir, 'account_keys.json'); this.keys = Object.create(null); try { Object.assign(this.keys, JSON.parse(fs.readFileSync(this.keyFile, 'utf8'))); } catch {} }
    return this.keys;
  }
  byKey(keyId) { const k = keyId && this._keys()[keyId]; return k && this.exists(k) ? k : null; }
  linkKey(keyId, name) {
    if (!keyId) return;
    this._keys()[keyId] = slug(name);
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.keyFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.keys), { mode: 0o600 });
    fs.renameSync(tmp, this.keyFile);
  }
}

module.exports = { Accounts, slug, validUsername, validPin, RESERVED };
