#!/usr/bin/env node
'use strict';
// Send chips or wheel spins to a player on the live server (owner only: needs ~/.mini-poker-admin-token).
//   node scripts/send.js "The Jug" 1spin
//   node scripts/send.js sammy 30spins
//   node scripts/send.js kingmcw 2super          → super-wheel spins
//   node scripts/send.js kingmcw 50k "Nice game!" → chips
//   node scripts/send.js kingmcw 50k 5spins       → both at once
//   node scripts/send.js sammy 1 --big "LOL"      → shows a huge full-screen splash
//   node scripts/send.js sammy 10m --scratch      → a golden scratch ticket to scratch open (up to $1B)
// The player is found by exact display name (any case) or leaderboard id.
const fs = require('fs'), os = require('os'), path = require('path');

const SERVER = process.env.MINI_POKER_SERVER || 'https://mini-poker.up.railway.app';
const [to, ...rest] = process.argv.slice(2);
const what = { amount: 0, spins: 0, superSpins: 0, megaSpins: 0 }, notes = [];
for (const a of rest) {
  if (a === '--big') { what.big = true; continue; }
  if (a === '--scratch') { what.scratch = true; continue; }
  const m = /^([\d,_.]+)(k|m|b)?\s*(spins?|super(?:spins?)?|mega(?:spins?)?|chips?)?$/i.exec(a.trim());
  if (!m) { notes.push(a); continue; }
  const n = Math.floor(Number(m[1].replace(/[,_]/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1));
  const kind = (m[3] || '').toLowerCase();
  if (kind.startsWith('mega')) what.megaSpins += n; else if (kind.startsWith('super')) what.superSpins += n; else if (kind.startsWith('spin')) what.spins += n; else what.amount += n;
}
if (!to || !(what.amount || what.spins || what.superSpins || what.megaSpins)) {
  console.error('Usage: node scripts/send.js <player> <50k | 3spins | 1super | 1mega> ["note"]');
  process.exit(1);
}
const keyFile = path.join(os.homedir(), '.mini-poker-admin-token');
if (!fs.existsSync(keyFile)) { console.error('No admin token at ' + keyFile + '.'); process.exit(1); }
const token = fs.readFileSync(keyFile, 'utf8').trim();

fetch(SERVER + '/admin/gift', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-admin-token': token },
  body: JSON.stringify({ to, ...what, note: notes.join(' ') || 'From the house' }),
  signal: AbortSignal.timeout(20000),
}).then(r => r.json()).then(r => {
  if (!r.ok) {
    console.error('Not sent: ' + r.error);
    for (const m of r.matches || []) console.error(`  ${m.id}  ${m.name}  $${(m.bankroll || 0).toLocaleString('en-US')}`);
    process.exit(1);
  }
  const parts = [r.amount ? `$${r.amount.toLocaleString('en-US')}` : '', r.spins ? `${r.spins} wheel spin${r.spins === 1 ? '' : 's'}` : '', r.superSpins ? `${r.superSpins} super spin${r.superSpins === 1 ? '' : 's'}` : '', r.megaSpins ? `${r.megaSpins} mega spin${r.megaSpins === 1 ? '' : 's'}` : ''].filter(Boolean);
  console.log(`Sent ${parts.join(' + ')} to ${r.name}. It arrives the next time their game checks in.`);
}).catch(e => { console.error('Could not reach the server: ' + e.message); process.exit(1); });
