'use strict';
// The Mini Poker website + its JSON API, served by the game server.
// Pages are rendered here (one URL per page); the browser scripts in /web/assets
// add the live parts (real game recordings, leaderboards, the Card Studio).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

const WEB = path.join(__dirname, '..', '..', 'web');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const VERSION = () => require('../../package.json').version;
const P = require('../profile'); // achievement and challenge counts on the site stay true
const ITCH_URL = () => process.env.ITCH_URL || ''; // the itch.io page, once it exists
const GITHUB = 'https://github.com/Clujkeebs/mini-poker';

// ── recordings of the real game (generated in child processes, cached on disk) ──
const { cacheFile } = require('./demo');
const recs = { demo: null, screens: null, packed: new Map() };
let genBusy = false, genAt = 0;
function loadRecordings() {
  const read = f => { try { const st = fs.statSync(f); return { at: st.mtimeMs, data: JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch { return null; } };
  const d = read(cacheFile('demo.json')), s = read(cacheFile('screens.json'));
  if (d) recs.demo = d; if (s) recs.screens = s;
  recs.packed.clear();
  const stale = x => !x || Date.now() - x.at > 6 * 3600e3 || x.data.version !== VERSION(); // re-record after every release
  if ((stale(recs.demo) || stale(recs.screens)) && !genBusy && Date.now() - genAt > 30 * 60e3 && !process.env.MP_NO_RECORD) {
    genBusy = true; genAt = Date.now(); // at most one attempt per half hour, even if a recording fails
    const run = (file, next) => { try { const p = spawn(process.execPath, [path.join(__dirname, file), '--gen'], { stdio: 'ignore', env: Object.assign({}, process.env) }); p.on('exit', next); p.on('error', next); } catch { next(); } };
    run('demo.js', () => run('screens.js', () => { genBusy = false; loadRecordings(); }));
  }
}
// Unchanged rows between frames are sent as 0 (the player keeps the previous row).
function delta(frames) {
  let prev = null;
  return frames.map(f => {
    const rows = f.rows.map((r, i) => { const j = JSON.stringify(r); const same = prev && prev[i] === j; return same ? 0 : r; });
    prev = f.rows.map(r => JSON.stringify(r));
    return Object.assign({}, f, { rows });
  });
}
function packed(key, build) {
  let p = recs.packed.get(key);
  if (!p) { const obj = build(); if (!obj) return null; const raw = Buffer.from(JSON.stringify(obj)); p = { raw, gz: zlib.gzipSync(raw, { level: 9 }) }; recs.packed.set(key, p); }
  return p;
}

// ── helpers ──
function send(req, res, code, type, body, cache = 'no-cache') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  const gz = buf.length > 1200 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const out = gz ? zlib.gzipSync(buf) : buf;
  res.writeHead(code, Object.assign({ 'content-type': type, 'cache-control': cache, 'content-length': out.length, 'x-content-type-options': 'nosniff' }, gz ? { 'content-encoding': 'gzip', vary: 'Accept-Encoding' } : {}));
  res.end(req.method === 'HEAD' ? undefined : out);
}
const json = (req, res, code, obj) => send(req, res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
function sendPacked(req, res, p) {
  const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const body = gz ? p.gz : p.raw;
  res.writeHead(200, Object.assign({ 'content-type': 'application/json', 'cache-control': 'public, max-age=300', 'content-length': body.length }, gz ? { 'content-encoding': 'gzip', vary: 'Accept-Encoding' } : {}));
  res.end(body);
}
function cookie(req, name) { const m = new RegExp('(?:^|;\\s*)' + name + '=([^;]+)').exec(String(req.headers.cookie || '')); return m ? decodeURIComponent(m[1]) : ''; }
function readBody(req, max, cb) {
  // JSON only: a cross-site form can't send application/json without a CORS preflight,
  // which this server never grants, so POSTs are safe from CSRF with SameSite cookies.
  if (!/application\/json/.test(String(req.headers['content-type'] || ''))) { cb(null, 'json only'); return; }
  let body = ''; req.on('data', d => { body += d; if (body.length > max) req.destroy(); });
  req.on('end', () => { let j = null; try { j = JSON.parse(body); } catch {} cb(j); });
}
const isLoopback = req => { const a = (req.socket && req.socket.remoteAddress) || ''; return /^(127\.|::1$|::ffff:127\.)/.test(a) && !req.headers['x-forwarded-for']; };

// ── page shell ──
const NAV = [['/games', 'Games'], ['/academy', 'Academy'], ['/leaderboard', 'Leaderboard'], ['/studio', 'Card Studio'], ['/store', 'Store'], ['/faq', 'FAQ']];
const SITE_URL = 'https://mini-poker.up.railway.app';
function layout({ title, desc, active, body, scripts = [], head = '' }) {
  const v = VERSION();
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? title + ' · Mini Poker' : "Mini Poker: the casino that lives in your terminal")}</title>
<meta name="description" content="${esc(desc || "Free Texas Hold'em, Spin & Go jackpots, blackjack and 22 casino games in your terminal. One command to install. Play bots or your friends.")}">
<meta property="og:title" content="${esc(title || 'Mini Poker')}"><meta property="og:description" content="${esc(desc || 'The casino that lives in your terminal.')}"><meta property="og:image" content="${SITE_URL}/og.svg"><meta property="og:type" content="website">${active === '/' ? `<link rel="canonical" href="${SITE_URL}/"><meta property="og:url" content="${SITE_URL}/">` : ''}<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#08090f">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css?v=${esc(v)}">
${head}
</head><body data-page="${esc(active || '')}">
<header class="top"><div class="wrap topin">
  <a class="brand" href="/" aria-label="Mini Poker home"><span class="w">♠\uFE0E</span> MINI POKER</a>
  <nav class="tabs" aria-label="Main">${NAV.map(([href, label]) => `<a href="${href}" class="tab${active === href ? ' on' : ''}">${label}</a>`).join('')}</nav>
  <a class="btn sm" href="/play">Play free</a>
  <button class="burger" aria-label="Menu" aria-expanded="false" onclick="this.setAttribute('aria-expanded', document.body.classList.toggle('navopen'))">☰</button>
</div></header>
<main>${body}</main>
<footer class="foot"><div class="wrap footin">
  <div><span class="brand-suit">♠</span> Mini Poker v${esc(v)} · made by Clujkeebs<br><span class="dim">Play money only: chips can't be bought, sold or cashed out.</span></div>
  <div class="footlinks"><a href="/games">Games</a><a href="/academy">Academy</a><a href="/leaderboard">Leaderboard</a><a href="/studio">Card Studio</a><a href="/store">Store</a><a href="/sponsor">Sponsor</a><a href="/faq">FAQ</a>${ITCH_URL() ? `<a href="${esc(ITCH_URL())}">itch.io</a>` : ''}<a href="${GITHUB}">GitHub</a><a href="${esc(CONTACT())}">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div>
  ${SPONSOR() ? `<div class="presented">Presented by ${SPONSOR().url ? `<a href="${esc(SPONSOR().url)}" rel="sponsored noopener">${esc(SPONSOR().name)}</a>` : esc(SPONSOR().name)}</div>` : ''}
</div></footer>
<div class="cookiebar" id="cookiebar" hidden><p>One cookie keeps you logged in. No ads, no tracking. <a href="/privacy">Privacy</a></p><button class="btn sm" id="cookieok">OK</button></div>
<div class="toast" id="toast"></div>
<script src="/assets/card.js?v=${esc(v)}"></script>
<script src="/assets/site.js?v=${esc(v)}"></script>
${scripts.map(s => `<script src="/assets/${s}?v=${esc(v)}"></script>`).join('\n')}
</body></html>`;
}

const INSTALL = `
<div class="install" id="install"><span class="boxt">install</span>
  <div class="itabs" role="tablist">
    <button role="tab" aria-selected="true" data-cmd="curl -fsSL https://mini-poker.up.railway.app/install | sh" data-then="Then open a new terminal and type">macOS / Linux</button>
    <button role="tab" aria-selected="false" data-cmd="irm https://mini-poker.up.railway.app/install.ps1 | iex" data-then="In PowerShell. Then open a new window and type">Windows</button>
    <button role="tab" aria-selected="false" data-cmd="ssh -t -p 53121 play@iriguchi.proxy.rlwy.net" data-then="No install: it runs on our server. Works on Mac, Linux, Windows 10+" data-nothen="1">SSH (no install)</button>
    <button role="tab" aria-selected="false" data-cmd="npx mini-poker" data-then="Have Node.js 18+? Run it straight from npm" data-nothen="1">npx</button>
  </div>
  <div class="icmd"><span class="prompt">$</span><code id="cmd">curl -fsSL https://mini-poker.up.railway.app/install | sh</code><button class="btn sm" id="copy">Copy</button></div>
  <div class="ithen"><span id="then">Then open a new terminal and type</span> <code class="kbd" id="thencmd">mini poker</code></div>
</div>`;

const SCENES = [['poker', 'Hold\'em'], ['menu', 'Menu'], ['slots', 'Slots'], ['crash', 'Crash'], ['blackjack', 'Blackjack'], ['plinko', 'Plinko'], ['mines', 'Mines'], ['casino', 'Casino floor']];

function terminal(id, { scenes = SCENES, title = 'mini poker', autoplay = true, single = null } = {}) {
  return `<figure class="term" id="${id}" data-scenes="${esc(JSON.stringify(scenes.map(s => s[0])))}"${single ? ` data-single="${esc(single)}"` : ''}${autoplay ? ' data-auto="1"' : ''}>
  <div class="termbar"><i></i><i></i><i></i><span class="termtitle">${esc(title)}</span><span class="live"><b></b>rec · real gameplay</span></div>
  <div class="termscreen"><canvas></canvas><div class="termload">dealing…</div></div>
  ${single ? '' : `<figcaption class="scenes">${scenes.map(([k, l], i) => `<button data-scene="${k}"${i === 0 ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</figcaption>`}
</figure>`;
}


// ── play in the browser: nothing but the terminal, running the real game ──
// server: set for the itch.io build, which runs on itch's domain and talks to ours
function playPage({ server = '' } = {}) {
  const v = esc(VERSION()), base = esc(server);
  const XT = 'https://cdn.jsdelivr.net/npm/@xterm';
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>mini-poker</title>
<meta name="description" content="Mini Poker in your browser: the exact terminal game, running live. Same account and save as SSH and the terminal app.">
<meta name="theme-color" content="#0c0c0c">
<link rel="icon" href="${base}/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${XT}/xterm@5.5.0/css/xterm.css">
<style>
html,body{height:100%;margin:0;background:#0c0c0c;overflow:hidden}
#term{position:fixed;inset:0;padding:2px}
#term .xterm{height:100%}
#term .xterm-viewport{background:#0c0c0c!important;overflow:hidden!important}
#msg{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font:14px/1.6 Menlo,Monaco,Consolas,monospace;color:#c8c8c8;background:#0c0c0c;padding:10px 16px;border:1px solid #333;white-space:pre;z-index:5}
#msg[hidden]{display:none}
#pad{display:none;position:fixed;left:0;right:0;bottom:0;gap:4px;padding:6px;justify-content:center;flex-wrap:wrap;background:#0c0c0c;border-top:1px solid #222;z-index:4}
body.touch #pad{display:flex}body.touch #term{bottom:58px}
#pad button{min-width:42px;height:40px;border:1px solid #333;background:#111;color:#ddd;font:13px Menlo,Monaco,Consolas,monospace;touch-action:manipulation;border-radius:4px}
#pad button.hit{background:#ddd;color:#000}
</style></head><body>
<div id="term"></div>
<div id="msg" hidden></div>
<div id="pad">
  <button data-k="esc">esc</button><button data-k="1">1</button><button data-k="2">2</button><button data-k="3">3</button><button data-k="4">4</button><button data-k="5">5</button>
  <button data-k="left">←</button><button data-k="up">↑</button><button data-k="down">↓</button><button data-k="right">→</button>
  <button data-k="space">space</button><button data-k="enter">enter</button>
</div>
<script src="${XT}/xterm@5.5.0/lib/xterm.js"></script>
<script src="${XT}/addon-fit@0.10.0/lib/addon-fit.js"></script>
<script src="${XT}/addon-webgl@0.18.0/lib/addon-webgl.js"></script>
${server ? `<script>window.MP_SERVER = ${JSON.stringify(server)};</script>` : ''}
<script src="${base}/assets/play.js?v=${v}"></script>
</body></html>`;
}

// ── pages ──
// The logo is the game's own: the same letters and colors as the sign-in screen (src/net/loginui.js),
// drawn as solid terminal cells (1 wide, 2 tall) so the blocks join exactly like they do in a terminal.
const GAME = require('./loginui');
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
function gameLogo() {
  const L = GAME.LOGO, w = L[0].length, rects = [];
  L.forEach((row, r) => { const col = hex(GAME.mix(GAME.C.gold, GAME.C.gold2, r / 4)); [...row].forEach((ch, x) => { if (ch !== ' ') rects.push(`<rect x="${x}" y="${r * 2}" width="1.02" height="2.04" fill="${col}"/>`); }); });
  const suits = [['♠', GAME.C.white], ['♥', GAME.C.red], ['♦', GAME.C.red], ['♣', GAME.C.white]];
  return `<div class="logo"><svg viewBox="0 0 ${w} 10" role="img" aria-label="Mini Poker" shape-rendering="crispEdges">${rects.join('')}</svg>` +
    `<div class="logosuits" aria-hidden="true">${suits.map(([s, c]) => `<b style="color:${hex(c)}">${s}︎</b>`).join('')}</div></div>`;
}

// live numbers for the homepage, all counted from the server's own data
function stats(ctx) {
  const rows = ctx && ctx.board ? ctx.board.all() : [];
  if (!rows.length) return '';
  const crews = ctx.cards ? new Set(rows.map(r => (ctx.cards.publicCard(r.id) || {}).tag).filter(Boolean)).size : 0;
  const hands = rows.reduce((a, r) => a + (r.hands || 0), 0);
  const n = v => Number(v).toLocaleString('en-US');
  const items = [[n(rows.length), 'players this season'], [n(hands), 'hands played'], ...(crews ? [[n(crews), crews === 1 ? 'crew' : 'crews']] : []), ['1,000', 'levels · 10 ranks'], [n(P.ACHIEVEMENTS.length), 'achievements'], ['22', 'casino games']];
  return `<section class="statstrip" aria-label="Mini Poker in numbers"><div class="wrap"><ul>${items.map(([v, l]) => `<li><b>${v}</b><span>${l}</span></li>`).join('')}</ul></div></section>`;
}

function home(ctx) {
  const suit = (s, red) => `<span class="suit${red ? ' red' : ''}" aria-hidden="true">${s}\uFE0E</span>`;
  const G = [
    ['♠', 0, '/games#poker', "Texas Hold'em career", "Everyone gets two private cards and shares five on the table. Make the best five-card hand, or make everyone else fold. Start in The Basement and work up to the Billionaire's Yacht."],
    ['♥', 1, '/games#spin', 'Spin &amp; Go', 'A fast three-player tournament. Before the first card, a wheel sets the prize: usually 2× your buy-in, once in a while 1000×. Buy-ins from $1,000 up to the $1,000,000 Million Spin.'],
    ['♣', 0, '/games#spin', 'Sit &amp; Go', 'Six players, one table. The blinds (the forced bets) grow every few hands, so someone has to act. The top three get paid.'],
    ['♦', 1, '/games#casino', 'The casino floor', 'Blackjack with a coach, roulette, baccarat, three slot machines, Crash, Plinko, Mines and nine more.'],
    ['♠', 0, '/games#friends', 'Play with friends', 'Open a private table and send a six-letter room code. Bots fill the empty seats.'],
    ['♥', 1, '/academy', 'Poker Academy', 'Five-minute daily lessons. The coach watches your real hands and tells you what to fix.'],
  ];
  return layout({ active: '/', scripts: ['term.js'], body: `
<section class="hero"><div class="wrap heroin">
  <div class="herotext">
    ${gameLogo()}
    <h1>Free Texas Hold'em that runs in your terminal.</h1>
    <p class="lede">Play poker against bots with real personalities, or against your friends with a room code. There are 22 casino games on the side. It's all play money, so there's nothing to lose.</p>
    <div class="row"><a class="btn" href="/play">Play in your browser</a><a class="btn ghost" href="#start">Install it</a></div>
    ${(n => (n > 0 ? `<p class="dim small proof">★ <b>${n.toLocaleString('en-US')} player${n === 1 ? '' : 's'}</b> on this season's <a href="/leaderboard">leaderboard</a> · free, no ads, no tracking · <a href="${GITHUB}">source on GitHub</a></p>` : ''))(ctx && ctx.board ? ctx.board.all().length : 0)}
  </div>
  <div class="heroterm">${terminal('heroterm')}</div>
</div></section>

${stats(ctx)}

<section class="band" id="start"><div class="wrap split">
  <div>
    <h2>Up and running in a minute.</h2>
    <ol class="steps3">
      <li><b>Copy the line for your computer.</b> It needs no admin rights and brings its own Node.js.</li>
      <li><b>Paste it into a terminal</b> and press Enter. On a Mac that's the Terminal app. On Windows it's PowerShell.</li>
      <li><b>Open a new terminal and type <code>mini poker</code>.</b> It updates itself from then on.</li>
    </ol>
  </div>
  <div>${INSTALL}<p class="dim small">Rather not install anything? <a href="/play">Play in your browser</a> or use the SSH tab. It's the same game.</p></div>
</div></section>

<section class="band"><div class="wrap">
  <h2>What's on the table.</h2>
  <ul class="menu">${G.map(([s, red, href, t, d]) => `<li><a href="${href}">${suit(s, red)}<span><b>${t}</b><span>${d}</span></span></a></li>`).join('')}</ul>
</div></section>

<section class="band"><div class="wrap split rev">
  <div>${terminal('t-acad', { single: 'academy', scenes: [['academy', 'Academy']], title: 'mini poker · academy' })}</div>
  <div>
    <h2>New to poker? Good.</h2>
    <p class="lede">The Academy teaches you from zero: what beats what, when to fold, and how to read pot odds (the price a call costs against what you can win). You get a skill rating like chess, and it moves as you improve.</p>
    <div class="row"><a class="btn" href="/academy">Tour the Academy</a><a class="btn ghost" href="/leaderboard/skill">Skill leaderboard</a></div>
  </div>
</div></section>

<section class="band"><div class="wrap split">
  <div>
    <h2>Make a name for yourself.</h2>
    <p class="lede">Every player is on one worldwide leaderboard. Join a crew with your friends in the game (<b>Profile → Crew</b>) and climb the <a href="/leaderboard/crews">Crews board</a> together. Then design your player card in the <a href="/studio">Card Studio</a> with colors, an emblem, and the felts and card backs you've unlocked.</p>
    <form class="lbfind" action="/leaderboard" method="get" role="search"><label for="findme">Find your rank</label><input id="findme" name="q" type="search" placeholder="Your player name" autocomplete="off" required><button class="btn sm" type="submit">Find</button></form>
    <div class="row"><a class="btn" href="/leaderboard">See the leaderboard</a><a class="btn ghost" href="/leaderboard/crews">Crews board</a></div>
  </div>
  <div class="podium" id="podium"><div class="skeleton">Loading the top players…</div></div>
</div></section>

<section class="band alt" id="new"><div class="wrap">
  <h2>Just added.</h2>
  <ul class="menu">
    <li><a href="/games#progress">${suit('✦', 1)}<span><b>1,000 levels and ranks</b><span>Climb from Bronze to Mythic: ten ranks, each with three divisions, and a super or MEGA spin for every rank up.</span></span></a></li>
    <li><a href="/games#progress">${suit('✦', 1)}<span><b>Prestige</b><span>Hit level 100 and start again from level 1 with a ✦ star by your name. You keep your chips and unlocks, earn 10% more XP per star, and get mega spins. Up to 10 stars.</span></span></a></li>
    <li><a href="/leaderboard/crews">${suit('♣', 0)}<span><b>Crews</b><span>Pick a 2-4 letter tag in the game. Everyone with the same tag is one crew, and your chips count toward its total on the Crews board.</span></span></a></li>
    <li><a href="/games#progress">${suit('♦', 1)}<span><b>${P.UNLOCKS.filter(u => !u.supporter).length} felts and card backs</b><span>17 new ones for levels 50 to 100, prestige and big achievements, each shown off with a full-screen reveal when you unlock it.</span></span></a></li>
    <li><a href="/games#progress">${suit('♠', 0)}<span><b>Livelier wins</b><span>Spin All spins every wheel at once and counts your prize up. Level-ups get a banner with your new level in giant numbers.</span></span></a></li>
  </ul>
</div></section>

<section class="band cta"><div class="wrap ctain">
  <h2>Pull up a chair.</h2>
  <p class="lede">Free forever. Play money only: chips can't be bought, sold or cashed out.</p>
  <div class="row center"><a class="btn big" href="/play">Play in your browser</a>${ITCH_URL() ? `<a class="btn big ghost" href="${esc(ITCH_URL())}">Get it on itch.io</a>` : `<a class="btn big ghost" href="${GITHUB}">Star it on GitHub</a>`}</div>
</div></section>`, head: '<script>window.MP_HOME=1</script>' });
}

function games() {
  const block = (id, kicker, title, text, list, term) => `
<section class="band${id === 'casino' || id === 'friends' ? ' alt' : ''}" id="${id}"><div class="wrap split${term ? '' : ' one'}">
  <div><div class="sechead left"><span class="kicker">${kicker}</span><h2>${title}</h2></div><p class="lede">${text}</p>${list ? `<ul class="ticks">${list.map(l => `<li>${l}</li>`).join('')}</ul>` : ''}</div>
  ${term || ''}
</div></section>`;
  return layout({ title: 'Games', active: '/games', scripts: ['term.js'], desc: "Hold'em cash games, Sit & Go, Spin & Go jackpots, blackjack and 22 casino games.", body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Games</span><h1>Every game, recorded live.</h1><p class="lede">These aren't mockups. Each screen below is the real game, drawn by its own code and recorded on our server.</p></div></section>
${block('poker', 'Poker · Career', "Cash games from The Basement to the Yacht.", 'Start with $10,000 and climb through five venues. The bots have personalities (Tight, TAG, Maniac, Loose, Pro) and play with Monte-Carlo equity and pot odds. They get tougher as the stakes rise.', ['Full No-Limit rules: side pots, split pots, min-raises', 'Poker coach (G), pot-odds helper and live win-odds meter', 'Fold and you see what everyone else had', 'TV-style all-in equity'], terminal('t-poker', { scenes: [['poker', "Hold'em"]], single: 'poker', title: 'mini poker · cash game' }))}
${block('spin', 'Tournaments', 'Sit &amp; Go, Bounties, Freerolls, and Spin &amp; Go jackpots up to the <em>Million Spin</em>.', 'Six-max Sit &amp; Go tournaments pay the top three. In a Spin &amp; Go, three players buy in and a wheel decides the prize: 2× most of the time, 1000× if the poker gods smile. There are three Spin levels: $1,000, the $25,000 High Roller Spin, and the $1,000,000 Million Spin on its own gold table. In a Bounty Sit &amp; Go, every player you knock out pays you on the spot. Broke? The Turbo Freeroll is free.', ['Spin &amp; Go at $1K, $25K and $1M buy-ins', 'Bounty Sit &amp; Go: get paid for every knockout', 'Tournament record: wins, profit, ROI, biggest Spin'], null)}
${block('casino', 'Casino', '22 games on one floor.', 'Table games: Dragon Tiger, Red Dog, Blackjack (with a coach and side bets), Roulette, Baccarat, Three Card Poker, Casino War, Video Poker, Sic Bo, Big Wheel and the Derby. Instant games: three slot machines, Crash, Plinko, Dice, Limbo, Vault Cases, Mines, Hi-Lo, Keno, Tower and Scratchers.', null, terminal('t-casino', { scenes: [['slots', 'Slots'], ['crash', 'Crash'], ['blackjack', 'Blackjack'], ['plinko', 'Plinko'], ['mines', 'Mines'], ['videopoker', 'Video Poker'], ['roulette', 'Roulette'], ['casino', 'Lobby']], title: 'mini poker · casino' }))}
${block('friends', 'Multiplayer', 'Your friends, one room code.', 'Create a private table and share the 6-letter code, or sit at the public table with whoever is online. There\'s chat and reconnects, and bots fill empty seats. On the same Wi-Fi, one person can host with no internet at all.', ['<code>npx mini-poker host</code> · create a table', '<code>npx mini-poker join K7QX</code> · join one', 'Online blackjack tables too'], null)}
${block('progress', 'Progress', 'Levels, achievements, unlockables.', `Climb 1,000 levels and ten ranks, from Bronze to Mythic, with titles from Fish to The One. From level 100 you can prestige up to 10 times for a ✦ star by your name. There are ${P.ACHIEVEMENTS.length} achievements (${P.ACHIEVEMENTS.filter(a => a.hidden).length} of them hidden), ${P.CHALLENGES.length} daily challenges, a daily lucky wheel, and ${P.UNLOCKS.filter(u => !u.supporter).length} felts and card backs to unlock. Every one of them can go on your <a href="/studio">player card</a>.`, null, terminal('t-menu', { scenes: [['menu', 'Menu']], single: 'menu', title: 'mini poker' }))}
`});
}

const LB = [['richest', 'bankroll', 'Richest'], ['net', 'net', 'Net won'], ['level', 'level', 'Level'], ['pots', 'biggestPot', 'Biggest pot'], ['tourneys', 'sngWins', 'Tourney wins'], ['casino', 'casinoBig', 'Casino win'], ['skill', 'rating', 'Skill rating'], ['crews', 'crews', 'Crews']];
function leaderboard(ctx, slug) {
  const cat = LB.find(x => x[0] === slug) || LB[0];
  return layout({ title: `Leaderboard · ${cat[2]}`, active: '/leaderboard', scripts: ['leaderboard.js'], body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Worldwide · season 1</span><h1>The leaderboard.</h1><p class="lede">${cat[0] === 'crews' ? 'A crew is every player wearing the same tag. Their chips add up here. Every crew needs its invite code to join: in public crews any member can share it, in private crews only the captain has it. Join or start one in the game: <b>Profile → Crew</b>.' : 'Everyone who plays, installed or over SSH, on one board. Click a player to see their card. ✦ = prestige stars, ★ = Supporter.'}</p></div></section>
<section class="band tight"><div class="wrap">
  <nav class="subtabs">${LB.map(([s, , l]) => `<a href="/leaderboard/${s}" class="${s === cat[0] ? 'on' : ''}">${l}</a>`).join('')}</nav>
  <form class="lbfind" role="search" action="" onsubmit="return false"><label for="lbq">${cat[0] === 'crews' ? 'Find a crew' : 'Find a player'}</label><input id="lbq" name="q" type="search" autocomplete="off" placeholder="${cat[0] === 'crews' ? 'Crew tag, e.g. ACES' : 'Player name'}"></form>
  <div class="lb" id="lb" data-cat="${cat[1]}"><div class="skeleton">Loading…</div></div>
</div></section>` });
}

function player(ctx, pid) {
  return layout({ title: 'Player', active: '/leaderboard', scripts: ['player.js'], body: `
<section class="band"><div class="wrap"><div class="pp" id="pp" data-pid="${esc(pid)}"><div class="skeleton">Loading player…</div></div></div></section>` });
}

function studio() {
  return layout({ title: 'Card Studio', active: '/studio', scripts: ['studio.js'], desc: 'Design your Mini Poker player card: tag, colors, emblem, felt and card back.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Card Studio</span><h1>Design your player card.</h1><p class="lede">Your card shows up on the leaderboards, here and in the game. Use the felts and card backs you've unlocked by playing.</p></div></section>
<section class="band tight"><div class="wrap"><div id="studio"><div class="skeleton">Loading…</div></div></div></section>` });
}

function store() {
  // The free game and its optional tips are not the cosmetic product.
  const listing = 'https://clutch-assets.itch.io/mini-poker';
  const pack = (process.env.ITCH_SUPPORT_URL || '').trim();
  const slug = url => url.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  const itch = process.env.ITCH_API_KEY && process.env.ITCH_GAME_ID &&
    /^https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9-]+\/?$/i.test(pack) &&
    slug(pack) !== slug(listing) && slug(pack) !== slug(ITCH_URL());
  const stripe = !!process.env.SUPPORT_URL, available = itch || stripe;
  return layout({ title: 'Store', active: '/store', scripts: ['store.js'], desc: 'Mini Poker is free to play. Check Supporter Pack availability or redeem a code.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Store</span><h1>Keep the tables open.</h1><p class="lede">Mini Poker is free to play. The Supporter Pack changes the look of the game. Chips are never for sale.</p></div></section>
<section class="band tight"><div class="wrap storegrid">
  <div class="pack">
    <div class="packtop"><span class="kicker">One-time · forever</span><h2>Supporter Pack</h2>${available ? `<div class="price">${esc(process.env.SUPPORT_PRICE || '$4.99')}</div>` : '<p><b>Coming soon.</b> The pack is not available to buy yet.</p>'}</div>
    <ul class="ticks gold">
      <li><b>4 exclusive felts</b>: Black Diamond, Aurora, Velvet Noir, Casino Royale</li>
      <li><b>4 exclusive card backs</b>: VIP Gold, Holographic, Midnight Star, Ember</li>
      <li><b>Premium card frames</b> in the Card Studio: Gold foil, Holo, Neon, Inferno</li>
      <li><b>Premium emblems</b> and a <b>5-letter tag</b></li>
      <li>A gold <b>★</b> next to your name on every leaderboard</li>
    </ul>
    ${available ? `<div class="buy">
      ${itch ? `<a class="btn big" href="${esc(pack)}">Buy on itch.io</a>` : ''}
      ${stripe ? `<a class="btn big ghost" href="${esc(process.env.SUPPORT_URL)}">Pay by card (Stripe)</a>` : ''}
    </div>` : ''}
    <p class="dim small">You can support the <a href="${listing}">free game on itch.io</a>. Optional contributions do not unlock cosmetics.</p>
  </div>
  <div class="redeem" id="redeem">
    <h3>${itch ? 'Already have the pack?' : 'Have a Supporter code?'}</h3>
    <ol class="steps"><li>In the game, open <b>Profile → Card Studio</b> to get a login code, then <a href="/studio">log in here</a>.</li><li>Enter your <b>Supporter code</b>${itch ? ' or your Supporter Pack download link' : ''} below.</li></ol>
    <div id="redeemform" data-itch="${itch ? '1' : '0'}"><div class="skeleton">Checking your login…</div></div>
    <p class="dim small">You can also redeem a code in the game: Profile → Supporter Pack.</p>
  </div>
</div></section>
<section class="band alt"><div class="wrap">
  <div class="sechead"><span class="kicker">More ways to help</span><h2>Free ways count just as much.</h2></div>
  <div class="tiles">
    ${ITCH_URL() ? `<a class="tile" href="${esc(ITCH_URL())}"><span class="tglyph">♥</span><h3>Rate it on itch.io</h3><p>A rating and a comment help more people find the game.</p></a>` : ''}
    <a class="tile" href="${GITHUB}"><span class="tglyph">★</span><h3>Star on GitHub</h3><p>It's open source. Stars put it in front of more developers.</p></a>
    <a class="tile" href="/#install"><span class="tglyph">K7QX</span><h3>Bring a friend</h3><p>Host a private table and send them the install line.</p></a>
    ${process.env.TIP_URL ? `<a class="tile" href="${esc(process.env.TIP_URL)}"><span class="tglyph">$</span><h3>Tip the dev</h3><p>Any amount, any time.</p></a>` : ''}
  </div>
</div></section>` });
}

function faq() {
  const Q = [
    ['Is it really free?', 'Yes. Every game, venue and mode is free. It\'s open source (MIT). The optional Supporter Pack only adds cosmetics.'],
    ['Is this real-money gambling?', 'No. All chips are play money. They can\'t be bought, sold or cashed out, and nothing you buy affects your chips.'],
    ['What is the Poker Academy?', 'A daily course inside the game (main menu → Academy): lessons, endless drills, streaks and a chess-style skill rating. It watches your real decisions at the table, spots leaks like calling without the odds, and builds your workouts around them. <a href="/academy">Take the tour</a>.'],
    ['How is my skill rating calculated?', 'The same way chess.com rates games: the Glicko system. You pick a starting level (400, 800, 1200 or 1600). Every question and every graded decision at the table is a “game” against its difficulty. While your rating is provisional (shown with a ?) it moves a lot; as you play it settles. Take a long break and it loosens up again. The lowest possible rating is 100. Ratings appear on the <a href="/leaderboard/skill">Skill leaderboard</a> after 5 rated answers.'],
    ['How do I start it after installing?', 'Open a new terminal and type <code>mini poker</code>. It updates itself automatically.'],
    ['Do I need admin rights or Node.js?', 'Neither. The installer puts everything in your home folder and downloads its own copy of Node.js if you need one.'],
    ['How do I get on the leaderboard?', 'Just play: your game reports your stats. Set your name in Settings. Then design your card in the <a href="/studio">Card Studio</a>.'],
    ['How do I log in to the Card Studio?', 'In the game, go to <b>Profile → Card Studio</b>. It shows a 6-letter code that works for 10 minutes. Enter it on the <a href="/studio">Card Studio</a> page. There are no passwords.'],
    ['Can I play with friends?', 'Pick <b>Play with friends → Create a private table</b> and share the 6-letter code. On the same Wi-Fi you can host without internet.'],
    ['How do I turn the music off?', 'Settings → Audio has separate switches and volumes for music and sound effects. Press Esc in any game to get there.'],
    ['How do I use a Supporter code?', 'Open Profile → Supporter Pack in the game, or sign in and enter your code on the <a href="/store">Store</a> page. The free game download does not unlock cosmetics.'],
    ['How do I uninstall?', 'Delete the <code>~/.mini-poker</code> folder (<code>%USERPROFILE%\\.mini-poker</code> on Windows).'],
  ];
  return layout({ title: 'FAQ', active: '/faq', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">FAQ</span><h1>Questions, answered.</h1></div></section>
<section class="band tight"><div class="wrap faq">${Q.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>` });
}

