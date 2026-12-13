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
const ITCH_URL = () => process.env.ITCH_URL || ''; // the itch.io page, once it exists
const GITHUB = 'https://github.com/Clujkeebs/mini-poker';

// ── recordings of the real game (generated in child processes, cached on disk) ──
const { cacheFile } = require('./demo');
const recs = { demo: null, screens: null, packed: new Map() };
let genBusy = false;
function loadRecordings() {
  const read = f => { try { const st = fs.statSync(f); return { at: st.mtimeMs, data: JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch { return null; } };
  const d = read(cacheFile('demo.json')), s = read(cacheFile('screens.json'));
  if (d) recs.demo = d; if (s) recs.screens = s;
  recs.packed.clear();
  const stale = x => !x || Date.now() - x.at > 6 * 3600e3;
  if ((stale(recs.demo) || stale(recs.screens)) && !genBusy && !process.env.MP_NO_RECORD) {
    genBusy = true;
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
const NAV = [['/', 'Home'], ['/games', 'Games'], ['/leaderboard', 'Leaderboard'], ['/studio', 'Card Studio'], ['/store', 'Store'], ['/faq', 'FAQ']];
function layout({ title, desc, active, body, scripts = [], head = '' }) {
  const v = VERSION();
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? title + ' · Mini Poker' : "Mini Poker: the casino that lives in your terminal")}</title>
<meta name="description" content="${esc(desc || "Free Texas Hold'em, Spin & Go jackpots, blackjack and 18 casino games in your terminal. One command to install. Play bots or your friends.")}">
<meta property="og:title" content="${esc(title || 'Mini Poker')}"><meta property="og:description" content="${esc(desc || 'The casino that lives in your terminal.')}"><meta property="og:image" content="/og.svg"><meta name="theme-color" content="#0a0c14">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800&family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${esc(v)}">
${head}
</head><body data-page="${esc(active || '')}">
<header class="top"><div class="wrap topin">
  <a class="brand" href="/"><span class="brand-suit">♠</span><span class="brand-word">MINI<b>POKER</b></span></a>
  <nav class="tabs" aria-label="Main">${NAV.map(([href, label]) => `<a href="${href}" class="tab${active === href ? ' on' : ''}">${label}</a>`).join('')}</nav>
  <a class="btn sm" href="/#install">Install</a>
  <button class="burger" aria-label="Menu" onclick="document.body.classList.toggle('navopen')">☰</button>
</div></header>
<main>${body}</main>
<footer class="foot"><div class="wrap footin">
  <div><span class="brand-suit">♠</span> Mini Poker v${esc(v)} · made by Clujkeebs<br><span class="dim">Play money only: chips can't be bought, sold or cashed out.</span></div>
  <div class="footlinks"><a href="/games">Games</a><a href="/leaderboard">Leaderboard</a><a href="/studio">Card Studio</a><a href="/store">Store</a><a href="/faq">FAQ</a>${ITCH_URL() ? `<a href="${esc(ITCH_URL())}">itch.io</a>` : ''}<a href="${GITHUB}">GitHub</a></div>
</div></footer>
<div class="toast" id="toast"></div>
<script src="/assets/card.js?v=${esc(v)}"></script>
<script src="/assets/site.js?v=${esc(v)}"></script>
${scripts.map(s => `<script src="/assets/${s}?v=${esc(v)}"></script>`).join('\n')}
</body></html>`;
}

const INSTALL = `
<div class="install" id="install">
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
  <div class="termbar"><i></i><i></i><i></i><span class="termtitle">${esc(title)}</span><span class="live"><b></b>real gameplay</span></div>
  <div class="termscreen"><canvas></canvas><div class="termload">dealing…</div></div>
  ${single ? '' : `<figcaption class="scenes">${scenes.map(([k, l], i) => `<button data-scene="${k}"${i === 0 ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</figcaption>`}
</figure>`;
}

// ── pages ──
function home(ctx) {
  const players = ctx.board.all().length;
  return layout({ active: '/', scripts: ['term.js'], body: `
<section class="hero"><div class="wrap heroin">
  <div class="herotext">
    <div class="kicker"><span class="dot"></span> v${esc(VERSION())} · free · open source</div>
    <h1>The casino that lives in <em>your terminal.</em></h1>
    <p class="lede">No-Limit Hold'em against bots with real personalities, Spin &amp; Go jackpots up to 1000×, blackjack and 18 casino games. Climb the global leaderboard, design your player card, and play your friends with a room code.</p>
    ${INSTALL}
    <div class="heronums"><div><b data-stat="players">${fmt(players)}</b><span>players ranked</span></div><div><b>18</b><span>casino games</span></div><div><b>88</b><span>achievements</span></div><div><b data-stat="rooms">${fmt(ctx.rooms())}</b><span>tables live</span></div></div>
  </div>
  <div class="heroterm">${terminal('heroterm')}</div>
</div></section>

<section class="band"><div class="wrap">
  <div class="sechead"><span class="kicker">What's inside</span><h2>Everything a card room has. <em>In 80×24.</em></h2></div>
  <div class="tiles">
    <a class="tile" href="/games#poker"><span class="tglyph">A♠K♠</span><h3>Career cash games</h3><p>The Basement to the Billionaire's Yacht. Five venues, rising stakes, tougher bots.</p></a>
    <a class="tile hot" href="/games#spin"><span class="tglyph">×1000</span><h3>Spin &amp; Go</h3><p>3 players, hyper-turbo blinds, and a wheel that sets the prize before the first card.</p></a>
    <a class="tile" href="/games#casino"><span class="tglyph">7 7 7</span><h3>18 casino games</h3><p>Slots, Crash, Plinko, Mines, roulette, baccarat, Derby racing and more.</p></a>
    <a class="tile" href="/games#friends"><span class="tglyph">K7QX</span><h3>Play with friends</h3><p>Private tables with a room code, chat, reconnects. Or host on your Wi-Fi.</p></a>
  </div>
</div></section>

<section class="band alt"><div class="wrap split">
  <div>
    <div class="sechead left"><span class="kicker">Global leaderboard</span><h2>Make a name. <em>Wear it.</em></h2></div>
    <p class="lede">Every player is ranked worldwide. Design your own player card in the <a href="/studio">Card Studio</a>: a clan tag, colors, an emblem, and the felts and card backs you've unlocked in the game.</p>
    <div class="row"><a class="btn" href="/leaderboard">See the leaderboard</a><a class="btn ghost" href="/studio">Design your card</a></div>
  </div>
  <div class="podium" id="podium"><div class="skeleton">Loading the top players…</div></div>
</div></section>

<section class="band"><div class="wrap split rev">
  <div class="sound">
    <div class="eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <p class="dim mono">♪ now playing: <b>lounge.wav</b> · 92 bpm · composed in code</p>
  </div>
  <div>
    <div class="sechead left"><span class="kicker">Sound & feel</span><h2>It sounds like a <em>real room.</em></h2></div>
    <p class="lede">Every sound is synthesized from scratch in stereo: clay chips, card riffles, and a roulette ball that circles the speakers. There's an original lounge-jazz soundtrack at the tables and a groove on the casino floor.</p>
  </div>
</div></section>

<section class="band cta"><div class="wrap ctain">
  <h2>Pull up a chair.</h2>
  <p class="lede">Free forever. One command. No account needed.</p>
  <div class="row center"><a class="btn big" href="#install">Install Mini Poker</a>${ITCH_URL() ? `<a class="btn big ghost" href="${esc(ITCH_URL())}">Get it on itch.io</a>` : `<a class="btn big ghost" href="${GITHUB}">★ Star on GitHub</a>`}</div>
</div></section>`, head: '<script>window.MP_HOME=1</script>' });
}

function games() {
  const block = (id, kicker, title, text, list, term) => `
<section class="band${id === 'casino' || id === 'friends' ? ' alt' : ''}" id="${id}"><div class="wrap split${term ? '' : ' one'}">
  <div><div class="sechead left"><span class="kicker">${kicker}</span><h2>${title}</h2></div><p class="lede">${text}</p>${list ? `<ul class="ticks">${list.map(l => `<li>${l}</li>`).join('')}</ul>` : ''}</div>
  ${term || ''}
</div></section>`;
  return layout({ title: 'Games', active: '/games', scripts: ['term.js'], desc: "Hold'em cash games, Sit & Go, Spin & Go jackpots, blackjack and 18 casino games.", body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Games</span><h1>Every game, <em>recorded live.</em></h1><p class="lede">These aren't mockups. Each screen below is the real game, drawn by its own code and recorded on our server.</p></div></section>
${block('poker', 'Poker · Career', "Cash games from The Basement to the <em>Yacht.</em>", 'Start with $10,000 and climb through five venues. The bots have personalities (Tight, TAG, Maniac, Loose, Pro) and play with Monte-Carlo equity and pot odds. They get tougher as the stakes rise.', ['Full No-Limit rules: side pots, split pots, min-raises', 'Poker coach (G), pot-odds helper and live win-odds meter', 'Fold and you see what everyone else had', 'TV-style all-in equity'], terminal('t-poker', { scenes: [['poker', "Hold'em"]], single: 'poker', title: 'mini poker · cash game' }))}
${block('spin', 'Tournaments', 'Sit &amp; Go, Freerolls, and the <em>Spin &amp; Go</em> jackpot.', 'Six-max Sit &amp; Go tournaments pay the top three. In a Spin &amp; Go, three players buy in for $1,000 and a wheel decides the prize: 2× most of the time, 1000× if the poker gods smile. Broke? The Turbo Freeroll is free.', ['Rising blinds every few hands', 'Bubble, comeback and knockout achievements', '25 Spin &amp; Gos a day, so the jackpot stays special'], null)}
${block('casino', 'Casino', '18 games on <em>one floor.</em>', 'Table games: Blackjack (with a coach and side bets), Roulette, Baccarat, Three Card Poker, Casino War, Video Poker, Sic Bo, Big Wheel and the Derby. Instant games: three slot machines, Crash, Plinko, Dice, Mines, Hi-Lo, Keno, Tower and Scratchers.', null, terminal('t-casino', { scenes: [['slots', 'Slots'], ['crash', 'Crash'], ['blackjack', 'Blackjack'], ['plinko', 'Plinko'], ['mines', 'Mines'], ['videopoker', 'Video Poker'], ['roulette', 'Roulette'], ['casino', 'Lobby']], title: 'mini poker · casino' }))}
${block('friends', 'Multiplayer', 'Your friends, <em>one room code.</em>', 'Create a private table and share the 6-letter code, or sit at the public table with whoever is online. There\'s chat and reconnects, and bots fill empty seats. On the same Wi-Fi, one person can host with no internet at all.', ['<code>npx mini-poker host</code> · create a table', '<code>npx mini-poker join K7QX</code> · join one', 'Online blackjack tables too'], null)}
${block('progress', 'Progress', 'Levels, achievements, <em>unlockables.</em>', 'Go from Fish to Poker God. There are 88 achievements (30 of them hidden), 27 daily challenges, a daily lucky wheel, and 30 felts and card backs to unlock. Every one of them can go on your <a href="/studio">player card</a>.', null, terminal('t-menu', { scenes: [['menu', 'Menu']], single: 'menu', title: 'mini poker' }))}
`});
}

const LB = [['richest', 'bankroll', 'Richest'], ['net', 'net', 'Net won'], ['level', 'level', 'Level'], ['pots', 'biggestPot', 'Biggest pot'], ['tourneys', 'sngWins', 'Tourney wins'], ['casino', 'casinoBig', 'Casino win']];
function leaderboard(ctx, slug) {
  const cat = LB.find(x => x[0] === slug) || LB[0];
  return layout({ title: `Leaderboard · ${cat[2]}`, active: '/leaderboard', scripts: ['leaderboard.js'], body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Worldwide · season 1</span><h1>The <em>leaderboard.</em></h1><p class="lede">Everyone who plays, installed or over SSH, on one board. Click a player to see their card. ★ = Supporter.</p></div></section>
<section class="band tight"><div class="wrap">
  <nav class="subtabs">${LB.map(([s, , l]) => `<a href="/leaderboard/${s}" class="${s === cat[0] ? 'on' : ''}">${l}</a>`).join('')}</nav>
  <div class="lb" id="lb" data-cat="${cat[1]}"><div class="skeleton">Loading…</div></div>
</div></section>` });
}

function player(ctx, pid) {
  return layout({ title: 'Player', active: '/leaderboard', scripts: ['player.js'], body: `
<section class="band"><div class="wrap"><div class="pp" id="pp" data-pid="${esc(pid)}"><div class="skeleton">Loading player…</div></div></div></section>` });
}

function studio() {
  return layout({ title: 'Card Studio', active: '/studio', scripts: ['studio.js'], desc: 'Design your Mini Poker player card: tag, colors, emblem, felt and card back.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Card Studio</span><h1>Design your <em>player card.</em></h1><p class="lede">Your card shows up on the leaderboards, here and in the game. Use the felts and card backs you've unlocked by playing.</p></div></section>
<section class="band tight"><div class="wrap"><div id="studio"><div class="skeleton">Loading…</div></div></div></section>` });
}

function store() {
  const live = !!(process.env.ITCH_API_KEY && process.env.ITCH_GAME_ID), stripe = !!process.env.SUPPORT_URL;
  return layout({ title: 'Store', active: '/store', scripts: ['store.js'], desc: 'Support Mini Poker: the cosmetic-only Supporter Pack.', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">Store</span><h1>Keep the tables <em>open.</em></h1><p class="lede">Mini Poker is free and always will be. If you love it, the Supporter Pack is how you help. It's cosmetic only: chips are never for sale.</p></div></section>
<section class="band tight"><div class="wrap storegrid">
  <div class="pack">
    <div class="packtop"><span class="kicker">One-time · forever</span><h2>Supporter Pack</h2><div class="price">${esc(process.env.SUPPORT_PRICE || '$4.99')}</div></div>
    <ul class="ticks gold">
      <li><b>4 exclusive felts</b>: Black Diamond, Aurora, Velvet Noir, Casino Royale</li>
      <li><b>4 exclusive card backs</b>: VIP Gold, Holographic, Midnight Star, Ember</li>
      <li><b>Premium card frames</b> in the Card Studio: Gold foil, Holo, Neon, Inferno</li>
      <li><b>Premium emblems</b> and a <b>5-letter tag</b></li>
      <li>A gold <b>★</b> next to your name on every leaderboard</li>
      <li>The soundtrack as WAV files (with the itch.io version)</li>
    </ul>
    <div class="buy">
      <a class="btn big" href="${esc(process.env.ITCH_SUPPORT_URL || ITCH_URL() || '#')}" ${live ? '' : 'data-soon="1"'}>Buy on itch.io</a>
      ${stripe ? `<a class="btn big ghost" href="${esc(process.env.SUPPORT_URL)}">Pay by card (Stripe)</a>` : ''}
    </div>
    <p class="dim small">itch.io takes PayPal and cards, and you choose how much of your payment goes to itch.io.</p>
  </div>
  <div class="redeem" id="redeem">
    <h3>Already bought it?</h3>
    <ol class="steps"><li>In the game, open <b>Profile → Card Studio</b> to get a login code, then <a href="/studio">log in here</a>.</li><li>Paste your <b>itch.io download page link</b> (from the purchase email) or a <b>Supporter code</b> below.</li></ol>
    <div id="redeemform"><div class="skeleton">Checking your login…</div></div>
    <p class="dim small">You can also redeem a code in the game: Profile → Supporter Pack.</p>
  </div>
</div></section>
<section class="band alt"><div class="wrap">
  <div class="sechead"><span class="kicker">More ways to help</span><h2>Free ways count <em>just as much.</em></h2></div>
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
    ['How do I start it after installing?', 'Open a new terminal and type <code>mini poker</code>. It updates itself automatically.'],
    ['Do I need admin rights or Node.js?', 'Neither. The installer puts everything in your home folder and downloads its own copy of Node.js if you need one.'],
    ['How do I get on the leaderboard?', 'Just play: your game reports your stats. Set your name in Settings. Then design your card in the <a href="/studio">Card Studio</a>.'],
    ['How do I log in to the Card Studio?', 'In the game, go to <b>Profile → Card Studio</b>. It shows a 6-letter code that works for 10 minutes. Enter it on the <a href="/studio">Card Studio</a> page. There are no passwords.'],
    ['Can I play with friends?', 'Pick <b>Play with friends → Create a private table</b> and share the 6-letter code. On the same Wi-Fi you can host without internet.'],
    ['How do I turn the music off?', 'Settings → Audio has separate switches and volumes for music and sound effects. Press Esc in any game to get there.'],
    ['I bought the Supporter Pack on itch.io. How do I unlock it?', 'Log in on the <a href="/store">Store</a> page and paste the link to your itch.io download page. It\'s in your purchase email and in your itch.io library.'],
    ['How do I uninstall?', 'Delete the <code>~/.mini-poker</code> folder (<code>%USERPROFILE%\\.mini-poker</code> on Windows).'],
  ];
  return layout({ title: 'FAQ', active: '/faq', body: `
<section class="pagehead"><div class="wrap"><span class="kicker">FAQ</span><h1>Questions, <em>answered.</em></h1></div></section>
<section class="band tight"><div class="wrap faq">${Q.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>` });
}

function thanks(r) {
  const body = r.ok
    ? `<div class="kicker">Payment confirmed</div><h1>You're a <em>Supporter</em> ★</h1><p class="lede">Thank you for keeping Mini Poker alive. Here's your code:</p>
       <div class="bigcode" id="code">${esc(r.code)}</div><button class="btn" onclick="navigator.clipboard.writeText('${esc(r.code)}');this.textContent='Copied ✓'">Copy code</button>
       <ol class="steps"><li>Redeem it on the <a href="/store">Store</a> page (after logging in), or</li><li>in the game: <b>Profile → Supporter Pack</b>.</li></ol>
       <p class="dim small">This link always shows the same code, so bookmark it.</p>`
    : `<div class="kicker">Hmm</div><h1>Almost there…</h1><p class="lede">${esc(r.error || 'We could not confirm the payment.')}</p><p class="dim">If you were charged, refresh this page in a minute. Stripe can take a moment.</p>`;
  return layout({ title: 'Thank you', body: `<section class="band"><div class="wrap narrow">${body}</div></section>` });
}

function notFound() {
  return layout({ title: 'Not found', body: `<section class="band"><div class="wrap narrow"><div class="kicker">404</div><h1>That card's <em>not in the deck.</em></h1><p class="lede"><a href="/">Back to the lobby →</a></p></div></section>` });
}

// ── the router ──
function makeSite(ctx) {
  // ctx: { board, supporters, cards, rooms(), clientIp(req), log(...) }
  const { board, supporters, cards } = ctx;
  loadRecordings();
  setInterval(loadRecordings, 3600e3).unref();
  const sid = req => cards.session(cookie(req, 'mp_s'));
  const findByPid = pid => board.all().find(r => cards.pid(r.id) === pid);
  const rankOf = (id) => { board.all(); const s = board.cache.sorted, out = {}; for (const [slug, key] of LB) { const i = s[key].findIndex(r => r.id === id); if (i >= 0) out[slug] = i + 1; } return out; };
  const rowOut = r => Object.assign({ pid: cards.pid(r.id), name: r.name, level: r.level, bankroll: r.bankroll, net: r.net || 0, biggestPot: r.biggestPot, sngWins: r.sngWins, casinoBig: r.casinoBig != null ? r.casinoBig : r.slotBiggest, hands: r.hands, src: r.src }, { card: cards.publicCard(r.id) });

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
      if (url === '/leaderboard') return html(leaderboard(ctx, 'richest'));
      const lm = /^\/leaderboard\/([a-z]+)$/.exec(url); if (lm && LB.some(x => x[0] === lm[1])) return html(leaderboard(ctx, lm[1]));
      const pm = /^\/player\/([\w-]{6,16})$/.exec(url); if (pm) return html(player(ctx, pm[1]));
      if (url === '/studio') return html(studio(ctx));
      if (url === '/store' || url === '/support') return html(store(ctx));
      if (url === '/faq') return html(faq(ctx));
      // bare terminal for screenshots / store listings: /shot/poker, /shot/slots…
      const sh = /^\/shot\/(\w+)$/.exec(url);
      if (sh) return html(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/assets/site.css"><style>body{background:#090b14;margin:0;padding:0}body::before{display:none}.term{border-radius:0;border:0;box-shadow:none}.termbar{display:none}</style></head><body>${terminal('s', { single: sh[1], scenes: [[sh[1], sh[1]]] })}<script src="/assets/term.js"></script></body></html>`);
    }
    // API
    if (!url.startsWith('/api/')) return false;
    const q = new URL(req.url, 'http://x').searchParams;
    if (url === '/api/stats') return json(req, res, 200, { version: VERSION(), players: board.all().length, rooms: ctx.rooms() }), true;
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

module.exports = { makeSite, thanks, notFound, esc };
