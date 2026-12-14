// Drives the full-screen login (src/net/loginui.js) with a fake terminal. Run by test/run.js.
const fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const { Accounts } = require('../src/net/accounts');
const { loginUI } = require('../src/net/loginui');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-login-'));
const acc = new Accounts(dir);
const fake = () => { const s = new EventEmitter(); s.out = ''; s.write = d => { s.out += d; return true; }; s.exit = () => { s.exited = true; }; s.end = () => {}; return s; };
const strip = t => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const wait = ms => new Promise(r => setTimeout(r, ms));
const typ = async (s, keys) => { for (const k of keys) { s.emit('data', k); await wait(5); } };
(async () => {
  const out = [];
  // new account
  let s = fake(), got = null;
  loginUI(s, acc, { pty: { cols: 100, rows: 30 } }, n => { got = n; });
  out.push('logo ' + /█████/.test(strip(s.out)));
  await typ(s, ['a', 'c', 'e', '\r']);
  out.push('new ' + /New player/.test(strip(s.out)));
  await typ(s, ['1', '2', '3', '4', '\r', '1', '2', '3', '5', '\r']);
  out.push('mismatch ' + /didn't match/.test(strip(s.out)));
  await typ(s, ['1', '2', '3', '4', '\r', '1', '2', '3', '4', '\r']);
  await wait(1200);
  out.push('created ' + got + ' ' + acc.exists('ace'));
  out.push('pin hidden ' + !/1234/.test(strip(s.out)));
  // log in: wrong then right
  s = fake(); got = null;
  loginUI(s, acc, { pty: { cols: 100, rows: 30 } }, n => { got = n; });
  await typ(s, ['a', 'c', 'e', '\r', '9', '9', '9', '9', '\r']); await wait(300);
  out.push('wrong ' + /Wrong PIN/.test(strip(s.out)));
  await typ(s, ['1', '2', '3', '4', '\r']); await wait(300);
  out.push('login ' + got);
  // remembered browser
  s = fake(); got = null;
  loginUI(s, acc, { pty: { cols: 100, rows: 30 }, remembered: 'ace', web: true }, n => { got = n; });
  out.push('welcome ' + /Welcome back/.test(strip(s.out)) + ' ' + /browser is remembered/.test(strip(s.out)));
  await typ(s, ['\r']);
  out.push('play ' + got);
  // tiny window still works
  s = fake(); loginUI(s, acc, { pty: { cols: 40, rows: 16 } }, () => {}); out.push('small ' + /MINI POKER/.test(strip(s.out)));
  s.emit('close');
  console.log(out.join('\n'));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
