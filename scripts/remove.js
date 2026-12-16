#!/usr/bin/env node
'use strict';
// Take one entry off the live leaderboard by its exact player id (owner only: needs ~/.mini-poker-admin-token).
//   node scripts/remove.js 734f2a96c3526372
const fs = require('fs'), os = require('os'), path = require('path');
const SERVER = process.env.MINI_POKER_SERVER || 'https://mini-poker.up.railway.app';
const id = process.argv[2];
if (!id) { console.error('Usage: node scripts/remove.js <player id>'); process.exit(1); }
const keyFile = path.join(os.homedir(), '.mini-poker-admin-token');
if (!fs.existsSync(keyFile)) { console.error('No admin token at ' + keyFile + '.'); process.exit(1); }
fetch(SERVER + '/admin/remove', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-admin-token': fs.readFileSync(keyFile, 'utf8').trim() },
  body: JSON.stringify({ id }), signal: AbortSignal.timeout(20000),
}).then(r => r.json()).then(r => {
  if (!r.ok) { console.error('Not removed: ' + r.error); process.exit(1); }
  console.log(`Removed ${r.name} (${r.id}) from the leaderboard.`);
}).catch(e => { console.error('Could not reach the server: ' + e.message); process.exit(1); });
