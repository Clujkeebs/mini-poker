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
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = {}; }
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
    if (!a) return false;
    const h = crypto.scryptSync(String(pin), a.salt, 32);
    return crypto.timingSafeEqual(h, Buffer.from(a.hash, 'hex'));
  }
  // slow down PIN guessing: 6 wrong PINs locks an account for 10 minutes
  locked(name) { const f = this._fails && this._fails.get(slug(name)); return !!(f && f.n >= 6 && Date.now() - f.at < 10 * 60000); }
  fail(name) {
    this._fails = this._fails || new Map();
    const id = slug(name), f = this._fails.get(id);
    if (!f || Date.now() - f.at > 10 * 60000) this._fails.set(id, { n: 1, at: Date.now() });
    else { f.n++; f.at = Date.now(); }
  }
  clearFails(name) { if (this._fails) this._fails.delete(slug(name)); }
  display(name) { const a = this.data[slug(name)]; return a ? a.display : String(name); }
  // where this account's settings and bankroll live
  homeId(name) { return `acct-${slug(name)}`; }
  // "Remember this computer": link an SSH public-key fingerprint to an account
  _keys() {
    if (!this.keyFile) { this.keyFile = path.join(this.dataDir, 'account_keys.json'); try { this.keys = JSON.parse(fs.readFileSync(this.keyFile, 'utf8')); } catch { this.keys = {}; } }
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