// ── academy, sponsors, legal ──
const SPONSOR = () => process.env.SPONSOR_NAME ? { name: process.env.SPONSOR_NAME.slice(0, 40), url: process.env.SPONSOR_URL || '', tagline: (process.env.SPONSOR_TAGLINE || '').slice(0, 80) } : null;
const CONTACT = () => process.env.CONTACT_URL || `${GITHUB}/issues/new`;
const SPONSOR_CONTACT = () => process.env.SPONSOR_CONTACT || `${GITHUB}/issues/new?title=Sponsorship%20inquiry`;
function audience(ctx) {
  const rows = ctx.board.all(), week = Date.now() - 7 * 864e5;
  return { players: rows.length, active: rows.filter(r => r.src === 'ssh' || (r.at || 0) > week).length, hands: rows.reduce((a, r) => a + (r.hands || 0), 0), rooms: ctx.rooms() };
}

function academy(ctx) {
  const A = require('../academy');
  return layout({ title: 'Academy', active: '/academy', scripts: ['term.js'], desc: 'Learn poker like a language: daily lessons, drills, streaks and a chess-style skill rating that adapts to how you play.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Poker Academy · in the game</span><h1>Get better every day.</h1><p class="lede">Five minutes a day of lessons and drills, a streak to protect, and a chess-style skill rating. The coach watches your real hands, finds your leaks and moves the lessons that fix them to the front of your course.</p>
  <div class="row"><a class="btn" href="/play">Play free in your browser</a><a class="btn ghost" href="/#install">Install for terminal</a></div>
  <p>Sign in with a username and PIN, or choose a new name to start. On a tablet, tap <b>2</b> on the main menu for Academy. At the level picker, use <b>↑</b> and <b>↓</b>, then tap <b>Enter</b>. Tap <b>Enter</b> again on the first lesson.</p>
</div></section>
<section class="band tight"><div class="wrap split">
  <div>${terminal('t-acad', { single: 'academy', scenes: [['academy', 'Academy']], title: 'mini poker · academy' })}</div>
  <div>
    <ul class="ticks">
      <li><b>${A.LESSONS.length} lessons in ${A.UNITS.length} units</b>: hand rankings, starting hands, position, pot odds, outs, reading the board, bet sizing, tournaments and the mental game.</li>
      <li><b>Endless drills</b> built from real cards: count your outs, price a call, find the nuts, push or fold. No two are the same.</li>
      <li><b>Rated exactly like chess.com</b> (the Glicko system): pick your starting level, watch it move fast while it's provisional, then settle. From Fish to Legend, it moves with every answer and every graded decision at the table.</li>
      <li><b>Every game counts.</b> Poker in every mode and every blackjack move (checked against basic strategy) moves your rating, and you see what you can win or lose before each decision.</li>
      <li><b>Questions on a real table</b>: scenarios show up exactly like a hand you are playing, with every seat labelled.</li>
      <li><b>No confusing slang</b>: button, river, outs and 40 more poker words explained in plain English. Press W anywhere to look one up.</li>
      <li><b>Pro skills</b>: blackjack basic strategy, Hi-Lo card counting, the true count, combos and expected value.</li>
      <li><b>10 hidden casinos</b>, each with its own felt, cards and house rule (straddles, antes, deep stacks, heads-up duels, jackpots), that open up as your skill rating and level grow.</li>
      <li><b>It adapts to you.</b> Call too much? Open too wide? The coach notices, tells you, and builds your daily workout around it.</li>
      <li><b>Hands from your own games</b> come back as quiz questions, so you can fix the mistake you actually made.</li>
      <li><b>Daily goal, streaks and streak freezes</b>, a shared Hand of the Day, chip rewards and achievements.</li>
    </ul>
    <div class="row"><a class="btn ghost" href="/leaderboard/skill">Top skill ratings</a></div>
  </div>
</div></section>
<section class="band alt"><div class="wrap">
  <div class="sechead"><span class="kicker">The course</span><h2>From “what beats a flush” to shoving 8 big blinds.</h2></div>
  <div class="units">${A.UNITS.map((u, i) => `<div class="unit"><span class="unitn">Unit ${i + 1}</span><h3>${esc(u.name)}</h3><ol>${u.lessons.map(l => `<li>${esc(l.title)}</li>`).join('')}</ol></div>`).join('')}</div>
</div></section>
<section class="band"><div class="wrap">
  <div class="sechead"><span class="kicker">Ratings</span><h2>Where do you stand?</h2></div>
  <div class="rtiers">${A.TITLES.map(([r, n], i) => `<div class="rtier"><b>${esc(n)}</b><span>${i ? r + '+' : '< 600'}</span></div>`).join('')}</div>
</div></section>` });
}

function sponsor(ctx) {
  const a = audience(ctx), sp = SPONSOR();
  return layout({ title: 'Sponsor', active: '/sponsor', desc: 'Put your brand in front of developers and terminal fans: sponsor a Mini Poker table, felt or season.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Sponsorship</span><h1>Your brand, at the table.</h1><p class="lede">Mini Poker is a free casino that runs in the terminal. Its players are developers, sysadmins and command-line fans: an audience that skips ads but loves good tools. Sponsorships are tasteful, cosmetic and part of the game.</p></div></section>
<section class="band tight"><div class="wrap">
  <div class="stats4">
    <div><b>${fmt(a.players)}</b><span>players ranked</span></div>
    <div><b>${fmt(a.active)}</b><span>active this week</span></div>
    <div><b>${fmt(a.hands)}</b><span>hands played</span></div>
    <div><b>${fmt(a.rooms)}</b><span>tables live right now</span></div>
  </div>
  <p class="dim small center">Live numbers from the game server. Updated every time you load this page.</p>
</div></section>
<section class="band alt"><div class="wrap">
  <div class="sechead"><span class="kicker">Packages</span><h2>Pick a seat.</h2></div>
  <div class="tiers">
    <div class="tier"><span class="kicker">Starter</span><h3>Website sponsor</h3><div class="price">$50<small>/mo</small></div><ul class="ticks"><li>Your logo and link in the site footer and on this page</li><li>“Presented by” line on the game's main menu</li><li>A thank-you in the release notes</li></ul></div>
    <div class="tier hot"><span class="kicker">Most popular</span><h3>Sponsored felt</h3><div class="price">$150<small>/mo</small></div><ul class="ticks gold"><li>A table felt in your colors with your name, unlockable by every player</li><li>Shown on the leaderboards when players equip it</li><li>Everything in Starter</li></ul></div>
    <div class="tier"><span class="kicker">Headline</span><h3>Season sponsor</h3><div class="price">$400<small>/season</small></div><ul class="ticks"><li>The leaderboard season carries your name (“The Acme Season”)</li><li>A branded venue: “The Acme Lounge” in the career mode</li><li>Prizes for the top players, announced in the game</li><li>Everything in Sponsored felt</li></ul></div>
  </div>
  <div class="row center"><a class="btn big" href="${esc(SPONSOR_CONTACT())}">Get in touch</a></div>
  <p class="dim small center">Want something custom (a private tournament for your community, a Discord table)? Ask.</p>
</div></section>
<section class="band"><div class="wrap split">
  <div><div class="sechead left"><span class="kicker">House rules</span><h2>What we won't do.</h2></div>
    <ul class="ticks"><li><b>No real-money gambling, betting or crypto-casino sponsors.</b> Mini Poker is play money only, and younger players play it too.</li><li>No pop-ups, trackers or data sharing. Your brand appears in the game's own art style.</li><li>No pay-to-win. Sponsored items are cosmetic, like everything else.</li></ul></div>
  <div class="sponsorbox">${sp ? `<span class="kicker">Current sponsor</span><h3>${sp.url ? `<a href="${esc(sp.url)}" rel="sponsored noopener">${esc(sp.name)}</a>` : esc(sp.name)}</h3><p>${esc(sp.tagline)}</p>` : `<span class="kicker">Current sponsor</span><h3>This spot is open.</h3><p>Be the first brand at the table.</p>`}</div>
</div></section>` });
}

