'use strict';
// SSH front door: `ssh play@host -p PORT` drops you straight into the game.
// Everyone uses the same command; an account screen (username + PIN) picks whose
// save to open. Each session runs the normal game in a child process with that
// account's folder as HOME, so names, settings and bankrolls never mix.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Server, utils } = require('ssh2');
const { Accounts, slug, validUsername, validPin, RESERVED } = require('./accounts');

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

const GOLD = '\x1b[1;38;2;255;204;92m', DIM = '\x1b[38;2;150;155;170m', RED = '\x1b[38;2;255;110;110m', GREEN = '\x1b[38;2;120;220;140m', RESET = '\x1b[0m';

// Read one line from a raw SSH stream (we are in pty mode, so we echo ourselves).
// mask: show * instead of the characters; allow: regex a single character must match.
function readLine(stream, { mask = false, max = 16, allow = /^[\w .'-]$/ } = {}, cb) {
  let buf = '', esc = 0;
  const onData = d => {
    for (const ch of String(d)) {
      if (esc) { if (esc === 1 && ch === '[') { esc = 2; continue; } if (esc === 2 && /[0-9;]/.test(ch)) continue; esc = 0; continue; }
      if (ch === '\x1b') { esc = 1; continue; } // swallow arrow keys etc.
      if (ch === '\x03' || ch === '\x04') { stream.removeListener('data', onData); stream.write('\r\n'); try { stream.exit(0); stream.end(); } catch {} return; }
      if (ch === '\r' || ch === '\n') { stream.removeListener('data', onData); stream.write('\r\n'); return cb(buf.trim()); }
      if (ch === '\x7f' || ch === '\b') { if (buf.length) { buf = buf.slice(0, -1); stream.write('\b \b'); } continue; }
      if (allow.test(ch) && buf.length < max) { buf += ch; stream.write(mask ? '*' : ch); }
    }
  };
  stream.on('data', onData);
}

// The account screen: log in with username + PIN, or create a new account.
function login(stream, accounts, suggested, done, ip = '?') {
  const w = s => stream.write(s);
  const header = () => {
    w(`\x1b[2J\x1b[H\r\n  ${GOLD}♠ ♥  MINI POKER  ♦ ♣${RESET}\r\n\r\n`);
    w(`  ${DIM}Log in to your account, or type a new username to make one.${RESET}\r\n`);
    w(`  ${DIM}You can change the name people see at the table in Settings.${RESET}\r\n\r\n`);
  };
  const bye = msg => { w(`\r\n  ${RED}${msg}${RESET}\r\n\r\n`); try { stream.exit(0); stream.end(); } catch {} };

  const askUser = (note) => {
    header();
    if (note) w(`  ${RED}${note}${RESET}\r\n\r\n`);
    w('  Username: ');
    readLine(stream, { max: 16, allow: /^[A-Za-z0-9_-]$/ }, name => {
      if (!name) return askUser();
      const bad = validUsername(name);
      if (bad) return askUser(bad);
      if (accounts.exists(name)) return askPin(name, 3);
      w(`\r\n  No account called ${GOLD}${slug(name)}${RESET} yet. Create it? (y/n) `);
      readLine(stream, { max: 1, allow: /^[yYnN]$/ }, yn => {
        if (!/^y$/i.test(yn)) return askUser();
        newPin(name);
      });
    });
  };
  const askPin = (name, tries) => {
    if (accounts.locked(name)) return bye('That account is locked for a few minutes after too many wrong PINs.');
    if (accounts.ipLocked(ip)) return bye('Too many wrong PINs from your connection. Try again in an hour.');
    w(`  PIN: `);
    readLine(stream, { mask: true, max: 8, allow: /^\d$/ }, pin => {
      accounts.verify(name, pin).then(ok => {
        if (ok) { accounts.clearFails(name); return done(name); }
        accounts.fail(name); accounts.ipFail(ip);
        if (tries <= 1 || accounts.locked(name) || accounts.ipLocked(ip)) return bye('Too many wrong PINs. Try again later.');
        w(`  ${RED}Wrong PIN.${RESET} ${tries - 1} ${tries - 1 === 1 ? 'try' : 'tries'} left.\r\n`);
        askPin(name, tries - 1);
      }).catch(() => bye('Something went wrong, please try again.'));
    });
  };
  const newPin = (name) => {
    w(`\r\n  Pick a PIN (4-8 digits). ${DIM}You'll need it every time you log in.${RESET}\r\n  PIN: `);
    readLine(stream, { mask: true, max: 8, allow: /^\d$/ }, pin => {
      const bad = validPin(pin);
      if (bad) { w(`  ${RED}${bad}.${RESET}\r\n`); return newPin(name); }
      w('  Type it again: ');
      readLine(stream, { mask: true, max: 8, allow: /^\d$/ }, again => {
        if (again !== pin) { w(`  ${RED}Those didn't match.${RESET}\r\n`); return newPin(name); }
        accounts.register(name, pin).then(made => {
          if (!made) return askUser('Someone just took that username. Pick another.');
          w(`\r\n  ${GREEN}Account created! Welcome, ${slug(name)}.${RESET}\r\n`);
          setTimeout(() => done(name), 900);
        }).catch(() => bye("Couldn't save your account right now, please try again."));
      });
    });
  };

  if (suggested && !validUsername(suggested)) {
    header();
    w(`  Username: ${slug(suggested)}\r\n`);
    if (accounts.exists(suggested)) return askPin(suggested, 3);
    w(`\r\n  No account called ${GOLD}${slug(suggested)}${RESET} yet. Create it? (y/n) `);
    return readLine(stream, { max: 1, allow: /^[yYnN]$/ }, yn => (/^y$/i.test(yn) ? newPin(suggested) : askUser()));
  }
  askUser();
}

// Player data lives in <base>/season-N so a new season (SEASON env) is a clean
// slate for everyone, while the SSH host key stays in <base> so clients never see
// a 'host key changed' warning.
function startSsh({ port = 2222, dataDir, wsPort, log = console.log }) {
  const base = dataDir || path.join(require('os').homedir(), '.mini-poker-server');
  const season = String(process.env.SEASON || '1').replace(/[^\w-]/g, '') || '1';
  dataDir = path.join(base, `season-${season}`);
  fs.mkdirSync(dataDir, { recursive: true });
  log(`mini-poker season ${season} · data in ${dataDir}`);
  let sessions = 0;
  const accounts = new Accounts(dataDir);
  // Shared by SSH and the web terminal: log in (or use the remembered key), then run
  // the real game as a child with that account's folder as HOME. `stream` is anything
  // with write/on('data')/exit/end; ctx.pty holds cols/rows; ctx.onChild gets the child.
  const active = new Set(); // accounts playing right now (cloud saves won't overwrite them)
  const host = {
    accounts, dataDir, active,
    get sessions() { return sessions; },
    launch(stream, ctx) {
      let account = null, user = ctx.user || 'guest';
      const { keyId, ip = '?', pty, args = [] } = ctx;
      const go = () => {
        if (stream.mpClosed) return;
        if (!account) {
          const remembered = accounts.byKey(keyId);
          if (remembered) {
            account = remembered;
            stream.write(`\x1b[2J\x1b[H\r\n  ${GOLD}♠ ♥  MINI POKER  ♦ ♣${RESET}\r\n\r\n  Welcome back, ${GOLD}${accounts.display(remembered)}${RESET}! ${DIM}(this ${ctx.web ? 'browser' : 'computer'} is remembered)${RESET}\r\n`);
            return setTimeout(go, 900);
          }
          return login(stream, accounts, RESERVED.has(slug(user)) ? '' : user, name => { account = name; try { if (keyId) accounts.linkKey(keyId, name); } catch {} go(); }, ip);
        }
        if (sessions >= MAX_SESSIONS) { stream.write('\r\n  The poker room is full right now. Try again in a minute!\r\n\r\n'); stream.exit(0); stream.end(); return; }
        const id = accounts.homeId(account);
        user = accounts.display(account);
        const home = path.join(dataDir, 'players', id);
        try { fs.mkdirSync(home, { recursive: true }); } catch {}
        sessions++;
        const acctId = slug(account); active.add(acctId);
        const child = spawn(process.execPath, [BIN, ...args], {
          stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
          env: {
            PATH: process.env.PATH, HOME: home, TERM: pty.term || 'xterm-256color', COLORTERM: 'truecolor',
            HOLDEM_REMOTE: '1', HOLDEM_PLAYERS_DIR: path.join(dataDir, 'players'), HOLDEM_SSH_USER: safe(user), HOLDEM_SSH_NAME: String(user).replace(/[^\w .'-]/g, '').slice(0, 14), HOLDEM_SHARE: process.env.PUBLIC_SSH || 'ssh -t -p ' + port + ' play@localhost', HOLDEM_SERVER: `ws://127.0.0.1:${wsPort}`,
            COLUMNS: String(pty.cols || 80), LINES: String(pty.rows || 24),
            ...(ctx.web ? { HOLDEM_WEB: '1' } : {}),
          },
        });
        if (ctx.onChild) ctx.onChild(child);
        const via = ctx.web ? 'web' : 'ssh';
        log(`${via}: ${user} (${id}) connected · ${sessions} playing`);
        stream.pipe ? stream.pipe(child.stdin) : stream.on('data', d => { try { child.stdin.write(d); } catch {} });
        child.stdout.on('data', d => stream.write(d));
        child.stderr.on('data', d => log(`${via} child:`, String(d).slice(0, 400)));
        child.stdin.on('error', () => {});
        let ended = false;
        const done = code => {
          if (ended) return;
          ended = true;
          sessions--; active.delete(acctId);
          log(`${via}: ${user} left · ${sessions} playing`);
          try { stream.exit(typeof code === 'number' ? code : 0); stream.end(); } catch {}
        };
        child.on('exit', done);
        child.on('error', e => { log(`${via}: could not start game:`, e.message); done(1); });
        stream.on('close', () => { try { child.kill('SIGTERM'); } catch {} });
      };
      go();
    },
  };
  const server = new Server({ hostKeys: [hostKey(base)], banner: undefined, ident: 'mini-poker' }, (client, cinfo) => {
    let user = 'guest', keyId = null;
    const ip = (cinfo && cinfo.ip) || '?';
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
        const launch = (stream, args) => host.launch(stream, {
          args, ip, keyId, user, pty,
          onChild: c => { child = c; },
        });
        // accept() returns nothing if the session is ending or already has a shell/exec
        // (a second request); touching that undefined stream would crash the server
        const track = stream => { if (stream) stream.once('close', () => { stream.mpClosed = true; }); return stream; };
        session.on('shell', acc => { const stream = track(acc()); if (stream) launch(stream, []); });
        session.on('exec', (acc, rej, info) => {
          const stream = track(acc());
          if (!stream) return;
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
    server.listen(port, '0.0.0.0', () => { log(`mini-poker SSH listening on :${port}`); server.host = host; resolve(server); });
  });
}

module.exports = { startSsh, login };
