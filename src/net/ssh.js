'use strict';
// SSH front door: `ssh play@host -p PORT` drops you straight into the game.
// Each session runs the normal game in a child process; profiles are keyed by
// the player's SSH public key (or username for key-less guests).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Server, utils } = require('ssh2');

const BIN = path.join(__dirname, '..', '..', 'bin', 'mini-poker.js');
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 80);

function hostKey(dataDir) {
  if (process.env.SSH_HOST_KEY) return process.env.SSH_HOST_KEY.replace(/\\n/g, '\n');
  const f = path.join(dataDir, 'ssh_host_rsa_key');
  try { return fs.readFileSync(f, 'utf8'); } catch {}
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'pkcs1', format: 'pem' } });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(f, privateKey, { mode: 0o600 });
  return privateKey;
}

const safe = s => String(s || 'guest').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'guest';

function startSsh({ port = 2222, dataDir, wsPort, log = console.log }) {
  dataDir = dataDir || path.join(require('os').homedir(), '.mini-poker-server');
  let sessions = 0;
  const server = new Server({ hostKeys: [hostKey(dataDir)], banner: undefined, ident: 'mini-poker' }, client => {
    let user = 'guest', keyId = null;
    client.on('authentication', ctx => {
      user = ctx.username || 'guest';
      if (ctx.method === 'publickey') {
        try {
          const key = utils.parseKey(ctx.key.data);
          if (ctx.signature) {
            if (key && !(key instanceof Error) && key.verify(ctx.blob, ctx.signature, ctx.hashAlgo)) {
              keyId = crypto.createHash('sha256').update(ctx.key.data).digest('hex').slice(0, 16);
              return ctx.accept();
            }
            return ctx.reject();
          }
          return ctx.accept(); // key is acceptable: client will now sign
        } catch { return ctx.reject(); }
      }
      if (ctx.method === 'keyboard-interactive' || ctx.method === 'password') return ctx.accept();
      // offer key auth first so saves follow the player's key, then fall back to guest
      return ctx.reject(['publickey', 'keyboard-interactive']);
    });
    client.on('ready', () => {
      client.on('session', accept => {
        const session = accept();
        let pty = { cols: 80, rows: 24, term: 'xterm-256color' };
        let child = null;
        session.on('pty', (acc, rej, info) => { pty = Object.assign(pty, info); if (acc) acc(); });
        session.on('window-change', (acc, rej, info) => {
          pty.cols = info.cols; pty.rows = info.rows;
          if (child && child.connected) child.send({ t: 'resize', cols: info.cols, rows: info.rows });
          if (acc) acc();
        });
        session.on('env', (acc) => { if (acc) acc(); });
        // Guests without an SSH key who log in with a shared name (play@…) pick a
        // player name first, so every friend gets their own save.
        const askName = (stream, cb) => {
          let buf = '';
          const gold = '\x1b[1;38;2;255;204;92m', dim = '\x1b[38;2;150;155;170m', reset = '\x1b[0m';
          stream.write(`\x1b[2J\x1b[H\r\n  ${gold}♠ ♥  MINI POKER  ♦ ♣${reset}\r\n\r\n  ${dim}Your saves are kept under your player name.${reset}\r\n  ${dim}Use the same name every time to keep your progress.${reset}\r\n\r\n  Player name: `);
          const onData = d => {
            for (const ch of String(d)) {
              if (ch === '\r' || ch === '\n') {
                const name = buf.trim();
                if (!name) continue;
                stream.removeListener('data', onData);
                stream.write('\r\n');
                return cb(name);
              }
              if (ch === '\x03' || ch === '\x04') { stream.write('\r\n'); stream.exit(0); stream.end(); return; }
              if (ch === '\x7f' || ch === '\b') { if (buf.length) { buf = buf.slice(0, -1); stream.write('\b \b'); } continue; }
              if (/^[\w .'-]$/.test(ch) && buf.length < 14) { buf += ch; stream.write(ch); }
            }
          };
          stream.on('data', onData);
        };
        const GENERIC = new Set(['play', 'guest', 'poker', 'root', 'admin', 'user', 'ubuntu', 'pi']);
        const launch = (stream, args) => {
          if (!keyId && GENERIC.has(safe(user)) && !stream._named) {
            return askName(stream, name => { stream._named = true; user = name; launch(stream, args); });
          }
          if (sessions >= MAX_SESSIONS) { stream.write('\r\n  The poker room is full right now. Try again in a minute!\r\n\r\n'); stream.exit(0); stream.end(); return; }
          sessions++;
          const id = keyId ? `key-${keyId}` : `user-${safe(user)}`;
          const home = path.join(dataDir, 'players', id);
          fs.mkdirSync(home, { recursive: true });
          child = spawn(process.execPath, [BIN, ...args], {
            stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
            env: {
              PATH: process.env.PATH, HOME: home, TERM: pty.term || 'xterm-256color', COLORTERM: 'truecolor',
              HOLDEM_REMOTE: '1', HOLDEM_SSH_USER: safe(user), HOLDEM_SSH_NAME: String(user).replace(/[^\w .'-]/g, '').slice(0, 14), HOLDEM_SHARE: process.env.PUBLIC_SSH || 'ssh -t -p ' + port + ' play@localhost', HOLDEM_SERVER: `ws://127.0.0.1:${wsPort}`,
              COLUMNS: String(pty.cols || 80), LINES: String(pty.rows || 24),
            },
          });
          log(`ssh: ${user} (${id}) connected · ${sessions} playing`);
          stream.pipe(child.stdin);
          child.stdout.pipe(stream, { end: false });
          child.stderr.on('data', d => log('ssh child:', String(d).slice(0, 400)));
          child.stdin.on('error', () => {});
          const done = code => {
            sessions--;
            log(`ssh: ${user} left · ${sessions} playing`);
            try { stream.exit(code || 0); stream.end(); } catch {}
          };
          child.on('exit', done);
          stream.on('close', () => { try { child.kill('SIGTERM'); } catch {} });
        };
        session.on('shell', acc => { const stream = acc(); launch(stream, []); });
        session.on('exec', (acc, rej, info) => {
          const stream = acc();
          const args = String(info.command || '').split(/\s+/).filter(a => /^[\w.:-]+$/.test(a)).slice(0, 3);
          if (['server', 'lan'].includes((args[0] || '').toLowerCase())) args.length = 0;
          launch(stream, args);
        });
      });
    });
    client.on('error', () => {});
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => { log(`mini-poker SSH listening on :${port}`); resolve(server); });
  });
}

module.exports = { startSsh };