const LEGAL_DATE = 'December 12, 2026';
function privacy() {
  return layout({ title: 'Privacy Policy', active: '/privacy', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Legal</span><h1>Privacy Policy.</h1><p class="lede">Last updated ${LEGAL_DATE}. The short version: we collect as little as possible, we don't sell anything, and there are no ads or trackers.</p></div></section>
<section class="band tight"><div class="wrap legal">
<h2>Who we are</h2><p>Mini Poker (“we”, “us”) is a free terminal game and this website, made by Clujkeebs. Questions about this policy: <a href="${esc(CONTACT())}">contact us</a>.</p>
<h2>What the game stores on your computer</h2><p>Your name, bankroll, stats, achievements, settings and Academy progress are saved in a folder on your own computer (<code>~/.mini-poker</code>). If you play over SSH, the same files are stored on our server under your SSH account name.</p>
<h2>What the game sends to our server</h2><ul>
<li><b>Leaderboard data</b>: a random player id created on your computer, your display name, and game stats (bankroll, level, XP, biggest pot, tournament wins, hands played, casino results, unlocked cosmetics, Academy skill rating and streak). Your name and stats are shown publicly on the leaderboards.</li>
<li><b>Online play</b>: when you join a table with friends, your moves and chat messages pass through our server to the other players. We don't keep chat logs.</li>
<li><b>Update checks</b>: the game asks our server for the latest version.</li></ul>
<h2>What the website stores</h2><ul>
<li><b>One login cookie</b> (<code>mp_s</code>) when you log in to the Card Studio or Store with a code from the game. It's HttpOnly, lasts up to 90 days, and is only used to keep you logged in. We store a hashed copy of it, not the cookie itself.</li>
<li><b>Your player card</b> (tag, colors, motto) if you design one. It's shown publicly.</li>
<li><b>Your cookie-notice choice</b>, saved in your browser's local storage.</li></ul>
<p>We don't use analytics, advertising or tracking cookies.</p>
<h2>Purchases</h2><p>Payments are handled by itch.io (or Stripe, if offered). We never see your card or PayPal details. When you redeem a purchase we check it with the payment provider and store a one-way hash of your download key, linked to your player id, so the same purchase can't unlock other accounts.</p>
<h2>Server logs and IP addresses</h2><p>Our server uses your IP address briefly to prevent abuse (rate limits on logins, redemptions and new leaderboard entries). Our host (Railway) may keep standard request logs. We don't build profiles from them.</p>
<h2>Third parties</h2><p>The website loads fonts from Google Fonts, which receives your IP address and browser details when you visit. itch.io, Stripe and GitHub have their own privacy policies when you visit them.</p>
<h2>Children</h2><p>Mini Poker uses play money only and is not intended for children under 13. We don't knowingly collect information from children under 13. If you believe a child has submitted information, contact us and we'll remove it.</p>
<h2>Your choices</h2><ul><li>Delete <code>~/.mini-poker</code> to erase your local data.</li><li>Ask us to remove your leaderboard entry, player card or purchase record: <a href="${esc(CONTACT())}">contact us</a> with your player name (and your public player id from your player page).</li><li>Depending on where you live (for example the EU, UK or California) you may have rights to access, correct or delete your data. We'll honor those requests.</li></ul>
<h2>Changes</h2><p>If this policy changes we'll update the date at the top. Big changes will be announced in the game.</p>
</div></section>` });
}

function terms() {
  return layout({ title: 'Terms of Service', active: '/terms', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Legal</span><h1>Terms of Service.</h1><p class="lede">Last updated ${LEGAL_DATE}. By playing Mini Poker or using this website you agree to these terms.</p></div></section>
<section class="band tight"><div class="wrap legal">
<h2>1. Play money only</h2><p>Mini Poker is a game of entertainment. Chips, bankrolls, prizes and jackpots are <b>virtual and have no cash value</b>. They can't be bought, sold, traded, transferred or exchanged for money, prizes or anything of value, in or outside the game. Mini Poker is not real-money gambling, and success in it doesn't mean success at real-money gambling.</p>
<h2>2. Who can play</h2><p>You must be at least 13 years old. If you're under the age of majority where you live, a parent or guardian should review these terms with you.</p>
<h2>3. Your name, tag and card</h2><p>Display names, tags, mottos and chat must not be hateful, harassing, sexual, impersonate someone else, or advertise. We may rename, hide or remove anything that breaks these rules, reset leaderboard entries that look cheated, and block players who abuse the service.</p>
<h2>4. Fair play</h2><p>Don't cheat, edit save files to climb the leaderboard, automate play against other people, attack the server, or try to get around rate limits or purchase checks. Leaderboard positions are for fun and may be reset at any time, for example at the start of a new season.</p>
<h2>5. Supporter Pack and other purchases</h2><p>The Supporter Pack and any other paid items are <b>cosmetic only</b> (felts, card backs, card frames, emblems, a badge and bonus files). They never include chips or gameplay advantages. Purchases are processed by itch.io or Stripe under their terms. Refunds follow the payment provider's policy and the law where you live; if you have a problem with a purchase, <a href="${esc(CONTACT())}">contact us</a>. Cosmetic items are a license to use them in the game, not property, and may change as the game is updated.</p>
<h2>6. Sponsors</h2><p>Some cosmetic items, venues or seasons may carry a sponsor's name. Sponsors don't get access to your data and never offer real-money gambling through the game.</p>
<h2>7. The software</h2><p>The game's source code is published under its open-source license on <a href="${GITHUB}">GitHub</a>, which governs your use of the code. The Mini Poker name, website and artwork are ours.</p>
<h2>8. No warranty</h2><p>Mini Poker is provided “as is”, without warranties of any kind. We don't promise the service will always be available, error-free, or that progress will never be lost. Keep backups of your save folder if it matters to you.</p>
<h2>9. Limitation of liability</h2><p>To the fullest extent allowed by law, we aren't liable for any indirect or consequential damages, or for lost data or progress, arising from your use of Mini Poker. If we are liable for anything, our total liability is limited to the amount you paid us in the last 12 months.</p>
<h2>10. Changes and contact</h2><p>We may update these terms; the date at the top shows the latest version, and continuing to play means you accept the changes. Questions? <a href="${esc(CONTACT())}">Contact us</a>. Also see our <a href="/privacy">Privacy Policy</a>.</p>
</div></section>` });
}

