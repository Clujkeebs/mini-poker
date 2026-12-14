#!/usr/bin/env node
'use strict';
const args = process.argv.slice(2);
// `mini poker` works like `mini-poker` (the word "poker" is just the name)
if ((args[0] || '').toLowerCase() === 'poker') args.shift();
const cmd = (args[0] || '').toLowerCase();

if (cmd === 'server') {
  const i = args.indexOf('--port');
  const port = Number(process.env.PORT || (i >= 0 ? args[i + 1] : 7777));
  const j = args.indexOf('--ssh-port');
  const sshPort = Number(process.env.SSH_PORT || (j >= 0 ? args[j + 1] : 2222));
  require('../src/net/server').startServer({ port }).then(s => {
    if (args.includes('--no-ssh') || process.env.NO_SSH) return;
    return require('../src/net/ssh').startSsh({ port: sshPort, wsPort: s.port, dataDir: process.env.DATA_DIR }).then(ssh => {
      // the browser version (/play) runs the same game through the same accounts
      s.setWebPlay(require('../src/net/web').attachWeb(ssh.host));
      require('../src/sound').web.startRender();
    });
  }).catch(e => { console.error(e.message); process.exit(1); });
} else if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
  console.log(`
  Mini Poker: Texas Hold'em in your terminal

  mini-poker                 open the menu
  mini-poker solo            jump straight into a game vs bots
  mini-poker blackjack       go straight to the blackjack table
  mini-poker host            create an online table (get a room code)
  mini-poker join CODE       join a friend's online table
  mini-poker lan             host a game on your Wi-Fi
  mini-poker lan IP [CODE]   join a Wi-Fi game
  mini-poker server          run the game server: WebSocket on $PORT (7777) + SSH on $SSH_PORT (2222)

  Options: --name NAME   --server ws://host:port
`);
} else if (cmd === '--version' || cmd === '-v') {
  console.log(require('../package.json').version);
} else {
  // linked to a web account? grab the web save first if it's newer (gives up after ~4s)
  require('../src/cloud').pullBeforeStart();
  require('../src/app').run(args);
}
