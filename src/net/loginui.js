'use strict';
// The account screen for SSH and the browser: a full-screen, centered sign-in drawn in
// truecolor, redrawn on every key (and on resize). Same rules as before: username +
// PIN, 3 tries, the account and IP lockouts, new names make a new account.
const { slug, validUsername, validPin } = require('./accounts');

const FONT = {
  M: ['█   █', '██ ██', '█ █ █', '█   █', '█   █'], I: ['███', ' █ ', ' █ ', ' █ ', '███'],
  N: ['█   █', '██  █', '█ █ █', '█  ██', '█   █'], P: ['████ ', '█   █', '████ ', '█    ', '█    '],
  O: [' ███ ', '█   █', '█   █', '█   █', ' ███ '], K: ['█   █', '█  █ ', '███  ', '█  █ ', '█   █'],
  E: ['█████', '█    ', '████ ', '█    ', '█████'], R: ['████ ', '█   █', '████ ', '█  █ ', '█   █'], ' ': ['   ', '   ', '   ', '   ', '   '],
};
const LOGO = (() => { const rows = ['', '', '', '', '']; for (const ch of 'MINI POKER') for (let r = 0; r < 5; r++) rows[r] += FONT[ch][r] + ' '; return rows.map(r => r.slice(0, -1)); })();

const C = {
  gold: [255, 204, 92], gold2: [230, 150, 40], white: [240, 240, 235], dim: [140, 146, 165], faint: [70, 76, 96],
  red: [255, 110, 110], green: [120, 220, 140], box: [18, 22, 36], field: [32, 38, 60], fieldOn: [44, 54, 92], edge: [90, 100, 140], edgeOn: [255, 204, 92],
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

class Grid {
  constructor(w, h) {
    this.w = w; this.h = h; this.c = [];
    for (let y = 0; y < h; y++) {
      // a deep felt glow behind everything
      const t = y / Math.max(1, h - 1);
      for (let x = 0; x < w; x++) {
        const dx = (x - w / 2) / (w / 2), dy = (y - h * 0.45) / (h * 0.7), g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
        this.c.push({ ch: ' ', fg: C.white, bg: mix(mix([8, 9, 16], [10, 14, 24], t), [16, 70, 48], g * 0.55), b: false });
      }
    }
  }
  set(x, y, ch, fg, bg, b) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const k = this.c[y * this.w + x]; k.ch = ch; if (fg) k.fg = fg; if (bg) k.bg = bg; k.b = !!b; }
  text(x, y, s, fg, bg, b) { [...s].forEach((ch, i) => this.set(x + i, y, ch, fg, bg, b)); }
  center(y, s, fg, bg, b) { this.text(Math.floor((this.w - [...s].length) / 2), y, s, fg, bg, b); }
  fill(x, y, w, h, bg) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ' ', null, bg); }
  toString() {
    let out = '\x1b[H', last = '';
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const k = this.c[y * this.w + x], sgr = `\x1b[${k.b ? 1 : 22};38;2;${k.fg.join(';')};48;2;${k.bg.join(';')}m`;
        if (sgr !== last) { out += sgr; last = sgr; }
        out += k.ch;
      }
      if (y < this.h - 1) out += '\r\n';
    }
    return out + '\x1b[0m';
  }
}

