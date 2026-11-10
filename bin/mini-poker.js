#!/usr/bin/env node
'use strict';
const args = process.argv.slice(2);
const cmd = (args[0] || '').toLowerCase();

if (cmd === 'server') {
  const i = args.indexOf('--port');
  const port = Number(process.env.PORT || (i >= 0 ? args[i + 1] : 7777));
  require('../src/net/server').startServer({ port }).catch(e => { console.error(e.message); process.exit(1); });
} else if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
  console.log(`
  Mini Poker: Texas Hold'em in your terminal

  mini-poker                 open the menu
  mini-poker solo            jump straight into a game vs bots
  mini-poker host            create an online table (get a room code)
  mini-poker join CODE       join a friend's online table
  mini-poker lan             host a game on your Wi-Fi
  mini-poker lan IP [CODE]   join a Wi-Fi game
  mini-poker server          run a game server (PORT env or --port)

  Options: --name NAME   --server ws://host:port
`);
} else if (cmd === '--version' || cmd === '-v') {
  console.log(require('../package.json').version);
} else {
  require('../src/app').run(args);
}
