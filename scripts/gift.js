#!/usr/bin/env node
'use strict';
// Send chips with a signature only the owner can make.
//   node scripts/gift.js 50000 "Good luck!"              → adds a gift to your own game
//   node scripts/gift.js 20000 "Hi!" --to <friend's id>  → prints a gift for a friend's gifts.json
// The signing key lives only at ~/.mini-poker-gift-key on the owner's computer.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { giftMessage, giftValid } = require('../src/profile');

const args = process.argv.slice(2);
const toIdx = args.indexOf('--to');
const to = toIdx >= 0 ? args[toIdx + 1] : null;
const rest = toIdx >= 0 ? args.filter((_, i) => i !== toIdx && i !== toIdx + 1) : args;
const amount = Math.floor(Number(String(rest[0] || '').replace(/[,_]/g, '').replace(/k$/i, '000')));
const note = rest[1] || 'From the house';
if (!(amount > 0)) { console.error('Usage: node scripts/gift.js <amount> ["note"] [--to <player id>]'); process.exit(1); }

const keyFile = path.join(os.homedir(), '.mini-poker-gift-key');
if (!fs.existsSync(keyFile)) { console.error('No signing key at ' + keyFile + ". Only the owner's computer can send gifts."); process.exit(1); }
const key = crypto.createPrivateKey(fs.readFileSync(keyFile));

const dir = path.join(os.homedir(), '.mini-poker');
const owner = to || JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).clientId;
if (!owner) { console.error('No player id found. Start the game once first.'); process.exit(1); }
const g = { id: `gift-${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(4).toString('hex')}`, amount, note, to: owner };
g.sig = crypto.sign(null, Buffer.from(giftMessage(g)), key).toString('base64');
if (!giftValid(g, owner)) { console.error('Signature check failed: the key does not match the game.'); process.exit(1); }

if (to) {
  console.log(JSON.stringify(g, null, 2));
  console.error("\nSend that to your friend to paste into their ~/.mini-poker/gifts.json list.");
} else {
  const f = path.join(dir, 'gifts.json');
  const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  list.push(g);
  fs.writeFileSync(f, JSON.stringify(list, null, 2));
  console.log(`Sent $${amount.toLocaleString('en-US')} to your game. It arrives the next time the game saves.`);
}
