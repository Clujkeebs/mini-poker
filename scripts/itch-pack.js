#!/usr/bin/env node
'use strict';
// Builds the files to upload to itch.io:
//   dist/mini-poker-web.zip            → the free game page's "play in browser" build (HTML5)
//   dist/mini-poker-free.zip           → the free game page's downloads (installers + readme)
//   dist/mini-poker-supporter-pack.zip → the paid Supporter Pack (soundtrack WAVs + how to redeem)
// Run: node scripts/itch-pack.js   (needs the `zip` command)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), dist = path.join(root, 'dist');
const { renderMusic, wav } = require('../src/sound')._render;
const ver = require('../package.json').version;
fs.rmSync(dist, { recursive: true, force: true });
const free = path.join(dist, 'mini-poker'), pack = path.join(dist, 'supporter-pack'), web = path.join(dist, 'web');
fs.mkdirSync(free, { recursive: true }); fs.mkdirSync(pack, { recursive: true }); fs.mkdirSync(web, { recursive: true });

// The browser build is one page: the same xterm player as /play, pointed at our server.
// Its script loads from the server too, so game updates reach itch.io players without a re-upload.
const SERVER = process.env.MP_PUBLIC_URL || 'https://mini-poker.up.railway.app';
fs.writeFileSync(path.join(web, 'index.html'), require('../src/net/site').playPage({ server: SERVER }));

fs.copyFileSync(path.join(root, 'install', 'install.sh'), path.join(free, 'install.sh'));
fs.copyFileSync(path.join(root, 'install', 'install.ps1'), path.join(free, 'install.ps1'));
fs.writeFileSync(path.join(free, 'README.txt'), `MINI POKER ${ver}: the casino that lives in your terminal

Easiest: open a terminal and paste one line.

  macOS / Linux:   curl -fsSL https://mini-poker.up.railway.app/install | sh
  Windows:         irm https://mini-poker.up.railway.app/install.ps1 | iex
  No install:      ssh -t -p 53121 play@iriguchi.proxy.rlwy.net

Or run the installer in this folder:
  macOS / Linux:   sh install.sh
  Windows:         right-click install.ps1 → Run with PowerShell

Then open a new terminal and type:   mini poker

It updates itself. Website, leaderboard and Card Studio: https://mini-poker.up.railway.app
`);

for (const [name, title] of [['lounge', '01 - Lounge (table music)'], ['floor', '02 - Casino Floor']]) {
  process.stdout.write(`rendering ${name}… `);
  fs.writeFileSync(path.join(pack, `${title}.wav`), wav(renderMusic(name)));
  console.log('ok');
}
fs.writeFileSync(path.join(pack, 'HOW TO UNLOCK.txt'), `Thank you for supporting Mini Poker! ★

To unlock your Supporter perks in the game:
  1. In Mini Poker, open Profile → Card Studio. It shows a 6-letter code.
  2. Go to https://mini-poker.up.railway.app/store and log in with that code.
  3. Paste the link of your itch.io download page (the page this file came from;
     it's also in your purchase email and your itch.io library). Press Unlock.

You get: 4 exclusive felts, 4 exclusive card backs, premium Card Studio frames
and emblems, a 5-letter tag and a gold ★ on every leaderboard. One purchase
unlocks one player.

This folder also has the game's original soundtrack, composed in code.
`);
execFileSync('zip', ['-qr', '../mini-poker-web.zip', '.'], { cwd: web });
execFileSync('zip', ['-qr', '../mini-poker-free.zip', '.'], { cwd: free });
execFileSync('zip', ['-qr', '../mini-poker-supporter-pack.zip', '.'], { cwd: pack });
for (const f of ['mini-poker-web.zip', 'mini-poker-free.zip', 'mini-poker-supporter-pack.zip']) console.log(f, Math.round(fs.statSync(path.join(dist, f)).size / 1024) + ' KB');
