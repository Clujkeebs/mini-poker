'use strict';
// Supporter Pack: a one-time, cosmetic-only purchase (exclusive felts & card backs,
// a ★ next to your name on the leaderboards). No chips are ever sold.
//
// Flow: the website's "Get the Supporter Pack" button goes to a Stripe Payment Link
// (SUPPORT_URL). Stripe sends the buyer back to /thanks?session_id=..., where the
// server checks the payment with Stripe (STRIPE_SECRET_KEY) and shows a code.
// The player types it in-game (Profile → Supporter Pack). Admins can also mint
// codes by hand (POST /admin/codes) for giveaways.
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const newCode = () => { const b = crypto.randomBytes(12); let s = ''; for (let i = 0; i < 12; i++) s += ALPHA[b[i] % ALPHA.length]; return `MP-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`; };
const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
const cleanId = id => String(id || '').replace(/[^\w-]/g, '').slice(0, 40);

class Supporters {
  constructor() {
    const base = process.env.DATA_DIR || path.join(os.homedir(), '.mini-poker-server');
    this.file = path.join(base, 'supporters.json'); // not per-season: purchases are forever
    this.data = { codes: Object.create(null), players: Object.create(null), sessions: Object.create(null) };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); for (const k of ['codes', 'players', 'sessions']) Object.assign(this.data[k], d[k] || {}); } catch {}
    this.tries = new Map(); // ip -> { n, at } for redeem brute-force protection
  }
  save() { try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.data)); fs.renameSync(t, this.file); } catch {} }
  isSupporter(id) { return !!this.data.players[cleanId(id)]; }
  mint(count = 1, note = '') {
    count = Math.max(1, Math.min(200, Math.floor(Number(count) || 1)));
    const out = [];
    for (let i = 0; i < count; i++) { const c = newCode(); this.data.codes[c] = { at: Date.now(), note: String(note).slice(0, 60), by: null }; out.push(c); }
    this.save();
    return out;
  }
  redeem(id, code, ip) {
    id = cleanId(id); code = cleanCode(code);
    if (id.length < 8) return { ok: false, error: 'bad player id' };
    const now = Date.now(), t = this.tries.get(ip);
    if (t && now - t.at < 3600e3 && t.n >= 10) return { ok: false, error: 'Too many tries. Wait an hour.' };
    if (!t || now - t.at >= 3600e3) this.tries.set(ip, { n: 1, at: now }); else t.n++;
    if (this.tries.size > 20000) this.tries.clear();
    const c = this.data.codes[code];
    if (!c) return { ok: false, error: "That code doesn't exist" };
    if (c.by && c.by !== id) return { ok: false, error: 'That code was already used' };
    c.by = id; c.usedAt = c.usedAt || now;
    this.data.players[id] = { at: now, code };
    this.save();
    return { ok: true };
  }
  // Ask Stripe whether a Checkout Session was paid; issue (or re-show) its code.
  fromStripeSession(sessionId) {
    const key = process.env.STRIPE_SECRET_KEY || '';
    sessionId = String(sessionId || '').replace(/[^\w]/g, '').slice(0, 200);
    if (!key || !/^cs_/.test(sessionId)) return Promise.resolve({ ok: false, error: 'missing session' });
    if (this.data.sessions[sessionId]) return Promise.resolve({ ok: true, code: this.data.sessions[sessionId] });
    return new Promise(resolve => {
      const req = https.request({ host: 'api.stripe.com', path: `/v1/checkout/sessions/${sessionId}`, headers: { Authorization: `Bearer ${key}` }, timeout: 8000 }, res => {
        let body = '';
        res.on('data', d => { body += d; if (body.length > 1e6) req.destroy(); });
        res.on('end', () => {
          try {
            const s = JSON.parse(body);
            if (s.payment_status !== 'paid') return resolve({ ok: false, error: 'Payment not completed yet' });
            const [code] = this.mint(1, `stripe ${sessionId.slice(-10)}`);
            this.data.sessions[sessionId] = code; this.save();
            resolve({ ok: true, code });
          } catch { resolve({ ok: false, error: 'Could not verify payment' }); }
        });
      });
      req.on('error', () => resolve({ ok: false, error: 'Could not reach Stripe' }));
      req.on('timeout', () => req.destroy());
      req.end();
    });
  }
}

module.exports = { Supporters, cleanCode };