function thanks(r) {
  const body = r.ok
    ? `<div class="kicker">Payment confirmed</div><h1>You're a Supporter ★</h1><p class="lede">Thank you for keeping Mini Poker alive. Here's your code:</p>
       <div class="bigcode" id="code">${esc(r.code)}</div><button class="btn" onclick="navigator.clipboard.writeText('${esc(r.code)}');this.textContent='Copied ✓'">Copy code</button>
       <ol class="steps"><li>Redeem it on the <a href="/store">Store</a> page (after logging in), or</li><li>in the game: <b>Profile → Supporter Pack</b>.</li></ol>
       <p class="dim small">This link always shows the same code, so bookmark it.</p>`
    : `<div class="kicker">Hmm</div><h1>Almost there…</h1><p class="lede">${esc(r.error || 'We could not confirm the payment.')}</p><p class="dim">If you were charged, refresh this page in a minute. Stripe can take a moment.</p>`;
  return layout({ title: 'Thank you', body: `<section class="band"><div class="wrap narrow">${body}</div></section>` });
}

function notFound() {
  return layout({ title: 'Not found', body: `<section class="band"><div class="wrap narrow"><div class="kicker">404</div><h1>That card's not in the deck.</h1><p class="lede"><a href="/">Back to the lobby →</a></p></div></section>` });
}