function loginUI(stream, accounts, { suggested = '', ip = '?', pty = {}, remembered = null, web = false } = {}, done) {
  const st = {
    mode: remembered ? 'welcome' : 'user', user: '', pin: '', pin2: '', note: '', noteColor: C.red, tries: 3, busy: false, at: Date.now(),
  };
  if (!remembered && suggested && !validUsername(suggested)) { st.user = slug(suggested); }
  let closed = false;
  const W = () => Math.max(40, Math.min(300, pty.cols || 80)), H = () => Math.max(16, Math.min(120, pty.rows || 24));

  function draw() {
    if (closed) return;
    const w = W(), h = H(), g = new Grid(w, h);
    const blink = Math.floor(Date.now() / 530) % 2 === 0;
    // background suits, faint, in the corners
    const suits = ['♠', '♥', '♦', '♣'];
    for (let i = 0; i < 14; i++) { const x = (i * 37 + 5) % w, y = (i * 11 + 2) % h; if (y > 1 && y < h - 2 && (x < w * 0.18 || x > w * 0.82)) g.set(x, y, suits[i % 4], i % 4 === 1 || i % 4 === 2 ? [90, 40, 48] : [44, 52, 70]); }
    // logo
    const boxH = 13, logoH = w >= LOGO[0].length + 4 && h >= boxH + 10 ? 7 : 2;
    let y = Math.max(0, Math.floor((h - boxH - logoH - 2) / 2));
    if (logoH === 7) {
      LOGO.forEach((row, r) => {
        const x0 = Math.floor((w - row.length) / 2), col = mix(C.gold, C.gold2, r / 4);
        // a slow shine sweeps across the letters
        const sweep = ((Date.now() / 18) % (row.length + 40)) - 20;
        [...row].forEach((ch, i) => { if (ch !== ' ') g.set(x0 + i, y + r, '█', mix(col, [255, 248, 220], Math.max(0, 1 - Math.abs(i - sweep - r) / 5) * 0.8)); });
      });
      y += 6;
      const sx = Math.floor(w / 2) - 7;
      [['♠', C.white], ['♥', C.red], ['♦', C.red], ['♣', C.white]].forEach(([s, c], i) => g.set(sx + i * 4 + 1, y, s, c, null, true));
      y += 2;
    } else { g.center(y, '♠ ♥  MINI POKER  ♦ ♣', C.gold, null, true); y += 2; }

    // the card
    const bw = Math.min(w - 4, 52), bx = Math.floor((w - bw) / 2), by = y;
    g.fill(bx, by, bw, boxH, C.box);
    const edge = mix(C.edge, C.box, 0.2);
    g.set(bx, by, '╭', edge, C.box); g.set(bx + bw - 1, by, '╮', edge, C.box); g.set(bx, by + boxH - 1, '╰', edge, C.box); g.set(bx + bw - 1, by + boxH - 1, '╯', edge, C.box);
    for (let i = 1; i < bw - 1; i++) { g.set(bx + i, by, '─', edge, C.box); g.set(bx + i, by + boxH - 1, '─', edge, C.box); }
    for (let j = 1; j < boxH - 1; j++) { g.set(bx, by + j, '│', edge, C.box); g.set(bx + bw - 1, by + j, '│', edge, C.box); }
    const title = { welcome: ' Welcome back ', user: ' Sign in ', pin: ' Sign in ', create: ' New account ', create2: ' New account ' }[st.mode];
    g.text(bx + Math.floor((bw - title.length) / 2), by, title, C.gold, C.box, true);
    const L = bx + 3, fw = bw - 6;
    const field = (fy, label, value, active, secret, ph) => {
      g.text(L, fy, label, active ? C.white : C.dim, C.box, active);
      const bg = active ? C.fieldOn : C.field;
      g.fill(L, fy + 1, fw, 1, bg);
      g.set(L - 1, fy + 1, active ? '▌' : ' ', active ? C.edgeOn : C.box, C.box);
      const shown = secret ? '●'.repeat(value.length) : value;
      if (shown) g.text(L + 1, fy + 1, shown, active ? C.white : [200, 205, 220], bg, true);
      else if (ph) g.text(L + 1, fy + 1, ph, C.faint, bg);
      if (active && blink) g.set(L + 1 + [...shown].length, fy + 1, '▏', C.gold, bg);
    };
    if (st.mode === 'welcome') {
      g.center(by + 3, accounts.display(remembered), C.gold, C.box, true);
      g.center(by + 5, `this ${web ? 'browser' : 'computer'} is remembered`, C.dim, C.box);
      const left = Math.max(0, 3 - Math.floor((Date.now() - st.at) / 1000));
      g.text(bx + Math.floor(bw / 2) - 9, by + 8, `Enter  play now${left ? ` (${left})` : ''}`, C.white, C.box, true);
      g.text(bx + Math.floor(bw / 2) - 9, by + 9, 'S      switch account', C.dim, C.box);
    } else {
      const acctLine = st.mode === 'create' || st.mode === 'create2' ? `Pick a PIN for ${st.user}` : 'Username or a new name to make an account';
      g.text(L, by + 2, acctLine.slice(0, fw), C.dim, C.box);
      field(by + 4, 'USERNAME', st.user, st.mode === 'user', false, 'type your name');
      const pinLabel = st.mode === 'create2' ? 'TYPE THE PIN AGAIN' : st.mode === 'create' ? 'NEW PIN (4-8 digits)' : 'PIN';
      field(by + 7, pinLabel, st.mode === 'create2' ? st.pin2 : st.pin, st.mode !== 'user', true, st.mode === 'user' ? '' : '●●●●');
      if (st.note) g.text(L, by + 10, st.note.slice(0, fw), st.noteColor, C.box, true);
      else if (st.busy) g.text(L, by + 10, 'Checking…', C.dim, C.box);
    }
    const foot = st.mode === 'welcome' ? 'Enter play · S switch · Ctrl+C quit' : st.mode === 'user' ? 'Enter continue · Ctrl+C quit' : 'Enter continue · Esc back';
    g.center(Math.min(h - 1, by + boxH + 1), foot, C.dim);
    stream.write('\x1b[?25l' + g.toString());
  }

  const timer = setInterval(() => {
    draw();
    if (st.mode === 'welcome' && Date.now() - st.at > 3000) finish(remembered);
  }, 265);
  if (timer.unref) timer.unref();

  function finish(name) {
    if (closed) return;
    closed = true; clearInterval(timer); stream.removeListener('data', onData);
    stream.write('\x1b[0m\x1b[2J\x1b[H\x1b[?25h');
    done(name);
  }
  function bye(msg) {
    closed = true; clearInterval(timer); stream.removeListener('data', onData);
    stream.write(`\x1b[0m\x1b[2J\x1b[H\x1b[?25h\r\n  \x1b[38;2;255;110;110m${msg}\x1b[0m\r\n\r\n`);
    try { stream.exit(0); stream.end(); } catch {}
  }
  const note = (t, color = C.red) => { st.note = t; st.noteColor = color; };

  function enter() {
    if (st.busy) return;
    if (st.mode === 'welcome') return finish(remembered);
    if (st.mode === 'user') {
      if (!st.user) return;
      const bad = validUsername(st.user); if (bad) return note(bad);
      note('');
      if (accounts.exists(st.user)) {
        if (accounts.locked(st.user)) return note('Locked for a few minutes (too many wrong PINs)');
        st.mode = 'pin';
      } else { st.mode = 'create'; note(`New player! "${slug(st.user)}" is free.`, C.green); }
      st.pin = ''; st.pin2 = ''; return;
    }
    if (st.mode === 'pin') {
      if (!st.pin) return;
      if (accounts.ipLocked(ip)) return bye('Too many wrong PINs from your connection. Try again in an hour.');
      st.busy = true; note('');
      return accounts.verify(st.user, st.pin).then(ok => {
        st.busy = false;
        if (ok) { accounts.clearFails(st.user); return finish(st.user); }
        accounts.fail(st.user); accounts.ipFail(ip); st.tries--; st.pin = '';
        if (st.tries <= 0 || accounts.locked(st.user) || accounts.ipLocked(ip)) return bye('Too many wrong PINs. Try again later.');
        note(`Wrong PIN · ${st.tries} ${st.tries === 1 ? 'try' : 'tries'} left`);
      }).catch(() => bye('Something went wrong, please try again.'));
    }
    if (st.mode === 'create') { const bad = validPin(st.pin); if (bad) return note(bad); note(''); st.mode = 'create2'; st.pin2 = ''; return; }
    if (st.mode === 'create2') {
      if (st.pin2 !== st.pin) { st.mode = 'create'; st.pin = ''; st.pin2 = ''; return note("Those didn't match. Pick a PIN again"); }
      st.busy = true;
      return accounts.register(st.user, st.pin).then(made => {
        st.busy = false;
        if (!made) { st.mode = 'user'; st.pin = ''; return note('Someone just took that name. Pick another'); }
        note(`Account created! Welcome, ${slug(st.user)}`, C.green); draw();
        setTimeout(() => finish(st.user), 900);
      }).catch(() => bye("Couldn't save your account right now, please try again."));
    }
  }
  function back() {
    if (st.mode === 'pin' || st.mode === 'create' || st.mode === 'create2') { st.mode = 'user'; st.pin = ''; st.pin2 = ''; note(''); }
  }
  function onData(d) {
    if (closed) return;
    const s = String(d);
    if (s === '\x1b') back();
    else for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\x1b') { // skip an escape sequence (arrows etc.)
        if (s[i + 1] === '[' || s[i + 1] === 'O') { i += 2; while (i < s.length && /[0-9;]/.test(s[i])) i++; }
        continue;
      }
      if (ch === '\x03' || ch === '\x04') return bye('Bye!');
      if (st.mode === 'welcome') { if (ch === '\r' || ch === '\n' || ch === ' ') return finish(remembered); if (/s/i.test(ch)) { st.mode = 'user'; st.user = ''; } continue; }
      if (ch === '\r' || ch === '\n') { enter(); continue; }
      if (ch === '\t') continue;
      if (ch === '\x7f' || ch === '\b') {
        if (st.mode === 'user') st.user = st.user.slice(0, -1);
        else if (st.mode === 'create2') st.pin2 = st.pin2.slice(0, -1);
        else if (!st.pin && st.mode === 'pin') back();
        else st.pin = st.pin.slice(0, -1);
        continue;
      }
      if (st.busy) continue;
      if (st.mode === 'user') { if (/^[A-Za-z0-9_-]$/.test(ch) && st.user.length < 16) { st.user += ch; if (st.noteColor === C.red) note(''); } }
      else if (/^\d$/.test(ch)) { if (st.mode === 'create2') { if (st.pin2.length < 8) st.pin2 += ch; } else if (st.pin.length < 8) st.pin += ch; }
    }
    draw();
  }
  stream.on('data', onData);
  stream.once('close', () => { closed = true; clearInterval(timer); });
  stream.write('\x1b[2J');
  draw();
}

module.exports = { loginUI, LOGO, C, mix };