// ── the router ──
function makeSite(ctx) {
  // ctx: { board, supporters, cards, rooms(), clientIp(req), log(...) }
  const { board, supporters, cards } = ctx;
  loadRecordings();
  setInterval(loadRecordings, 3600e3).unref();
  const sid = req => cards.session(cookie(req, 'mp_s'));
  const findByPid = pid => board.all().find(r => cards.pid(r.id) === pid);
  const rankOf = (id) => { board.all(); const s = board.cache.sorted, out = {}; for (const [slug, key] of LB) { if (!s[key]) continue; const i = s[key].findIndex(r => r.id === id); if (i >= 0) out[slug] = i + 1; } return out; };
  const rowOut = r => Object.assign({ pid: cards.pid(r.id), name: r.name, level: r.level, rank: P.rankFor(r.level || 1).name, prestige: r.prestige || 0, bankroll: r.bankroll, net: r.net || 0, biggestPot: r.biggestPot, sngWins: r.sngWins, casinoBig: r.casinoBig != null ? r.casinoBig : r.slotBiggest, hands: r.hands, src: r.src }, { card: cards.publicCard(r.id) });

  return function handle(req, res, url) {
    const m = req.method;
    if (m !== 'GET' && m !== 'HEAD' && m !== 'POST') return false;
    // static files
    if (m !== 'POST') {
      const sm = /^\/(assets\/[\w.-]+|favicon\.svg|og\.svg|robots\.txt)$/.exec(url);
      if (sm) {
        const file = path.join(WEB, sm[1]);
        if (!file.startsWith(WEB)) return false;
        let body; try { body = fs.readFileSync(file); } catch { return false; }
        const ext = path.extname(file);
        send(req, res, 200, { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain' }[ext] || 'application/octet-stream', body, 'public, max-age=600');
        return true;
      }
    }
    // pages
    const html = (body, code = 200) => { send(req, res, code, 'text/html; charset=utf-8', body); return true; };
    if (m !== 'POST') {
      if (url === '/' || url === '/index.html') return html(home(ctx));
      if (url === '/games') return html(games(ctx));
      if (url === '/play') return html(playPage());
      if (url === '/leaderboard') return html(leaderboard(ctx, 'richest'));
      const lm = /^\/leaderboard\/([a-z]+)$/.exec(url); if (lm && LB.some(x => x[0] === lm[1])) return html(leaderboard(ctx, lm[1]));
      const pm = /^\/player\/([\w-]{6,16})$/.exec(url); if (pm) return html(player(ctx, pm[1]));
      if (url === '/studio') return html(studio(ctx));
      if (url === '/store' || url === '/support') return html(store(ctx));
      if (url === '/faq') return html(faq(ctx));
      if (url === '/academy') return html(academy(ctx));
      if (url === '/sponsor' || url === '/sponsors') return html(sponsor(ctx));
      if (url === '/privacy') return html(privacy(ctx));
      if (url === '/terms') return html(terms(ctx));
      // bare terminal for screenshots / store listings: /shot/poker, /shot/slots…
      const sh = /^\/shot\/(\w+)$/.exec(url);
      if (sh) return html(`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/site.css"><style>body{background:#090b14;margin:0;padding:0}body::before{display:none}.term{border-radius:0;border:0;box-shadow:none}.termbar{display:none}</style></head><body>${terminal('s', { single: sh[1], scenes: [[sh[1], sh[1]]] })}<script src="/assets/term.js"></script></body></html>`);
    }
    // API
    if (!url.startsWith('/api/')) return false;
    const q = new URL(req.url, 'http://x').searchParams;
    if (url === '/api/stats') return json(req, res, 200, { version: VERSION(), players: board.all().length, rooms: ctx.rooms() }), true;
    if (url === '/api/sponsor') return json(req, res, 200, { sponsor: SPONSOR() }), true;
    if (url === '/api/catalog') return json(req, res, 200, require('./cards').catalog()), true;
    if (url === '/api/demo') {
      const p = packed('demo', () => recs.demo && { w: recs.demo.data.demo.w, h: recs.demo.data.demo.h, palette: recs.demo.data.demo.palette, hands: recs.demo.data.demo.hands.map(h => ({ venue: h.venue, frames: delta(h.frames) })) });
      if (!p) return json(req, res, 503, { warming: true }), true;
      return sendPacked(req, res, p), true;
    }
    const scm = /^\/api\/screens\/(\w+)$/.exec(url);
    if (scm) {
      const p = packed('s:' + scm[1], () => { const s = recs.screens && recs.screens.data.scenes[scm[1]]; return s && { w: recs.screens.data.w, h: recs.screens.data.h, palette: recs.screens.data.palette, title: s.title, frames: delta(s.frames) }; });
      if (!p) return json(req, res, recs.screens ? 404 : 503, { warming: !recs.screens }), true;
      return sendPacked(req, res, p), true;
    }
    if (url === '/api/leaderboard') {
      const me = sid(req);
      const data = board.top(100, me || '', r => ({ pid: cards.pid(r.id), card: cards.publicCard(r.id) }));
      const tagOf = r => { const c = cards.publicCard(r.id); return c && c.tag ? { tag: c.tag, tagColor: c.tagColor, private: cards.crewOf(c.tag).private } : null; };
      data.crews = board.crews(tagOf, '').crews.map(g => Object.assign(g, { you: undefined }));
      return json(req, res, 200, data), true;
    }
    const pm = /^\/api\/player\/([\w-]{6,16})$/.exec(url);
    if (pm) {
      const r = findByPid(pm[1]);
      if (!r) return json(req, res, 404, { error: 'No such player' }), true;
      return json(req, res, 200, Object.assign(rowOut(r), { ranks: rankOf(r.id), players: board.all().length })), true;
    }
    if (url === '/api/link/start' && m === 'POST') {
      readBody(req, 1000, b => { const r = b ? cards.startLink(b.id, b.name, isLoopback(req)) : { ok: false, error: 'bad request' }; json(req, res, r.ok ? 200 : 400, r); });
      return true;
    }
    if (url === '/api/crew' && m === 'POST') {
      readBody(req, 500, b => { const r = !b ? { ok: false, error: 'bad request' } : b.action ? cards.crewSet(b.id, b.action) : cards.setTag(b.id, b.tag, b.tagColor, isLoopback(req), { code: b.code, private: b.private === true }); if (r.ok) ctx.log('crew', r.tag || '(left)'); json(req, res, r.ok ? 200 : 400, r); });
      return true;
    }
    if (url === '/api/login' && m === 'POST') {
      readBody(req, 500, b => {
        const r = b ? cards.login(b.code, ctx.clientIp(req)) : { ok: false, error: 'bad request' };
        if (!r.ok) return json(req, res, 400, r);
        const secure = /https/.test(String(req.headers['x-forwarded-proto'] || '')) ? '; Secure' : '';
        res.setHeader('set-cookie', `mp_s=${r.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${90 * 86400}${secure}`);
        json(req, res, 200, { ok: true });
      });
      return true;
    }
    if (url === '/api/logout' && m === 'POST') {
      cards.logout(cookie(req, 'mp_s'));
      res.setHeader('set-cookie', 'mp_s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
      return json(req, res, 200, { ok: true }), true;
    }
    if (url === '/api/me') {
      const id = sid(req);
      if (!id) return json(req, res, 200, { loggedIn: false }), true;
      const r = board.all().find(x => x.id === id);
      return json(req, res, 200, Object.assign(r ? rowOut(r) : { name: 'Player', level: 1, bankroll: 0 }, { loggedIn: true, pid: cards.pid(id), vip: supporters.isSupporter(id), card: cards.card(id), hasCard: cards.hasCard(id), owned: [...cards.owned(id)], ranks: rankOf(id) })), true;
    }
    if (url === '/api/me/card' && m === 'POST') {
      const id = sid(req);
      if (!id) return json(req, res, 401, { ok: false, error: 'Log in first' }), true;
      readBody(req, 2000, b => { const r = cards.setCard(id, b && b.card); if (r.ok) ctx.log('card saved', cards.pid(id)); json(req, res, r.ok ? 200 : 400, r); });
      return true;
    }
    if (url === '/api/redeem' && m === 'POST') {
      const id = sid(req);
      if (!id) return json(req, res, 401, { ok: false, error: 'Log in first' }), true;
      readBody(req, 1000, b => {
        const v = String((b && b.code) || '').trim(), ip = ctx.clientIp(req);
        const done = r => { ctx.log('web redeem', r.ok ? 'ok' : r.error); json(req, res, r.ok ? 200 : 400, r); };
        if (/itch\.io|\/download\//.test(v) || /^[A-Za-z0-9_-]{30,80}$/.test(v)) supporters.redeemItch(id, v, ip).then(done);
        else done(supporters.redeem(id, v, ip));
      });
      return true;
    }
    return json(req, res, 404, { error: 'not found' }), true;
  };
}

module.exports = { makeSite, thanks, notFound, esc, playPage, gameLogo };
