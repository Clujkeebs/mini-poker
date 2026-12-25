'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { evaluate, handName, equity } = require('../src/game/cards');
const { Engine } = require('../src/game/engine');

const P = s => s.split(' ').map(x => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || +x[0], s: 'shdc'.indexOf(x[1]) }));
let passed = 0;
const queue = [];
const test = (name, fn) => queue.push([name, fn]);

test('hand names', () => {
  assert.strictEqual(handName(evaluate(P('As Ks Qs Js Ts 2d 3c'))), 'Royal Flush');
  assert.strictEqual(handName(evaluate(P('Ah 2d 3c 4s 5h Kd Kc'))), 'Straight, Five high');
  assert.strictEqual(handName(evaluate(P('9h 9d 9c 4s 4h 4d 2c'))), 'Full House, Nines full of Fours');
  assert.strictEqual(handName(evaluate(P('Kd Kc 5h 5s 2c 2d 7h'))), 'Two Pair, Kings & Fives');
});

test('kickers decide', () => {
  assert(evaluate(P('Ah Ad Kc 7s 4h')).score > evaluate(P('As Ac Qc 7d 4d')).score);
  assert.strictEqual(evaluate(P('Ah Kd 9c 7s 4h')).score, evaluate(P('As Kc 9d 7d 4c')).score);
  assert(evaluate(P('6h 5d 4c 3s 2h')).score > evaluate(P('5h 4d 3c 2s Ah')).score);
});

test('equity AA vs KK ≈ 82%', () => {
  const [a] = equity([P('As Ah'), P('Kd Kc')], [], 4000);
  assert(a > 0.77 && a < 0.87, a);
});

function playOut(e, pick) {
  let guard = 0;
  while (e.status !== 'hand_done') {
    if (++guard > 1000) throw new Error('stuck');
    if (e.status === 'street_done') { e.advance(); continue; }
    e.act(e.toAct, pick(e.legal(), e));
  }
}

test('heads-up: button posts SB and acts first preflop, last postflop', () => {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  e.addPlayer({ id: 'a', name: 'A', chips: 1000 }); e.addPlayer({ id: 'b', name: 'B', chips: 1000 });
  e.startHand();
  assert.strictEqual(e.sbSeat, e.dealer);
  assert.strictEqual(e.toAct, e.dealer);
  e.act(e.toAct, { type: 'call' });
  // BB gets the option
  assert.strictEqual(e.toAct, e.bbSeat);
  e.act(e.toAct, { type: 'check' });
  e.advance();
  assert.strictEqual(e.street, 'flop');
  assert.strictEqual(e.toAct, e.bbSeat);
});

test('min-raise enforced and reopens action', () => {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  for (let i = 0; i < 3; i++) e.addPlayer({ id: i, name: 'P' + i, chips: 1000 });
  e.startHand();
  const first = e.toAct;
  e.act(first, { type: 'raise', amount: 12 }); // below min → bumped to 20
  assert.strictEqual(e.currentBet, 20);
  e.act(e.toAct, { type: 'raise', amount: 60 });
  assert.strictEqual(e.legal().minRaiseTo, 100);
});

test('side pots: short all-in can only win main pot', () => {
  for (let k = 0; k < 200; k++) {
    const e = new Engine({ smallBlind: 5, bigBlind: 10 });
    e.addPlayer({ id: 0, name: 'Short', chips: 50 });
    e.addPlayer({ id: 1, name: 'B', chips: 500 });
    e.addPlayer({ id: 2, name: 'C', chips: 500 });
    e.startHand();
    playOut(e, () => ({ type: 'allin' }));
    const short = e.result.winnings[0] || 0;
    assert(short <= 150, 'short stack won more than 3x its stack: ' + short);
    const total = e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0);
    assert.strictEqual(total, 1050);
  }
});

test('chip conservation over 3000 random hands', () => {
  let hands = 0;
  for (let g = 0; g < 150; g++) {
    const e = new Engine();
    const n = 2 + (g % 5);
    for (let i = 0; i < n; i++) e.addPlayer({ id: i, name: 'P' + i, chips: 30 + Math.floor(Math.random() * 400) });
    const total = e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0);
    while (e.canStart() && hands < 3000) {
      e.startHand(); hands++;
      playOut(e, L => { const r = Math.random(); return r < .2 ? { type: 'fold' } : r < .6 ? { type: 'call' } : r < .85 ? { type: 'raise', amount: L.minRaiseTo + Math.floor(Math.random() * 50) } : { type: 'allin' }; });
      assert.strictEqual(e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0), total);
    }
  }
});

test('dead money from a folder is a won side pot, only the unmatched bet is "returned"', () => {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  e.addPlayer({ id: 'a', name: 'A', chips: 1000 });
  e.addPlayer({ id: 'b', name: 'B', chips: 50 });
  e.addPlayer({ id: 'c', name: 'C', chips: 1000 });
  e.startHand();
  const act = (t, amount) => e.act(e.toAct, { type: t, amount });
  act('raise', 200); act('allin'); act('call');
  e.advance();
  act('check'); act('raise', 300); act('fold'); // C checks, A bets 300, C folds
  while (e.status === 'street_done') e.advance();
  const ret = e.result.pots.filter(p => p.uncalled);
  assert.strictEqual(ret.length, 1);
  assert.strictEqual(ret[0].amount, 300);
  assert.strictEqual(e.result.pots.filter(p => !p.uncalled).reduce((a, p) => a + p.amount, 0), 450);
  assert.strictEqual(e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0), 2050);
});

test('table: leaving on your turn does not stall the game; no rebuys in tournaments', () => {
  const { Table } = require('../src/game/table');
  const t = new Table({ actionTimeout: 0 });
  const h = t.addHuman('H', () => {}); t.addBot(); t.addBot();
  t.running = true; t._newHand();
  while (t._playerAt(t.engine.toAct).id !== h) { const s = t.engine.toAct; t.engine.act(s, { type: 'call' }); if (t.engine.status !== 'betting') { t.stop(); return; } }
  const before = t.timers.size;
  t.remove(h);
  assert(t.timers.size > before, 'next player was never prompted');
  t.stop();
  const tt = new Table({ actionTimeout: 0, tournament: { levels: [[10, 20]], handsPerLevel: 5, entrants: 2 } });
  const id = tt.addHuman('H', () => {}); tt.addBot();
  tt.engine.seats[tt.players.get(id).seat].chips = 0;
  tt.rebuy(id);
  assert.strictEqual(tt.engine.seats[tt.players.get(id).seat].chips, 0);
});

test('stats tracker survives 2000 hands of showdowns (no crash on any hand type)', () => {
  const { Tracker } = require('../src/tracker');
  const fake = { stats: { hands: 0, onlineHands: 0, netWon: 0, showdowns: 0, allIns: 0, bestHandCat: -1, folds: 0, handsWon: 0, biggestPot: 0, showdownsWon: 0, allInsWon: 0, knockouts: 0 }, unlock() {}, addXp() {}, event() {}, save() {} };
  let hands = 0;
  for (let g = 0; g < 400 && hands < 2000; g++) {
    const tr = new Tracker(fake);
    const e = new Engine();
    for (let i = 0; i < 4; i++) e.addPlayer({ id: i, name: 'P' + i, chips: 500 });
    while (e.canStart() && hands < 2000 && e.seats[0].chips > 0) { // new game once the hero busts, so every hand is tracked
      e.startHand(); hands++;
      tr.view(e.viewFor(0));
      playOut(e, () => ({ type: 'call' }));
      const v = e.viewFor(0);
      tr.view(v);
      for (const ev of Object.values(v.result.evals)) assert(Array.isArray(ev.ranks), 'view evals must carry ranks');
    }
  }
  assert(fake.stats.hands > 200, 'counted ' + fake.stats.hands);
});

test('online: folded cards stay hidden from other players', () => {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  for (const id of ['a', 'b', 'c']) e.addPlayer({ id, name: id, chips: 1000 });
  e.startHand();
  const folder = e.toAct;
  e.act(folder, { type: 'fold' });
  const other = [0, 1, 2].find(i => i !== folder && e.seats[i]);
  e.revealFolded = false; // what server tables use
  assert.deepStrictEqual(e.viewFor(other).seats[folder].hole, [null, null], 'online: hidden');
  assert(e.viewFor(folder).seats[folder].hole.every(Boolean), 'you still see your own folded cards');
  e.revealFolded = true; // solo tables
  assert(e.viewFor(other).seats[folder].hole.every(Boolean));
  const { Table } = require('../src/game/table');
  assert.strictEqual(new Table({ revealFolded: false }).engine.revealFolded, false);
});

test('solo: after you fold you see what the others hold; online you do not', () => {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  for (const id of ['a', 'b', 'c']) e.addPlayer({ id, name: id, chips: 1000 });
  e.startHand();
  const folder = e.toAct;
  const live = [0, 1, 2].filter(i => i !== folder && e.seats[i]);
  e.revealFolded = false;
  assert(live.every(i => !e.viewFor(live[0] === i ? live[1] : live[0]).seats[i].hole.some(Boolean)), 'nobody peeks before folding');
  e.act(folder, { type: 'fold' });
  assert(live.every(i => e.viewFor(folder).seats[i].hole.every(c => c === null)), 'online: folding reveals nothing');
  e.revealFolded = true;
  assert(live.every(i => e.viewFor(folder).seats[i].hole.every(Boolean)), 'solo: folder sees live hands');
  assert(live.every(i => !e.viewFor(live[0] === i ? live[1] : live[0]).seats[i].hole.some(Boolean)), 'players still in the hand still cannot see each other');
});

test('spin & go: prize table is a fair, slightly raked lottery', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  const table = JSON.parse(/const SPIN_TABLE = (\[.*?\]);/.exec(src)[1]);
  const total = table.reduce((a, [, p]) => a + p, 0), ev = table.reduce((a, [m, p]) => a + m * p, 0);
  assert(Math.abs(total - 1) < 1e-9, 'probabilities sum to 1: ' + total);
  assert(ev < 3, 'EV under 3x for a 3-player winner-take-all: ' + ev);
  const body = src.slice(src.indexOf('function startSpin('), src.indexOf('class SpinReveal'));
  assert(body.indexOf('profile.bankroll -= sp.buyIn') > 0 && body.indexOf('profile.bankroll -= sp.buyIn') < body.indexOf('new SpinReveal'), 'buy-in is taken before the reveal');
});

test('sound: every effect and the music render clean stereo', () => {
  const { SOUNDS, renderMusic } = require('../src/sound')._render;
  for (const [name, gen] of Object.entries(SOUNDS)) {
    const { L, R } = gen(0);
    assert(L.length === R.length && L.length > 100, name + ' length');
    let pk = 0; for (let i = 0; i < L.length; i++) { assert(Number.isFinite(L[i]) && Number.isFinite(R[i]), name + ' NaN'); pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); }
    assert(pk > 0.05 && pk <= 1, name + ' peak ' + pk);
  }
  for (const name of ['lounge', 'lofi']) {
    const m = renderMusic(name);
    assert(m.L.length > 44100 * 60, name + ': songs are a minute+ so the loop is not repetitive');
    let pk = 0; for (let i = 0; i < m.L.length; i += 5) { assert(Number.isFinite(m.L[i]), name + ' NaN'); pk = Math.max(pk, Math.abs(m.L[i])); }
    assert(pk > 0.2 && pk <= 1, name + ' peak ' + pk);
  }
});

test('website + supporter codes', () => {
  process.env.DATA_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'mp-'));
  const { Supporters } = require('../src/net/supporters');
  const s = new Supporters();
  const [code] = s.mint(1);
  assert(/^MP-\w{4}-\w{4}-\w{4}$/.test(code));
  assert(!s.redeem('player0001', 'MP-NOPE-NOPE-NOPE', 'ip').ok);
  assert(s.redeem('player0001', code.toLowerCase(), 'ip').ok, 'redeem (case-insensitive)');
  assert(s.isSupporter('player0001'));
  assert(!s.redeem('player0002', code, 'ip').ok, 'a code works for one player only');
  assert(new Supporters().isSupporter('player0001'), 'persisted');
});

test('player cards: login codes, unlock checks, supporter-only items', () => {
  const { Supporters } = require('../src/net/supporters');
  const { Cards } = require('../src/net/cards');
  const sup = new Supporters(), cards = new Cards(sup);
  const base = { tag: 'ACE', tagColor: '#ff6b6b', accent: '#4ade80', felt: 'emerald', back: 'crimson', emblem: '♠', frame: 'classic', motto: 'gg' };
  // login: a code works once; ssh ids only from the game itself (loopback)
  const { code } = cards.startLink('cardplayer01', 'Ace');
  assert(/^[A-Z0-9]{6}$/.test(code));
  const lg = cards.login(code.toLowerCase(), 'ip1');
  assert(lg.ok && cards.session(lg.token) === 'cardplayer01', 'login works');
  assert(!cards.login(code, 'ip1').ok, 'code is single-use');
  assert(!cards.startLink('ssh-acct-bob', 'Bob', false).ok && cards.startLink('ssh-acct-bob', 'Bob', true).ok, 'ssh ids need loopback');
  for (let i = 0; i < 12; i++) cards.login('WRONG1', 'ip9');
  assert(/Too many/.test(cards.login('WRONG2', 'ip9').error), 'login brute force is throttled');
  // pid hides the real id
  assert(cards.pid('cardplayer01') !== 'cardplayer01' && cards.pid('cardplayer01') === cards.pid('cardplayer01'));
  // unlocks: level items need the level, supporter items are never self-reported
  cards.noteUnlocks('cardplayer01', ['felt:royal', 'felt:obsidian', 'felt:diamond', 'felt:nebula'], 2);
  const own = cards.owned('cardplayer01');
  assert(own.has('felt:royal') && own.has('felt:emerald'), 'level 2 felt + free felt');
  assert(!own.has('felt:diamond'), 'supporter felt cannot be self-reported');
  assert(cards.setCard('cardplayer01', Object.assign({}, base, { felt: 'royal' })).ok);
  assert(!cards.setCard('cardplayer01', Object.assign({}, base, { felt: 'burgundy' })).ok, 'locked felt refused');
  assert(!cards.setCard('cardplayer01', Object.assign({}, base, { frame: 'gold' })).ok, 'premium frame needs supporter');
  assert(!cards.setCard('cardplayer01', Object.assign({}, base, { tag: 'FUCK' })).ok, 'tags are filtered');
  assert(!cards.setCard('cardplayer01', Object.assign({}, base, { tagColor: 'red;}' })).ok, 'colors are whitelisted');
  const [c2] = sup.mint(1); sup.redeem('cardplayer01', c2, 'ip');
  assert(cards.setCard('cardplayer01', Object.assign({}, base, { frame: 'holo', felt: 'diamond', tag: 'ACES5' })).ok, 'supporter perks');
  assert(cards.publicCard('cardplayer01').vip && cards.publicCard('cardplayer01').tag === 'ACES5');
  cards.flush();
  assert.strictEqual(new Cards(sup).card('cardplayer01').frame, 'holo', 'cards persist');
});

test('website: real game recordings + every page renders', async () => {
  const demo = require('../src/net/demo');
  const d = demo.generate({ hands: 1, budgetMs: 8000 });
  assert(d.hands.length === 1 && d.hands[0].frames.length > 5, 'recorded a hand');
  const f = d.hands[0].frames[0];
  assert.strictEqual(f.rows.length, demo.H);
  for (const row of f.rows) assert.strictEqual(row.reduce((n, r) => n + [...r[0]].length, 0), demo.W, 'every row is exactly the screen width');
  assert(d.palette.every(c => /^#[0-9a-f]{6}$/.test(c)));
  // pages through the real server
  process.env.MP_NO_RECORD = '1';
  const { startServer } = require('../src/net/server');
  const srv = await startServer({ port: 0, quiet: true });
  const port = srv.port;
  const get = (u, h = {}) => fetch('http://127.0.0.1:' + port + u, { headers: Object.assign({ accept: 'text/html' }, h) });
  for (const u of ['/', '/games', '/academy', '/leaderboard', '/leaderboard/net', '/leaderboard/skill', '/leaderboard/crews', '/studio', '/store', '/sponsor', '/faq', '/privacy', '/terms', '/player/abcdefghij']) {
    const r = await get(u); const t = await r.text();
    assert(r.status === 200 && t.includes('<nav class="tabs"') && t.includes('</html>'), u);
  }
  const academy = await (await get('/academy')).text();
  assert(academy.includes('href="/play">Play free in your browser') && academy.includes('href="/#install">Install for terminal'));
  const env = process.env;
  try {
    const free = 'https://clutch-assets.itch.io/mini-poker';
    const pack = 'https://clutch-assets.itch.io/test-pack';
    process.env = { ...env, SUPPORT_URL: '', ITCH_URL: free, ITCH_GAME_ID: '123', ITCH_API_KEY: 'fixture' };
    for (const url of ['', '#', free, free + '/?ref=x', pack]) {
      process.env.ITCH_SUPPORT_URL = url;
      const store = await (await get('/store')).text();
      assert(store.includes('id="redeemform"') && store.includes('do not unlock cosmetics'));
      assert(!store.includes('data-soon'));
      assert(store.includes('Coming soon') && store.includes('data-itch="1"'));
      assert(!/Buy on itch|class="price"|Pay by card/.test(store) && !store.includes(pack));
    }
    process.env.SUPPORT_URL = 'https://example.invalid/checkout';
    for (const configured of [true, false]) {
      if (!configured) delete process.env.ITCH_GAME_ID;
      const store = await (await get('/store')).text();
      assert(store.includes('Coming soon') && store.includes('data-itch="' + (configured ? '1' : '0') + '"'));
      assert(!/Buy on itch|class="price"|Pay by card/.test(store));
      assert(!store.includes(pack) && !store.includes(process.env.SUPPORT_URL));
    }
  } finally { process.env = env; }
  assert.strictEqual((await get('/nope')).status, 404);
  const homeHtml = await (await get('/')).text();
  assert(homeHtml.includes('rel="canonical"') && homeHtml.includes('id="findme"') && homeHtml.includes('Just added.'), 'homepage has canonical, rank search and what is new');
  assert(!homeHtml.includes('clan tag'), 'homepage says crew, not clan tag');
  assert((await (await get('/leaderboard/crews')).text()).includes('Profile → Crew'), 'crews board explains how to join');
  assert(Array.isArray((await (await get('/api/leaderboard')).json()).crews), 'website API lists crews');
  assert((await (await get('/')).text()).includes('id="cookiebar"'), 'cookie notice on every page');
  assert('sponsor' in (await (await get('/api/sponsor')).json()), 'sponsor endpoint');
  assert('rating' in (await (await get('/leaderboard', { accept: '*/*' })).json()), 'skill rating board');
  assert(/mini-poker server OK/.test(await (await get('/', { accept: '*/*' })).text()), 'curl still gets the plain-text install message');
  assert(Array.isArray((await (await get('/leaderboard', { accept: '*/*' })).json()).bankroll), 'the game still gets JSON');
  const me = await (await get('/api/me')).json();
  assert.strictEqual(me.loggedIn, false);
  const r = await fetch('http://127.0.0.1:' + port + '/api/me/card', { method: 'POST', body: 'card=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert(r.status >= 400, 'form posts are refused');
  srv.close();
});

test('academy: every drill is a valid question, ratings move like Elo, streaks and freezes', () => {
  const A = require('../src/academy');
  for (const g of Object.keys(A.GEN)) for (let i = 0; i < 25; i++) {
    const q = A.GEN[g](A.rng(i * 13 + 7), i % 2 ? 900 : 1500);
    assert(q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length && new Set(q.choices).size === q.choices.length, g + ' question is well formed');
    assert(q.explain && q.prompt.length && A.SKILLS[q.skill], g + ' has skill + explanation');
  }
  // rebuilt from its seed, a question is identical (mistake review relies on this)
  assert.deepStrictEqual(A.GEN.outs(A.rng(42)), A.GEN.outs(A.rng(42)));
  const p = { bankroll: 0, xp: 0, addXp(n) { this.xp += n; }, save() {}, unlock() {} };
  const ac = new A.Academy(p, { file: null });
  // quizzes train the per-skill knowledge score (it picks your lessons), never the skill rating
  const r0 = ac.skill('odds').r, rating0 = ac.rating;
  ac.answer({ skill: 'odds', diff: 1600 }, true);
  const up = ac.skill('odds').r - r0;
  ac.answer({ skill: 'odds', diff: 400 }, false);
  assert(up > 25, 'beating a hard question gains a lot of knowledge');
  assert(ac.skill('odds').r < r0 + up - 25, 'missing an easy one costs a lot');
  assert.strictEqual(ac.rating, rating0, 'the skill rating is untouched by quizzes');
  // Glicko like chess.com: new players swing hard, settled players barely move, inactivity loosens it
  const fresh = new A.Academy(p, { file: null });
  assert(fresh.needsLevel() && fresh.provisional);
  fresh.setLevel(1200);
  const swing = fresh.rate('odds', 1200, true) ;
  assert(swing > 100, `provisional rating moves a lot (${swing})`);
  for (let i = 0; i < 120; i++) fresh.rate('odds', 1300, i % 2 === 0);
  assert(!fresh.provisional, 'rating settles after enough games');
  const small = Math.abs(fresh.rate('odds', fresh.rating, true));
  assert(small < 15, `settled rating moves a little (${small})`);
  const rd = fresh.s.rd; fresh.s.lastRated = Date.now() - 200 * 864e5; fresh.decayRd();
  assert(fresh.s.rd > rd * 2, 'a long break makes the rating uncertain again');
  for (let i = 0; i < 400; i++) fresh.rate('odds', Math.max(100, fresh.rating - 100), false);
  assert.strictEqual(Math.round(fresh.rating), 100, 'floor of 100');
  // every lesson builds a session
  for (const l of A.LESSONS) assert(ac.lessonQuestions(l).length >= 2, l.id);
  assert.strictEqual(ac.workout(8).length, 8);
  // streaks: goal hit on consecutive days, a freeze covers one missed day
  const day = n => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA');
  Object.assign(ac.s, { streak: 6, lastHit: day(1), freezes: 0 }); ac.s.day = { date: day(0), axp: 0, hit: false, q: 0, ok: 0 };
  ac.addAxp(ac.s.goal);
  assert.strictEqual(ac.s.streak, 7); assert.strictEqual(ac.s.freezes, 1, 'a 7-day streak earns a freeze');
  Object.assign(ac.s, { lastHit: day(2) }); ac.s.day = { date: day(0), axp: 0, hit: false, q: 0, ok: 0 };
  ac.addAxp(ac.s.goal);
  assert.strictEqual(ac.s.streak, 8, 'freeze saved the streak'); assert.strictEqual(ac.s.freezes, 0);
  Object.assign(ac.s, { lastHit: day(3) }); ac.s.day = { date: day(0), axp: 0, hit: false, q: 0, ok: 0 };
  ac.addAxp(ac.s.goal);
  assert.strictEqual(ac.s.streak, 1, 'two missed days without freezes reset it');
  assert(p.bankroll > 0 && p.xp > 0, 'goals pay chips and XP');
});

test('academy coach: grades real decisions, finds leaks, adapts the course', () => {
  const A = require('../src/academy');
  const ac = new A.Academy({ bankroll: 0, addXp() {}, save() {}, unlock() {} }, { file: null });
  const c = (r, s) => ({ r, s }), me = (hole) => ({ hole, inHand: true, folded: false, chips: 1000 }), opp = () => ({ hole: [null, null], inHand: true, folded: false, chips: 1000 });
  const river = [c(14, 0), c(13, 1), c(9, 2), c(4, 3), c(2, 0)];
  for (let h = 0; h < 8; h++) ac.noteDecision({ handNo: h, you: 0, dealer: 1, bb: 20, currentBet: 200, pot: 300, board: river, seats: [me([c(7, 1), c(6, 2)]), opp()], legal: { toCall: 200, chips: 1000 } }, { type: 'call' });
  assert.strictEqual(ac.s.decisions.bad, 8, 'calling a big river bet with 7-high is a mistake');
  assert(ac.leakList().some(l => l.key === 'call'), 'leak detected');
  assert(ac.forYou().some(l => l.skill === 'odds'), 'pot-odds lessons moved up');
  assert(ac.unlocked(A.LESSON.l_odds1), 'and unlocked early');
  const qs = ac.realQuestions(2);
  assert(qs.length && qs[0].choices[qs[0].answer] === 'Fold', 'your own hand comes back as a question');
  // AA folded on the button is flagged; 72o folded under the gun is praised
  const six = h => [me(h), opp(), opp(), opp(), opp(), opp()];
  ac.noteDecision({ handNo: 100, you: 0, dealer: 0, bb: 20, currentBet: 20, pot: 30, board: [], seats: six([c(14, 0), c(14, 1)]), legal: { toCall: 20, chips: 1000 } }, { type: 'fold' });
  assert.strictEqual(ac.s.decisions.bad, 9);
  const good = ac.s.decisions.good;
  ac.noteDecision({ handNo: 101, you: 0, dealer: 3, bb: 20, currentBet: 20, pot: 30, board: [], seats: six([c(7, 0), c(2, 1)]), legal: { toCall: 20, chips: 1000 } }, { type: 'fold' });
  assert.strictEqual(ac.s.decisions.good, good + 1);
});

test('plinko: spamming drops cannot farm levels', () => {
  const { Profile } = require('../src/profile');
  const fake = { stats: {}, bankroll: 100000, xp: 0, addXp(n) { this.xp += n; } };
  for (let i = 0; i < 5000; i++) Profile.prototype.casinoXp.call(fake, 'plinko', 1000, i % 3 ? -500 : 400);
  assert(fake.xp <= 120, `plinko XP is capped per day (got ${fake.xp})`);
  const tiny = { stats: {}, bankroll: 100000, xp: 0, addXp(n) { this.xp += n; } };
  for (let i = 0; i < 500; i++) Profile.prototype.casinoXp.call(tiny, 'plinko', 10, 0);
  assert.strictEqual(tiny.xp, 0, 'minimum bets earn no XP');
  const slow = { stats: {}, bankroll: 100000, xp: 0, addXp(n) { this.xp += n; } };
  for (let i = 0; i < 100; i++) Profile.prototype.casinoXp.call(slow, 'blackjack', 1000, 0);
  assert(slow.xp > 40, 'table games still level you');
});

test('academy tables, poker words, pro skills and blackjack grading', () => {
  const A = require('../src/academy'), { render } = require('../src/ui/table');
  const r = A.rng(42);
  // every scenario question becomes a real table the game renderer can draw
  for (const g of Object.keys(A.GEN)) for (let i = 0; i < 8; i++) {
    const q = A.GEN[g](r);
    assert(q.answer >= 0 && q.answer < q.choices.length, `${g} answer in range`);
    assert.strictEqual(new Set(q.choices).size, q.choices.length, `${g} choices unique`);
    if (!q.scene) continue;
    const v = A.sceneView(q);
    assert.strictEqual(v.seats.length, 6); assert.strictEqual(v.you, 0);
    assert(v.seats[0].hole.length === 2 && v.seats[0].hole[0], `${g}: you have cards`);
    const seen = [...v.seats[0].hole, ...v.board, ...v.seats.slice(1).flatMap(s => s.hole.filter(Boolean))].map(c => c.r + '' + c.s);
    assert.strictEqual(new Set(seen).size, seen.length, `${g}: no duplicate cards`);
    render(v, { clockSkew: 0, boardReveal: [], handHints: false, showOdds: false, help: ' ' }, 100, 26);
  }
  // the button question points at the seat holding the dealer button
  for (let i = 0; i < 20; i++) {
    const q = A.GEN.whichSeat(r);
    if (!/button/.test(q.prompt[0])) continue;
    const v = A.sceneView(q), name = q.choices[q.answer];
    assert.strictEqual(name === 'You' ? 0 : v.seats.findIndex(s => s.name === name), v.dealer);
  }
  // poker words are explained in plain English
  assert(A.glossaryFor(['You are on the button. The river is a 7.'], 3).some(g => /Button/.test(g[0])));
  assert(A.GLOSSARY.length >= 40);
  // blackjack moves are graded against basic strategy and move the rating
  const a = new A.Academy(null, { file: null }); a.setLevel(1000);
  const T = (r, s) => ({ r, s });
  const bad = a.noteBlackjack('S', [T(10, 0), T(6, 1)], T(10, 2), { canDouble: true, canSplit: true, canSurrender: false });
  assert(!bad.ok && bad.best === 'H' && bad.delta < 0, 'standing on 16 vs 10 is a mistake');
  const good = a.noteBlackjack('P', [T(8, 0), T(8, 1)], T(9, 2), { canDouble: true, canSplit: true, canSurrender: true });
  assert(good.ok && good.delta > 0, 'splitting 8s is right');
  // stakes are shown before deciding, and a table decision counts less than a quiz answer
  const st = a.stakes(a.rating, 1), sm = a.stakes(a.rating, A.TABLE_WEIGHT);
  assert(st.win > sm.win && st.lose < sm.lose);
});

test('casino games pay back what they claim', () => {
  const { rollCrash } = require('../src/casino/crash');
  let ret = 0; const N = 400000;
  for (let i = 0; i < N; i++) if (rollCrash() >= 2) ret += 2;
  assert(ret / N > 0.92 && ret / N < 0.96, 'crash 2x payback ' + ret / N);
  for (let i = 0; i < 10000; i++) assert(rollCrash() <= 100);
  const wheel = require('../src/casino/wheel');
  for (const sp of wheel.SPOTS) if (sp.mult) assert(Math.abs(wheel.rtp(sp.id) - 0.96) < 0.001, sp.id);
  const sic = require('../src/casino/sicbo');
  for (const id of Object.keys(sic.BETS)) { const r = sic.rtp(id); assert(r > 0.8 && r < 1, id + ' ' + r); }
  const scratch = require('../src/casino/scratch');
  assert(scratch.rtp() > 0.9 && scratch.rtp() < 1);
  for (let i = 0; i < 2000; i++) {
    const t = scratch.makeTicket(), counts = {};
    t.cells.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
    const triples = Object.entries(counts).filter(([, n]) => n >= 3).map(([m]) => +m);
    assert.strictEqual(t.cells.length, 9);
    assert.deepStrictEqual(triples, t.win ? [t.win] : [], 'ticket shows exactly its own prize');
  }
  const { multiplier, LEVELS } = require('../src/casino/tower');
  for (const L of LEVELS) { const p = (L.doors - L.traps) / L.doors; assert(Math.abs(Math.pow(p, 3) * multiplier(L, 3) - 0.97) < 0.01, L.id); }
  const derby = require('../src/casino/derby');
  for (let i = 0; i < 200; i++) { const card = derby.newCard(); const r = card.reduce((a, h) => a + h.p * h.odds, 0) / card.length; assert(r > 0.9 && r <= 0.97, 'derby ' + r); }
});

test('crash: skip-to-crash after cashing out, autoplay keeps chips conserved', () => {
  // runs in a child process with a throwaway HOME so the real save is never touched
  const home = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'mp-test-'));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const { CrashScreen } = require(${JSON.stringify(require('path').join(__dirname, '../src/casino/crash'))});
    const { Profile } = require(${JSON.stringify(require('path').join(__dirname, '../src/profile'))});
    require(${JSON.stringify(require('path').join(__dirname, '../src/ui/tutorial'))}).open = () => {};
    const p = new Profile(); p.bankroll = 10000;
    p.addXp = () => {}; p.event = () => {}; p.unlock = () => {}; // rewards would muddy the chip count
    const g = new CrashScreen({ profile: p, cfg: {}, onExit() {}, toast() {} });
    let t = Date.now(); Date.now = () => t;
    g.key('space'); g.crashAt = 50; t += 6000; g.update(); g.key('space');
    const out = g.out; g.key('space'); let n = 0; while (g.state === 'flying' && n < 100) { t += 60; g.update(); n++; }
    g.auto = 2; t += 2000; g.key('a');
    let staked = 0; const settle = g.settle.bind(g); let nets = 0; g.settle = (a, b) => { const r = settle(a, b); nets += b - a; return r; };
    const start = p.bankroll + p.inPlay;
    for (let i = 0; i < 2000; i++) { t += 60; g.update(); }
    g.leave();
    console.log(JSON.stringify({ out, n, state: g.state, rounds: g.session.rounds, diff: p.bankroll + p.inPlay - start - nets, inPlay: p.inPlay }));
    process.exit(0);
  `], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert(r.out > 1, 'cashed out');
  assert(r.n <= 12, 'skip reaches the crash fast (' + r.n + ' ticks)');
  assert(r.rounds > 10, 'autoplay played rounds');
  assert.strictEqual(r.inPlay, 0);
  assert(Math.abs(r.diff) < 1e-6, 'chips conserved ' + r.diff);
});

test('every academy question with cards is shown on a table', () => {
  const assert = require('assert');
  const A = require('../src/academy');
  const hasCards = q => !!q.cards || /(10|[2-9TJQKA])[♠♥♦♣]/.test(q.prompt.join(' '));
  const onTable = q => !!q.scene || !!(q.cards && (q.cards.dealer || q.cards.seen)); // poker table, or blackjack table
  const r = A.rng(11);
  for (const [k, g] of Object.entries(A.GEN)) for (let i = 0; i < 20; i++) { const q = g(r); if (q && hasCards(q)) assert.ok(onTable(q), 'generated ' + k); }
  for (const q of Object.values(A.STATIC).flat()) if (hasCards(q) && !/^Which (hand|starting hand) is (stronger|strongest)|best bluff/.test(q.prompt[0])) assert.ok(onTable(q), 'static: ' + q.prompt[0]);
  for (const q of Object.values(A.STATIC).flat().filter(q => q.scene)) assert.ok(A.sceneView(q, 'You'), q.prompt[0]);
});

test('academy: plain lessons, new units and lesson levels', () => {
  const assert = require('assert');
  const A = require('../src/academy');
  assert.ok(A.LESSONS.length >= 30);
  for (const l of A.LESSONS) {
    assert.ok(l.teach && l.teach.length, l.id);
    for (const page of l.teach) for (const line of page) assert.ok(line.length <= 62, `${l.id}: line too long: ${line}`);
    for (const q of l.pool || []) { assert.ok(q.choices.length >= 2 && q.answer === 0 && q.explain, l.id); }
  }
  // the beginner rewrite replaced the old jargon-first pages
  assert.ok(!/needed equity = call/.test(JSON.stringify(A.LESSON.l_odds1.teach)));
  // levels: pass with 2+ stars to level up, capped at the max, questions get longer
  const fs = require('fs'), os = require('os'), path = require('path');
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-lv-'));
  const { Profile } = require('../src/profile');
  const ac = new A.Academy(new Profile());
  const l = A.LESSON.l_types;
  const n0 = ac.lessonQuestions(l).length;
  let r;
  for (let i = 0; i < 8; i++) r = ac.finishLesson(l, 5, 5);
  assert.strictEqual(ac.levelOf(l), A.MAX_LEVEL);
  assert.ok(ac.lessonQuestions(l).length >= n0);
  ac.finishLesson(l, 1, 5);
  assert.strictEqual(ac.levelOf(l), A.MAX_LEVEL, 'a bad replay never loses a level');
});

test('browser version: play page, audio downmix, sound cues', () => {
  const assert = require('assert');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'net', 'site.js'), 'utf8');
  assert.ok(/url === '\/play'/.test(src) && /xterm/.test(src), 'play page is routed');
  const { downmix } = require('../src/net/web');
  const { wav } = require('../src/sound')._render;
  const L = new Float32Array(44100).map((_, i) => Math.sin(i / 10) * 0.5), R = L.slice();
  const w = wav({ L, R }), m = downmix(w);
  assert.strictEqual(m.readUInt16LE(22), 1, 'mono'); assert.strictEqual(m.readUInt32LE(24), 22050, '22 kHz');
  assert.ok(Math.abs(m.length - (44 + 44100)) <= 2, 'quarter of the size');
  assert.ok(Math.abs(m.readInt16LE(44 + 2 * 200) / 32000 - Math.sin(400 / 10) * 0.5) < 0.05, 'samples survive');
});

test('public games: fixed tables, listed player tables, lobby API', async () => {
  const assert = require('assert');
  process.env.MP_NO_RECORD = '1';
  const WebSocket = require('ws');
  const { startServer } = require('../src/net/server');
  const srv = await startServer({ port: 0, quiet: true });
  try {
    const open = (hello) => new Promise((res, rej) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`); ws.on('open', () => ws.send(JSON.stringify(hello))); ws.on('message', m => { const d = JSON.parse(m); if (d.t === 'joined') res(ws); if (d.t === 'error') rej(new Error(d.text || d.message)); }); setTimeout(() => rej(new Error('timeout')), 4000); });
    const a = await open({ t: 'hello', name: 'Ace', room: 'HIGH' });
    const b = await open({ t: 'hello', name: 'Bo', room: null, settings: { listed: true, smallBlind: 50, startingChips: 8000 } });
    const c = await open({ t: 'hello', name: 'Cy', room: null, settings: {} }); // private: must not be listed
    const j = await (await fetch(`http://127.0.0.1:${srv.port}/api/tables`)).json();
    const by = Object.fromEntries(j.tables.map(t => [t.name, t]));
    assert.ok(by['Beginner Table'] && by['Main Event'] && by['High Rollers'] && by['Blackjack Pit'], 'fixed tables always listed');
    assert.strictEqual(by['High Rollers'].players, 1); assert.deepStrictEqual(by['High Rollers'].names, ['Ace']);
    assert.strictEqual(by['High Rollers'].bb, 500);
    assert.ok(by["Bo's table"] && by["Bo's table"].bb === 100 && !by["Bo's table"].fixed, 'player table listed with its blinds');
    assert.ok(!j.tables.some(t => t.names.includes('Cy')), 'private tables stay private');
    assert.strictEqual(j.online, 3);
    for (const w of [a, b, c]) w.close();
  } finally { srv.close(); }
});

test('menu music keeps playing between tabs; effects default quieter', () => {
  const assert = require('assert');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.ok(!/function (mainMenu|pokerMenu|casinoMenu|academyMenu)\(\)[^\n]*\n?[^\n]*sound\.setTrack\(/.test(src), 'menus use the soft menuTrack');
  assert.ok(/function menuTrack/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'sound.js'), 'utf8')));
  const fs = require('fs'), os = require('os'), path = require('path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-vol-'));
  const old = process.env.HOME; process.env.HOME = home;
  delete require.cache[require.resolve('../src/config')];
  const config = require('../src/config');
  fs.mkdirSync(path.dirname(config.SETTINGS), { recursive: true });
  fs.writeFileSync(config.SETTINGS, JSON.stringify({ volume: 70 }));
  assert.strictEqual(config.load().volume, 45, 'old default moves to the new quieter default');
  fs.writeFileSync(config.SETTINGS, JSON.stringify({ volume: 90 }));
  assert.strictEqual(config.load().volume, 90, 'a volume the player chose is kept');
  process.env.HOME = old; delete require.cache[require.resolve('../src/config')];
});

test('website scripts all parse', () => {
  const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'web', 'assets');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) new Function(fs.readFileSync(path.join(dir, f), 'utf8'));
});

function withSeed(seed, fn) {
  const real = Math.random;
  Math.random = seeded(seed);
  try { return fn(); } finally { Math.random = real; }
}

test('12 slot machines, all paying back 95-99%; 3 scratch tickets ~95%', () => {
  const assert = require('assert');
  const { MACHINES } = require('../src/casino/machines');
  const { SlotMachine } = require('../src/casino/slotengine');
  assert.strictEqual(MACHINES.length, 12);
  assert.strictEqual(new Set(MACHINES.map(m => m.id)).size, 12, 'unique ids');
  for (const m of MACHINES.filter(m => m.kind === 'video')) {
    for (const k of Object.keys(m.def.pays).concat(['S'])) assert.ok(m.art[k], m.id + ' has art for ' + k);
    // a fixed seed: one lucky jackpot in a random run must not fail the release
    const real = Math.random; let sd = 12345 + m.id.length * 7919;
    Math.random = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    let r; try { r = new SlotMachine(m.def).rtp(400000); } finally { Math.random = real; }
    assert.ok(r > 0.94 && r < 1.0, `${m.id} payback ${r.toFixed(3)}`);
  }
  const sc = require('../src/casino/scratch');
  assert.strictEqual(sc.TICKETS.length, 3);
  for (const t of sc.TICKETS) {
    const r = sc.rtp(t.prizes); assert.ok(r > 0.93 && r < 0.97, t.id + ' ' + r);
    for (let i = 0; i < 300; i++) { const tk = sc.makeTicket(Math.random(), t.prizes); assert.strictEqual(tk.cells.length, 9);
      const n = {}; tk.cells.forEach(c => n[c] = (n[c] || 0) + 1);
      const threes = Object.keys(n).filter(k => n[k] >= 3).map(Number);
      assert.deepStrictEqual(threes, tk.win ? [tk.win] : [], 'only the winning prize appears 3 times'); }
  }
});

test('spin shop: spins cost far more than they pay, the price doubles, 5 a day, never on credit', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const p = new P.Profile(); p.event = () => {}; p.unlock = () => {}; p.bankroll = 1e9;
    const prices = []; for (let i = 0; i < 6; i++) { const r = p.buySpin('mega'); prices.push(r.ok ? r.price : r.error); }
    const megas = p.megaSpins; p.bankroll = 10;
    console.log(JSON.stringify({ prices, megas, broke: p.buySpin('lucky'), bank: p.bankroll }));
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-shop-')), HOLDEM_SERVER: 'localhost:1' }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.deepStrictEqual(r.prices.slice(0, 5), [5e6, 1e7, 2e7, 4e7, 8e7], 'the price doubles with each buy');
  assert.ok(/Sold out/.test(r.prices[5]) && r.megas === 5, 'five a day');
  assert.ok(!r.broke.ok && r.bank === 10, 'no chips, no spin');
  // what each spin pays on average (chips; spin and cosmetic slots counted generously)
  const P = require('../src/profile'), N = P.LUCKY_PRIZES.length;
  const ev = k => { let e = 0; for (let i = 0; i < N; i++) { const pr = i === N - 1 ? 0.02 : 0.98 / (N - 1), it = P.WHEEL_ITEMS[k][i]; e += pr * (it ? (it.spins || it.superSpins ? 2 : 1) * (k === 'super' ? 50000 : 5000) : (k === 'super' ? P.SUPER_PRIZES : P.LUCKY_PRIZES)[i]); } return e; };
  const w = P.MEGA_WEIGHTS, t = w.reduce((a, b) => a + b), mega = 6 * P.MEGA_REEL.reduce((a, v, i) => a + v * w[i] / t, 0);
  for (const [k, v] of [['lucky', ev('lucky')], ['super', ev('super')], ['mega', mega]]) assert.ok(P.SPIN_SHOP[k] > 5 * v, k + ' spin costs over 5x what it pays');
});

test('vault cases pay back under 90%, land on the rolled prize, and a Legendary unlocks the Vault chip set', () => {
  const assert = require('assert');
  const C = require('../src/casino/cases');
  assert.ok(C.RTP < 0.9 && C.RTP > 0.8, 'payback ' + C.RTP);
  assert.strictEqual(C.TIERS.reduce((a, t) => a + t.odds, 0), 1000);
  let n = 0; const seen = [0, 0, 0, 0, 0]; for (let i = 0; i < 1000; i++) seen[C.rollTier(() => (i + 0.5) / 1000)]++;
  assert.deepStrictEqual(seen, C.TIERS.map(t => t.odds), 'odds match the table exactly');
  const P = require('../src/profile');
  assert.ok(P.ACHIEVEMENTS.find(a => a.id === 'h_case_gold') && P.CHIP_SETS.find(c => c.key === 'vault' && c.ach === 'h_case_gold'));
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.ok(src.includes("{ id: 'cases', cat: 1,"), 'in the casino lobby');
  for (const id of ['cases', 'limbo', 'dt', 'reddog']) assert.ok(require('../src/ui/tutorial').has(id), id + ' has a how-to-play');
});

test('every sound effect fades out instead of cutting off (no click at the end)', () => {
  const assert = require('assert');
  const { SOUNDS } = require('../src/sound')._render;
  for (const n of Object.keys(SOUNDS)) for (let v = 0; v < 3; v++) {
    const { L, R } = SOUNDS[n](v), k = L.length;
    assert.ok(Math.max(Math.abs(L[k - 1]), Math.abs(R[k - 1])) < 0.002, n + ' ' + v + ' ends with a click');
  }
});

test('casino wins celebrate: streak badge, big/mega/epic banners, never changes payouts', () => {
  const assert = require('assert');
  const { winTier } = require('../src/casino/base');
  assert.strictEqual(winTier(2), null); assert.strictEqual(winTier(5), 'BIG WIN');
  assert.strictEqual(winTier(15), 'MEGA WIN'); assert.strictEqual(winTier(50), 'EPIC WIN');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'casino', 'base.js'), 'utf8');
  assert.ok(/drawOverlays\(cv, tH\) \{\n    this\.drawBurst/.test(src), 'every casino game draws the win burst');
});

test('new casino games keep a house edge: Limbo, Dragon Tiger, Red Dog', () => {
  const assert = require('assert');
  const L = require('../src/casino/limbo'), D = require('../src/casino/dragontiger'), R = require('../src/casino/reddog');
  // Limbo: P(draw >= t) = 0.97 / t exactly, so payback is 97% at every target (checked on a fine grid of U)
  for (const t of L.STEPS) {
    let wins = 0; const N = 200000;
    for (let i = 0; i < N; i++) if (L.drawLimbo((i + 0.5) / N) >= t) wins++;
    const rtp = wins / N * t; assert.ok(rtp <= 0.9705 && rtp > 0.95, 'limbo ' + t + ' ' + rtp);
  }
  assert.strictEqual(L.drawLimbo(0), 1, 'never below 1×');
  // Dragon Tiger, exact over every pair of ranks in an 8-deck shoe
  const per = 32, tot = 416; let main = 0, tie = 0;
  for (let d = 2; d <= 14; d++) for (let t = 2; t <= 14; t++) {
    const pr = per / tot * (d === t ? per - 1 : per) / (tot - 1);
    main += pr * D.dtReturn('dragon', 100, { r: d }, { r: t }) / 100; tie += pr * D.dtReturn('tie', 100, { r: d }, { r: t }) / 100;
  }
  assert.ok(main > 0.95 && main < 0.97, 'dragon ' + main); assert.ok(tie > 0.85 && tie < 0.95, 'tie ' + tie);
  assert.strictEqual(D.dtReturn('dragon', 100, { r: 14 }, { r: 2 }), 0, 'aces are low');
  assert.strictEqual(D.dtReturn('tiger', 100, { r: 9 }, { r: 9 }), 50, 'a tie loses half');
  // Red Dog, exact (infinite deck), raising on every spread where it helps most: still below 100%
  let ret = 0, stake = 0; const q = 1 / 13;
  for (let a = 2; a <= 14; a++) for (let b = 2; b <= 14; b++) {
    const s = R.spreadOf({ r: a }, { r: b }), st = a !== b && s >= 7 ? 2 : 1; stake += q * q * st;
    if (a === b || s > 0) for (let c = 2; c <= 14; c++) ret += q * q * q * R.redDogReturn({ r: a }, { r: b }, { r: c }, st);
    else ret += q * q * st;
  }
  assert.ok(ret / stake < 1 && ret / stake > 0.95, 'red dog ' + ret / stake);
  assert.strictEqual(R.redDogReturn({ r: 5 }, { r: 7 }, { r: 6 }, 10), 60, 'spread 1 pays 5:1');
  assert.strictEqual(R.redDogReturn({ r: 5 }, { r: 6 }, { r: 9 }, 10), 10, 'next to each other pushes');
  assert.strictEqual(R.redDogReturn({ r: 8 }, { r: 8 }, { r: 8 }, 10), 120, 'three of a kind pays 11:1');
  // all three are in the lobby
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  for (const id of ['limbo', 'dragontiger', 'reddog']) assert.ok(src.includes(`{ id: '${id}', cat:`), id + ' in the casino lobby');
});

test('instant games use their own stage, not the card-table felt', () => {
  const fs = require('fs'), path = require('path');
  for (const g of ['plinko', 'dice', 'hilo', 'scratch', 'mines', 'crash', 'keno', 'tower', 'limbo', 'cases'])
    require('assert').ok(!/drawFelt\(/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'casino', g + '.js'), 'utf8')), g);
});

test('high-roller tour: casinos up to a $5B buy-in, each with its own look; limits grow with bankroll', () => {
  const assert = require('assert');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  const T = require('../src/ui/theme');
  const ids = ['dubai', 'island', 'gala', 'lunar', 'billion', 'crown'];
  let last = 500000;
  for (const id of ids) {
    const m = src.match(new RegExp(`id: '${id}', tour: true[^\\n]*buyIn: (\\d+)`));
    assert.ok(m, id + ' is an open tour table');
    assert.ok(+m[1] > last, id + ' buy-in climbs'); last = +m[1];
    assert.ok(T.VENUES[id], id + ' has a venue look');
  }
  assert.strictEqual(last, 5e9);
  const { Profile } = require('../src/profile');
  const { CasinoScreen } = require('../src/casino/base');
  const lim = bank => Object.create(CasinoScreen.prototype, { profile: { value: { bankroll: bank, inPlay: 0 } } }).tableMax;
  assert.strictEqual(lim(50000), 10000);
  assert.strictEqual(lim(5e7), 5000000, 'a tenth of your bankroll');
  assert.strictEqual(lim(5e10), 100000000, 'tops out at $100M a round');
  assert.ok(require('../src/profile').ACHIEVEMENTS.some(a => a.id === 'bank_10b'));
});

test('big playlist: 16 songs, each with a hook, answer and valid parts; new songs render', () => {
  const assert = require('assert');
  const { SONGS, PLAYLIST } = require('../src/songs');
  const sound = require('../src/sound');
  assert.ok(Object.keys(PLAYLIST).length >= 16);
  assert.deepStrictEqual(sound.web.MUSIC, Object.keys(PLAYLIST));
  for (const [id, d] of Object.entries(SONGS)) {
    assert.ok(d.title && d.bpm >= 60 && d.bpm <= 180, id);
    for (const ph of [d.hook, d.answer]) { assert.ok(ph.length >= 5, id + ' hook'); for (const [b, , l] of ph) assert.ok(b >= 0 && b + l <= 8.01, `${id} hook note fits in 2 bars`); }
    for (const k of Object.keys(d.drums)) assert.strictEqual(d.drums[k].length, 16, `${id} drum ${k}`);
    for (const [st, , l] of d.bass) assert.ok(st >= 0 && st < 16 && l > 0, id + ' bass');
  }
  for (const id of ['pixel', 'bossa']) {
    const o = sound._render.renderMusic(id);
    assert.ok(o.L.length / 44100 > 45, id + ' at least 45s');
    let pk = 0; for (const v of o.L) { assert.ok(v === v, 'no NaN'); pk = Math.max(pk, Math.abs(v)); }
    assert.ok(pk > 0.3 && pk <= 0.8, id + ' level');
  }
});

test('skill rating: divisions, graded labels, raised pots judged, blunders cost more than close calls', () => {
  const assert = require('assert');
  const A = require('../src/academy');
  assert.strictEqual(A.division(1340).name, 'Grinder II');
  assert.strictEqual(A.division(1499).nextName, 'Shark III');
  assert.strictEqual(A.decisionLabel('bad', 0.9), 'Blunder');
  assert.strictEqual(A.decisionLabel('bad', 0.1), 'Inaccuracy');
  const C = (r, s) => ({ r, s });
  const grade = (hole, o, type) => {
    const a = new A.Academy({ bankroll: 0, save() {} }, { file: null }); Object.assign(a.s, { rating: 1200, rd: 80, levelSet: true });
    let ev = null; a.listeners.push(e => { if (e.type === 'decision') ev = e; });
    const seats = [{ inHand: true, hole, chips: 1000 }, { inHand: true, chips: 1000 }, { inHand: true, chips: 1000 }];
    a.noteDecision(Object.assign({ seats, you: 0, dealer: 1, board: [], bb: 10, handNo: 1, legal: { toCall: o.toCall, chips: 1000 } }, o), { type });
    return ev;
  };
  const foldAA = grade([C(14, 0), C(14, 1)], { pot: 45, toCall: 30, currentBet: 30 }, 'fold');
  assert.ok(foldAA && foldAA.label === 'Blunder' && foldAA.delta < 0, 'folding aces to a raise is a blunder');
  const threeBet = grade([C(14, 2), C(13, 2)], { pot: 45, toCall: 30, currentBet: 30 }, 'raise');
  assert.ok(threeBet && threeBet.verdict === 'good' && threeBet.delta > 0);
  const badCall = grade([C(7, 0), C(2, 1)], { board: [C(14, 3), C(9, 2), C(4, 1)], pot: 200, toCall: 100, currentBet: 100 }, 'call');
  assert.ok(badCall && badCall.verdict === 'bad' && Math.abs(badCall.delta) > Math.abs(threeBet.delta));
});

test('rating only moves with real play: quizzes never change it, mega blunders cost the most', () => {
  const assert = require('assert');
  const A = require('../src/academy');
  const P = () => ({ bankroll: 0, save() {}, addXp() {}, unlock() {} });
  const a = new A.Academy(P(), { file: null }); Object.assign(a.s, { rating: 1200, rd: 80, levelSet: true });
  const q = { skill: 'odds', diff: 1500, gen: 'x', seed: 1 };
  for (let i = 0; i < 20; i++) a.answer(q, i % 2 === 0);
  assert.strictEqual(a.rating, 1200, 'quiz answers do not touch the skill rating');
  const C = (r, s) => ({ r, s });
  const seats = [{ inHand: true, hole: [C(7, 0), C(2, 1)], chips: 1000 }, { inHand: true, chips: 1000 }, { inHand: true, chips: 1000 }];
  let ev = null; a.listeners.push(e => { if (e.type === 'decision') ev = e; });
  a.noteDecision({ seats, you: 0, dealer: 1, board: [C(14, 3), C(9, 2), C(4, 1)], bb: 10, pot: 100, currentBet: 0, handNo: 2, legal: { toCall: 0, chips: 1000 } }, { type: 'fold' });
  assert.ok(ev && ev.label === 'Mega blunder' && ev.delta < -15, 'folding when checking is free is a mega blunder');
  const rep = a.report();
  assert.strictEqual(rep.labels['Mega blunder'], 1);
  assert.ok(rep.recent.length === 1 && a.accuracy() === 0);
});

test('cloud save: link, upload, wrong PIN, download web changes, busy and revoked tokens', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, [require('path').join(__dirname, 'cloud_check.js')], { timeout: 60000 }).toString();
  for (const want of ['"missing":true', 'create    {"user":"tester1","direction":"up","ok":true}', '"bankroll":5000000', '"error":"Wrong PIN"', 'pull      {"ok":true,"direction":"down"} {"bankroll":7777777', 'backup exists true', '"busy":true', 'push      {"ok":true,"direction":"up"}', 'link gone: true', 'settings.json has no token: true'])
    assert.ok(out.includes(want), 'cloud check: ' + want + '\n' + out);
});

test('login screen: new account, PIN mismatch, wrong PIN, remembered browser, tiny window', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, [require('path').join(__dirname, 'login_check.js')], { timeout: 30000 }).toString();
  for (const want of ['logo true', 'new true', 'mismatch true', 'created ace true', 'pin hidden true', 'wrong true', 'login ace', 'welcome true true', 'play ace', 'small true'])
    assert.ok(out.includes(want), 'login check: ' + want + '\n' + out);
});

test('every felt has its own working weave; tournaments list the Million Spin and bounties', () => {
  const assert = require('assert');
  const { FELTS } = require('../src/ui/theme');
  const { feltPattern, PATTERN } = require('../src/ui/feltpattern');
  for (const id of Object.keys(FELTS)) {
    assert.ok(PATTERN[id], 'pattern for felt ' + id);
    for (let i = 0; i < 200; i++) { const p = feltPattern(PATTERN[id], i % 40, (i * 7) % 20, (i % 40) - 20, ((i * 7) % 20) - 10, i / 10); assert.ok(Number.isFinite(p.d) && Math.abs(p.d) <= 0.3, id + ' brightness in range'); }
  }
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  for (const want of ["buyIn: 1000000", "'Bounty Hunter Sit & Go'", 'class TourneyRecord']) assert.ok(src.includes(want), want);
});

test('bot names and special guests', () => {
  const assert = require('assert');
  const bot = require('../src/game/bot');
  const { Table } = require('../src/game/table');
  const names = bot.BOT_NAMES.map(x => x[0]);
  assert.ok(names.length >= 200 && new Set(names).size === names.length, 'unique names');
  for (const [, st] of bot.BOT_NAMES) assert.ok(bot.PERSONALITIES[st], st);
  for (const g of bot.GUESTS) assert.ok(bot.isGuest(g.name) && bot.PERSONALITIES[g.style] && g.title && g.line, g.name);
  // never more than one guest at a table, and none unless asked for
  let guests = 0;
  for (let i = 0; i < 2000; i++) { const t = bot.pickBots(5, [], { guests: true }); const k = t.filter(b => b.guest).length; assert.ok(k <= 1); guests += k; }
  assert.ok(guests > 200 && guests < 900, 'guests show up now and then: ' + guests);
  for (let i = 0; i < 500; i++) assert.ok(!bot.pickBots(5).some(b => b.guest), 'no guests by default');
  // knocking one out pays once
  const t = new Table({ smallBlind: 10, bigBlind: 20, startingChips: 1000, guests: true, onGuestBeaten: g => beaten.push(g.name) });
  const beaten = [];
  const hero = t.addHuman('You', () => {}); t.opts.heroId = hero;
  const real = Math.random; Math.random = () => 0.01; const gid = t.addBot(); Math.random = real;
  const gp = t.players.get(gid); assert.ok(gp.guest, 'forced guest');
  const e = t.engine; e.handNo = 5; e.seats[gp.seat].chips = 0; e.seats[gp.seat].inHand = true;
  e.result = { winnerSeats: [t.players.get(hero).seat], pots: [], showdown: true };
  t._checkGuests(); t._checkGuests();
  assert.deepStrictEqual(beaten, [gp.name]);
  t.stop();
});

test("gifts need the owner's signature and are locked to one player", () => {
  const assert = require('assert'), crypto = require('crypto'), fs = require('fs');
  const { giftValid, giftMessage } = require('../src/profile');
  // unsigned and forged gifts are refused
  assert.ok(!giftValid({ id: 'a', amount: 50000, to: 'me' }, 'me'), 'unsigned');
  const fake = crypto.generateKeyPairSync('ed25519').privateKey;
  const g = { id: 'b', amount: 50000, to: 'me' };
  g.sig = crypto.sign(null, Buffer.from(giftMessage(g)), fake).toString('base64');
  assert.ok(!giftValid(g, 'me'), "signed with someone else's key");
  const keyFile = require('path').join(require('os').homedir(), '.mini-poker-gift-key');
  if (fs.existsSync(keyFile)) { // only on the owner's computer
    const key = crypto.createPrivateKey(fs.readFileSync(keyFile));
    const ok = { id: 'c', amount: 1000, to: 'me' };
    ok.sig = crypto.sign(null, Buffer.from(giftMessage(ok)), key).toString('base64');
    assert.ok(giftValid(ok, 'me'), 'real gift');
    assert.ok(!giftValid(ok, 'friend'), "copied into a friend's file");
    assert.ok(!giftValid(Object.assign({}, ok, { amount: 999999 }), 'me'), 'amount edited');
  }
});

test('hidden casino house rules keep chips conserved', () => {
  const { Engine } = require('../src/game/engine');
  const { TRAITS, applyTrait } = require('../src/game/traits');
  const assert = require('assert');
  assert.strictEqual(Object.keys(TRAITS).length, 15);
  let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (const id of Object.keys(TRAITS)) {
    const o = applyTrait(id, { bots: 5, smallBlind: 100, startingChips: 20000 });
    const n = o.bots + 1, e = new Engine({ smallBlind: o.smallBlind, bigBlind: o.smallBlind * 2 });
    for (let i = 0; i < n; i++) e.addPlayer({ id: 'p' + i, name: i ? 'B' + i : 'You', chips: 20000 });
    const table = { opts: { heroId: 'p0' }, players: new Map([['p0', { seat: 0 }]]) };
    let added = 0; const say = e._say.bind(e);
    e._say = (m, k) => { const b = /house pays you ([\d,]+)!/.exec(m); if (b) added += +b[1].replace(/,/g, ''); say(m, k); };
    for (let h = 1; h <= 400; h++) {
      for (const s of e.seats) if (s && s.chips < e.bb * 3) { s.chips += 20000; added += 20000; }
      o.beforeHand(e, table, h); assert.ok(e.startHand(rnd), id);
      let g = 0;
      while (e.status !== 'hand_done') {
        if (e.status === 'street_done') { e.advance(); continue; }
        const L = e.legal(e.toAct), r = rnd();
        e.act(e.toAct, r < 0.25 && !L.canCheck ? { type: 'fold' } : r < 0.15 ? { type: 'raise', amount: Math.min(L.maxRaiseTo, L.minRaiseTo || L.maxRaiseTo) } : L.canCheck ? { type: 'check' } : { type: 'call' });
        assert.ok(++g < 500, id + ' stuck');
      }
      if (o.afterHand) o.afterHand(e, table);
    }
    assert.strictEqual(e.seats.reduce((a, s) => a + (s ? s.chips : 0), 0), n * 20000 + added, id + ' chips');
  }
});

test('unlockables: levels and achievements unlock felts/backs; achievement ids exist', () => {
  const { ACHIEVEMENTS, UNLOCKS, CHALLENGES } = require('../src/profile');
  const T = require('../src/ui/theme');
  const ids = new Set(ACHIEVEMENTS.map(a => a.id));
  assert.strictEqual(ids.size, ACHIEVEMENTS.length, 'unique achievement ids');
  for (const u of UNLOCKS) {
    assert((u.kind === 'felt' ? T.FELTS : T.BACKS)[u.key], 'cosmetic exists: ' + u.key);
    if (u.ach) assert(ids.has(u.ach), 'unlock achievement exists: ' + u.ach);
  }
  assert.strictEqual(new Set(CHALLENGES.map(c => c.id)).size, CHALLENGES.length, 'unique challenge ids');
  const fake = { level: 1, bestLevel: 1, achievements: {} };
  const has = require('../src/profile').Profile.prototype.hasUnlock;
  assert(has.call(fake, UNLOCKS[0]));
  assert(!has.call(fake, UNLOCKS.find(u => u.ach)));
  // equipping overrides every venue's look
  T.useVenue('crash', { myFelt: 'obsidian', myBack: 'galaxy' });
  assert.deepStrictEqual(T.feltCenter, T.FELTS.obsidian.center);
  assert.strictEqual(T.back, T.BACKS.galaxy);
  T.useVenue('menu', {});
});

// Property tests: random hands must always conserve chips, never stall,
// and never let a bot pick an action the engine rejects.
function seeded(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
}

test('engine fuzz: chips conserved, every hand finishes, payouts match pots', () => {
  const rnd = seeded(12345);
  let hands = 0;
  for (let g = 0; g < 300; g++) {
    const e = new Engine({ smallBlind: 5, bigBlind: 10 });
    if (rnd() < 0.3) e.ante = 2;
    if (rnd() < 0.2) e.straddle = true;
    const n = 2 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) e.addPlayer({ id: i, name: 'P' + i, chips: 5 + Math.floor(rnd() * 400) });
    const start = e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0);
    for (let h = 0; h < 30 && e.startHand(); h++) {
      hands++;
      let guard = 0;
      while (e.status !== 'hand_done') {
        assert(++guard < 500, 'hand stalled');
        if (e.status === 'street_done') { e.advance(); continue; }
        const L = e.legal(e.toAct);
        assert(L, 'someone must be able to act');
        const r = rnd();
        const a = r < 0.15 ? { type: 'fold' } : r < 0.4 ? { type: 'call' } : r < 0.5 ? { type: 'check' }
          : r < 0.6 ? { type: 'allin' }
          : { type: 'raise', amount: L.minRaiseTo + Math.floor(rnd() * (L.maxRaiseTo - L.minRaiseTo + 1)) };
        assert(e.act(e.toAct, a).ok, 'engine rejected ' + a.type);
      }
      const paid = Object.values(e.result.winnings).reduce((a, b) => a + b, 0);
      assert.strictEqual(paid, e.result.pots.reduce((a, p) => a + p.amount, 0), 'payouts = pots');
      const now = e.seats.reduce((a, p) => a + (p ? p.chips : 0), 0);
      assert.strictEqual(now, start, 'chips conserved');
      for (let i = 0; i < e.seats.length; i++) if (e.seats[i] && e.seats[i].chips === 0) e.seats[i] = null;
      if (e.activeSeats().length < 2) break;
    }
  }
  assert(hands > 1000, 'enough hands played: ' + hands);
});

test('engine fuzz: players walking out mid-hand never stall the table', () => {
  const rnd = seeded(777);
  for (let g = 0; g < 200; g++) {
    const e = new Engine({ smallBlind: 5, bigBlind: 10 });
    const n = 2 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) e.addPlayer({ id: i, name: 'P' + i, chips: 50 + Math.floor(rnd() * 400) });
    for (let h = 0; h < 25 && e.startHand(); h++) {
      let guard = 0;
      while (e.status !== 'hand_done' && e.status !== 'waiting') {
        assert(++guard < 500, 'stalled after a leave');
        if (rnd() < 0.03) {
          const occ = e.seats.map((p, i) => (p && !p.leaving ? i : -1)).filter(i => i >= 0);
          if (occ.length) e.removePlayer(occ[Math.floor(rnd() * occ.length)]);
        }
        if (e.status === 'hand_done' || e.status === 'waiting') break;
        if (e.status === 'street_done') { e.advance(); continue; }
        const seat = e.toAct;
        assert(seat >= 0 && e.seats[seat], 'toAct is a seated player');
        const L = e.legal(seat);
        assert(L, 'legal actions for the player to act');
        const a = rnd() < 0.5 ? { type: 'call' } : rnd() < 0.5 ? { type: 'fold' } : { type: 'raise', amount: L.minRaiseTo };
        assert(e.act(seat, a).ok, 'action accepted');
      }
      for (let i = 0; i < e.seats.length; i++) if (e.seats[i] && (e.seats[i].chips === 0 || e.seats[i].leaving)) e.seats[i] = null;
      if (e.activeSeats().length < 2) break;
    }
  }
});

test('bots: every decision is a legal engine action (bot vs bot)', () => {
  const { decide, PERSONALITIES } = require('../src/game/bot');
  const styles = Object.keys(PERSONALITIES);
  let decisions = 0;
  for (let g = 0; g < 25; g++) {
    const e = new Engine({ smallBlind: 5, bigBlind: 10 });
    const n = 2 + (g % 5);
    for (let i = 0; i < n; i++) e.addPlayer({ id: i, name: 'Bot' + i + '_' + g, chips: 300 + (i * 97) % 500, isBot: true });
    for (let h = 0; h < 15 && e.startHand(); h++) {
      let guard = 0;
      while (e.status !== 'hand_done') {
        assert(++guard < 400, 'bot hand stalled');
        if (e.status === 'street_done') { e.advance(); continue; }
        const seat = e.toAct;
        const a = decide(e.viewFor(seat), styles[(seat + g) % styles.length]);
        assert(e.act(seat, a).ok, 'bot chose a legal action: ' + JSON.stringify(a));
        decisions++;
      }
      for (let i = 0; i < e.seats.length; i++) if (e.seats[i] && e.seats[i].chips === 0) e.seats[i] = null;
      if (e.activeSeats().length < 2) break;
    }
  }
  assert(decisions > 500, 'enough bot decisions: ' + decisions);
});

// ── hand history, replay, position, accessibility, lockfile ──
function playRecordedHand() {
  const e = new Engine({ smallBlind: 5, bigBlind: 10 });
  e.addPlayer({ id: 'a', name: 'Ann', chips: 500 }); e.addPlayer({ id: 'b', name: 'Bo', chips: 500 });
  e.startHand(() => 0.37);
  let guard = 0;
  while (e.status !== 'hand_done') {
    assert(++guard < 200, 'stalled');
    if (e.status === 'street_done') { e.advance(); continue; }
    e.act(e.toAct, e.legal().canCheck ? { type: 'check' } : { type: 'call' });
  }
  return { e, view: e.viewFor(0) };
}

test('hand history: a finished hand is recorded, formatted and exported', () => {
  const H = require('../src/handhistory');
  const { e, view } = playRecordedHand();
  const rec = H.recordHand(view, 1);
  assert.strictEqual(rec.no, e.handNo);
  assert.strictEqual(rec.players.length, 2);
  assert.strictEqual(rec.board.length, 5, 'checked down to the river');
  assert(rec.lines[0].startsWith('── Hand #'), 'log starts at the hand header');
  assert(rec.players.every(p => p.hole), 'showdown reveals both hands');
  const text = H.formatHand(rec);
  assert(text.includes('Board:') && text.includes('Ann') && text.includes('Bo'));
  const dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'mp-hands-'));
  const file = H.writeExport([rec, rec], dir, new Date('2026-12-13T21:00:00Z'));
  assert(file.endsWith('hands-20261213-210000.txt'), file);
  const out = fs.readFileSync(file, 'utf8');
  assert(out.startsWith('Mini Poker hand history') && out.includes('2 hands'));
  assert.strictEqual(out.split('Hand #' + e.handNo + '  ·  blinds').length - 1, 2, 'one header per hand');
});

test('hand history keeps only the newest hands', () => {
  const H = require('../src/handhistory');
  const list = [];
  for (let i = 0; i < H.MAX_HANDS + 25; i++) H.pushHand(list, { no: i });
  assert.strictEqual(list.length, H.MAX_HANDS);
  assert.strictEqual(list[0].no, 25);
});

test('replay screen shows a saved hand and steps between hands', () => {
  const { _test } = require('../src/app');
  const { Canvas } = require('../src/ui/screen');
  const H = require('../src/handhistory');
  const list = _test.handHistory();
  list.length = 0;
  H.pushHand(list, H.recordHand(playRecordedHand().view, 1));
  H.pushHand(list, H.recordHand(playRecordedHand().view, 2));
  let closed = false;
  const r = new _test.ReplayScreen(0, () => { closed = true; });
  const cv = new Canvas(90, 30);
  r.draw(cv);
  assert(cv.toString().includes('Hand #'), 'header rendered');
  r.key('right');
  assert.strictEqual(r.idx, 1);
  r.key('right');
  assert.strictEqual(r.idx, 1, 'stops at the newest hand');
  r.key('escape');
  assert(closed);
  list.length = 0;
});

test('position: button and cutoff are late, first to act is early, blinds are blinds', () => {
  const { positionOf } = require('../src/game/bot');
  const view = dealer => ({
    dealer, sbSeat: (dealer + 1) % 6, bbSeat: (dealer + 2) % 6,
    seats: [0, 1, 2, 3, 4, 5].map(() => ({ inHand: true })),
  });
  const at = (dealer, you) => positionOf(Object.assign(view(dealer), { you }));
  assert.strictEqual(at(5, 5), 'late', 'button');
  assert.strictEqual(at(5, 4), 'late', 'cutoff');
  assert.strictEqual(at(5, 3), 'middle', 'hijack');
  assert.strictEqual(at(5, 2), 'early', 'under the gun');
  assert.strictEqual(at(5, 0), 'blinds', 'small blind');
  assert.strictEqual(at(5, 1), 'blinds', 'big blind');
});

test('position: late seats open a wider range than the first to act', () => {
  const { decide } = require('../src/game/bot');
  const c = s => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[s[0]] || +s[0], s: 'shdc'.indexOf(s[1]) });
  const view = (dealer, you, hole) => ({
    you, dealer, sbSeat: (dealer + 1) % 6, bbSeat: (dealer + 2) % 6, bb: 10, pot: 15, board: [], currentBet: 10,
    seats: [0, 1, 2, 3, 4, 5].map(i => ({ name: 'S' + i, chips: 500, bet: i === (dealer + 1) % 6 ? 5 : i === (dealer + 2) % 6 ? 10 : 0,
      inHand: true, folded: false, allIn: false, hole: i === you ? hole : [null, null], last: null })),
    legal: { canCheck: false, toCall: 10, minRaiseTo: 20, maxRaiseTo: 510, canRaise: true },
  });
  const openRate = (hole, seat) => withSeed(99, () => {
    let n = 0;
    for (let i = 0; i < 3000; i++) { const a = decide(view(5, seat, hole), 'pro'); if (a.type === 'raise' || a.type === 'allin') n++; }
    return n / 3000;
  });
  const eightSeven = [c('8s'), c('7s')];
  assert(openRate(eightSeven, 4) > openRate(eightSeven, 2) + 0.05, 'cutoff opens 8-7 suited more than under the gun');
  const aceDeuce = [c('Ac'), c('2h')];
  assert(openRate(aceDeuce, 5) > openRate(aceDeuce, 2) + 0.1, 'button opens A-2 more than under the gun');
});

test('accessibility: colorblind swaps win/loss colors, reduce motion stops animation', () => {
  const T = require('../src/ui/theme');
  const before = [T.green, T.red];
  try {
    T.applyAccess({ colorblind: true });
    assert.deepStrictEqual(T.green, [90, 170, 255]);
    assert.deepStrictEqual(T.red, [255, 150, 40]);
    T.applyAccess({ reduceMotion: true, animations: true });
    assert.strictEqual(T.animations, false, 'reduce motion overrides animations on');
    assert.strictEqual(T.still, true);
    T.applyAccess({ animations: true });
    assert.strictEqual(T.animations, true);
    assert.strictEqual(T.still, false);
    assert.deepStrictEqual([T.green, T.red], [[90, 230, 130], [255, 80, 90]], 'default colors back');
  } finally {
    T.applyAccess({});
    assert.deepStrictEqual([T.green, T.red], before);
  }
});

test('lockfile matches package.json (name, version, bin)', () => {
  const pkg = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'package-lock.json'), 'utf8'));
  assert.strictEqual(lock.version, pkg.version);
  assert.strictEqual(lock.packages[''].version, pkg.version);
  assert.deepStrictEqual(lock.packages[''].bin, pkg.bin);
});

test('coach: right move with reasons, tuned to level and play style', () => {
  const c = require('../src/coach'), { fullDeck } = require('../src/game/cards'), d = fullDeck();
  const card = (r, su) => d.find(x => x.r === r && x.s === su);
  const spot = (hole, board, toCall, pot) => ({ you: 0, dealer: 1, bb: 20, pot, currentBet: toCall, board, seats: [{ inHand: true, hole, bet: 0 }, { inHand: true, bet: toCall }, { inHand: true, bet: 0 }], legal: { toCall, canCheck: toCall === 0, minRaiseTo: Math.max(40, toCall * 2), maxRaiseTo: 2000, canRaise: true, currentBet: toCall, bet: 0, chips: 2000 } });
  // junk facing a big raise preflop: fold
  let a = c.advise(spot([card(7, 0), card(2, 1)], [], 120, 150), { level: 'new' });
  assert.strictEqual(a.move, 'fold'); assert.ok(a.why.length >= 2 && a.tip);
  // aces: re-raise
  a = c.advise(spot([card(14, 0), card(14, 1)], [], 60, 90), { level: 'new' });
  assert.strictEqual(a.move, 'raise'); assert.ok(a.size >= 120);
  // flopped set, checked to: bet for value
  a = c.advise(spot([card(9, 0), card(9, 1)], [card(9, 2), card(4, 3), card(13, 0)], 0, 200), { level: 'sharp', fast: true });
  assert.strictEqual(a.move, 'raise'); assert.strictEqual(a.concept, 'Value bet');
  // pot odds are explained to beginners, not to sharp players
  const s2 = spot([card(14, 0), card(5, 0)], [card(12, 0), card(7, 0), card(2, 1)], 100, 200);
  assert.ok(c.advise(s2, { level: 'new', fast: true }).terms.some(t => /Pot odds/.test(t)));
  assert.strictEqual(c.advise(s2, { level: 'sharp', fast: true }).terms.length, 0);
  assert.ok(c.draws([card(14, 0), card(5, 0)], [card(12, 0), card(7, 0), card(2, 1)]).outs >= 9);
  // a made straight is not a draw
  assert.strictEqual(c.draws([card(9, 0), card(8, 1)], [card(7, 2), card(6, 3), card(5, 0)]).outs, 0);
  // board dangers: a flush is possible and you don't have one
  assert.ok(/flush is possible/.test(c.boardDangers([card(14, 1), card(14, 2)], [card(9, 0), card(4, 0), card(13, 0)]).join()));
  assert.deepStrictEqual(c.boardDangers([card(14, 0), card(2, 0)], [card(9, 0), card(4, 0), card(13, 0)]), [], 'you have the flush: nothing to fear from it');
  a = c.advise(spot([card(14, 1), card(14, 2)], [card(9, 0), card(4, 0), card(13, 0)], 0, 200), { level: 'new', fast: true });
  assert.ok(a.why.some(w => /Careful: .*flush/.test(w)), a.why.join(' | '));
  // small pair, cheap call, deep stack: set mining
  a = c.advise(spot([card(4, 0), card(4, 1)], [], 60, 90), { level: 'new' });
  assert.strictEqual(a.concept, 'Set mining'); assert.strictEqual(a.move, 'call');
  // short of chips: a big raise becomes all-in
  const short = spot([card(9, 0), card(9, 1)], [card(9, 2), card(4, 3), card(13, 0)], 0, 400); short.legal.chips = 300; short.legal.maxRaiseTo = 300;
  a = c.advise(short, { level: 'new', fast: true });
  assert.strictEqual(a.move, 'allin'); assert.strictEqual(a.concept, 'Pot committed');
  // play style shows up in the advice
  a = c.advise(spot([card(7, 0), card(2, 1)], [], 120, 150), { level: 'learning', style: { hands: 50, label: 'Calling Station' } });
  assert.ok(/Calling Station/.test(a.personal));
  // verdict after you act
  assert.ok(c.verdict(a, { type: 'fold' }).ok); assert.ok(!c.verdict(a, { type: 'call' }).ok);
  assert.deepStrictEqual([c.levelOf(800), c.levelOf(1200), c.levelOf(1600), c.levelOf(2000)], ['new', 'learning', 'solid', 'sharp']);
  // the table shows it, Y explains it, and there is a Coach table in the menu
  const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.ok(/function startCoached/.test(app) && /drawWhy\(cv\)/.test(app) && /K === 'y'/.test(app));
  assert.ok(/require\('\.\.\/coach'\)\.advise/.test(fs.readFileSync(path.join(__dirname, '../src/ui/table.js'), 'utf8')));
  // leaderboard keeps only known play styles
  assert.ok(/STYLES\.includes\(body\.style\)/.test(fs.readFileSync(path.join(__dirname, '../src/net/leaderboard.js'), 'utf8')));
});

test('hardening: real client IP, game caps, flood control, sane uploads, no escape codes on screen', () => {
  const web = require('../src/net/web');
  // a client can put anything in X-Forwarded-For; the proxy's X-Real-IP / last hop wins
  assert.strictEqual(web.ipOf({ headers: { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' } }), '1.2.3.4');
  assert.strictEqual(web.ipOf({ headers: { 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '6.6.6.6' } }), '9.9.9.9');
  assert.ok(web.plausible({ bankroll: 5000, xp: 10, stats: { hands: 3 } }));
  assert.ok(!web.plausible({ bankroll: 1e16 }) && !web.plausible({ bankroll: 'lots' }) && !web.plausible({ stats: { biggestPot: Infinity } }));
  assert.ok(web.plausible({ bankroll: 1e12 }), "a trillion-chip bankroll is allowed");
  const src = fs.readFileSync(path.join(__dirname, '../src/net/web.js'), 'utf8');
  assert.ok(/MAX_TOTAL/.test(src) && /budget < 1/.test(src));
  assert.ok(/MAX_ROOMS/.test(fs.readFileSync(path.join(__dirname, '../src/net/server.js'), 'utf8')));
  const { Canvas } = require('../src/ui/screen'), c = new Canvas(12, 1);
  c.text(0, 0, 'a\x1b]52;c;x\x07‮b');
  assert.ok(!/[\x00-\x1f\x7f-\x9f‮]/.test(c.ch.join('')));
});

test('offline: background calls pause after a failure, Online features switch, fast launch', () => {
  const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.ok(/function bgFetch/.test(app) && /cfg\.online === false/.test(app) && /opt\('Online features'/.test(app));
  for (const r of ['/score', '/gifts', '/supporter', '/leaderboard', '/api/sponsor']) assert.ok(new RegExp(`bgFetch\\(httpBase\\(\\) \\+ '${r.replace('/', '\\/')}`).test(app), r);
  const cloud = fs.readFileSync(path.join(__dirname, '../src/cloud.js'), 'utf8');
  assert.ok(/offlineAt/.test(cloud) && /timeout: 3000/.test(cloud));
});

test('slots: every video machine has its own scene, frame and big-win rain', () => {
  const { MACHINES } = require('../src/casino/machines'), SC = require('../src/casino/slotscenes'), { Canvas } = require('../src/ui/screen');
  const vids = MACHINES.filter(m => m.kind === 'video');
  const names = new Set();
  for (const m of vids) {
    const sc = SC.scene(m.id);
    assert.ok(sc && sc.name && sc.rain && sc.rain.ch.length, m.id);
    names.add(sc.name);
    const cv = new Canvas(100, 30);
    assert.ok(SC.drawScene(cv, m, 100, 30, 1234.5, { hype: 1 }));
    assert.ok(cv.bg.every(c => c && c.every(v => Number.isFinite(v))), m.id + ' colors');
    const [ch, col] = sc.frame(3, 1);
    assert.ok(typeof ch === 'string' && col.length === 3);
  }
  assert.strictEqual(names.size, vids.length);
});

test('support: Ko-fi link in npm funding, README and the start screen', () => {
  const pkg = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'package.json'), 'utf8'));
  assert.strictEqual(pkg.funding, 'https://ko-fi.com/clujkeebs');
  const readme = fs.readFileSync(require('path').join(__dirname, '..', 'README.md'), 'utf8');
  assert(readme.includes('## Support mini poker') && readme.includes('https://ko-fi.com/clujkeebs'));
  const app = fs.readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert(app.includes('Support mini poker · ko-fi.com/clujkeebs'), 'start screen line');
});

test('mega wheel: 3 reels, each pays $50K+, triples double, one per 25 levels, sendable; wins count toward net won', () => {
  const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-mega-'));
  fs.mkdirSync(path.join(home, '.mini-poker'), { recursive: true });
  // an old save at level 30 from before mega spins existed: backfills one
  fs.writeFileSync(path.join(home, '.mini-poker', 'profile.json'), JSON.stringify({ bankroll: 5000, xp: 50000, savedAt: 1, spinBackfill: true }));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'profile.js'))});
    const p = new P.Profile(), r = { level: p.level, back: p.megaSpins, reel: P.MEGA_REEL };
    p.megaSpins = 1; const b0 = p.bankroll, n0 = P.Profile.prototype && (p.stats.otherNet || 0), reels = p.takeMega();
    r.used = reels.length === 3 && p.megaSpins === 0 && p.takeMega() === null;
    const won = p.awardMega(reels); r.won = won.chips; r.paid = p.bankroll - b0 === won.chips; r.net = (p.stats.otherNet || 0) - n0 === won.chips;
    r.triple = p.megaPrize([5, 5, 5]); r.plain = p.megaPrize([0, 1, 2]);
    const lv = p.level, m0 = p.megaSpins; p.addXp(1e9); r.levelMegas = [p.megaSpins - m0, Math.floor(p.level / P.MEGA_EVERY) - Math.floor(lv / P.MEGA_EVERY) + P.rankFor(p.level).tier - P.rankFor(lv).tier];
    const g0 = p.megaSpins, gb = p.bankroll, gn = p.stats.otherNet; p.claimGifts([{ id: 'mega-test', amount: 5000, megaSpins: 2 }], { trusted: true });
    r.gift = [p.megaSpins - g0, p.bankroll - gb, p.stats.otherNet - gn];
    r.sig = P.giftMessage({ id: 'x', amount: 0, to: 'y', megaSpins: 2 });
    process.stdout.write(JSON.stringify(r));`], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home }) }).toString();
  const r = JSON.parse(out);
  assert.ok(r.level >= 25 && r.back === Math.floor(r.level / 25), 'old saves get one mega spin per 25 levels');
  assert.ok(r.reel.every(v => v >= 50000), 'every reel pays at least $50K');
  assert.ok(r.used && r.paid && r.won >= 150000 && r.net, 'spin used, paid, counted toward net won');
  assert.deepStrictEqual(r.triple, { chips: 3000000, triple: true });
  assert.deepStrictEqual(r.plain, { chips: 225000, triple: false });
  assert.strictEqual(r.levelMegas[0], r.levelMegas[1], 'one mega spin per 25 levels gained, plus one per new rank tier');
  assert.deepStrictEqual(r.gift, [2, 5000, 0], 'mega spins can be gifted; gifts never count as net won');
  assert.ok(r.sig.endsWith('|0|0|2'));
});

test('spin all, 5 daily challenges, 100 regulars per casino, more casinos', () => {
  const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-spinall-'));
  fs.mkdirSync(path.join(home, '.mini-poker'), { recursive: true });
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'profile.js'))});
    const p = new P.Profile(); p.spins = 4; p.superSpins = 2; p.megaSpins = 1;
    const b0 = p.bankroll, r = p.spinAll();
    const res = { r, left: [p.spinsLeft(), p.superSpins, p.megaSpins], gained: p.bankroll - b0 };
    const ch = p.ensureChallenges(); res.daily = ch.list.length; res.uniq = new Set(ch.list.map(c => c.id)).size;
    p.challenges.list = p.challenges.list.slice(0, 3); res.topped = p.ensureChallenges().list.length;
    res.events = P.CHALLENGES.map(c => c.event);
    process.stdout.write(JSON.stringify(res));`], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home }) }).toString();
  const r = JSON.parse(out);
  assert.deepStrictEqual(r.left, [0, 0, 0], 'spin all uses every spin');
  assert.ok(r.r.lucky >= 5 && r.r.super >= 2 && r.r.mega === 1, 'counted every wheel: ' + JSON.stringify(r.r));
  assert.ok(r.gained >= r.r.chips, 'chips added cover the summary (wheel XP can also level you up)');
  assert.ok(r.daily === 5 && r.uniq === 5, 'five different daily challenges');
  assert.strictEqual(r.topped, 5, 'old saves with 3 get topped up to 5');
  for (const e of ['wheelSpin', 'guestKO', 'bountyKO']) assert.ok(r.events.includes(e), e);
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  for (const e of ['wheelSpin', 'guestKO', 'bountyKO']) assert.ok(app.includes(`event('${e}'`) || fs.readFileSync(path.join(__dirname, '..', 'src', 'profile.js'), 'utf8').includes(`event('${e}'`), e + ' is fired');
  // every casino (open, tour and hidden) has its own 100 regulars and its own look
  const { namesFor } = require('../src/game/venuenames'), T = require('../src/ui/theme');
  const ids = [...app.matchAll(/\{ id: '([a-z0-9]+)',(?: tour: true,| secret: \{[^}]*\},)? name:/g)].map(m => m[1]);
  assert.ok(ids.length >= 36, 'lots of casinos: ' + ids.length);
  const seen = new Set();
  for (const id of ids) {
    const n = namesFor(id); assert.strictEqual(new Set(n).size, 100, id + ' has 100 names');
    assert.ok(n.every(x => x.length <= 14), id + ' names fit');
    assert.ok(T.VENUES[id], id + ' has a look');
    const look = T.VENUES[id].felt + '/' + T.VENUES[id].back; assert.ok(!seen.has(look), id + ' look is its own'); seen.add(look);
  }
  const { pickBots } = require('../src/game/bot');
  const crew = pickBots(5, [], { names: namesFor('piratecove') });
  assert.ok(crew.length === 5 && crew.every(b => namesFor('piratecove').includes(b.name)), 'tables seat that casino\'s regulars');
});

test('levels: easier curve, titles to 100, jumped levels still pay their spins once', () => {
  const P = require('../src/profile');
  for (let L = 2; L <= 300; L++) {
    assert.strictEqual(P.levelFor(P.xpForLevel(L)), L, 'exactly enough XP reaches level ' + L);
    assert.strictEqual(P.levelFor(P.xpForLevel(L) - 1), L - 1, 'one XP short stays at level ' + (L - 1));
  }
  assert.ok(P.xpForLevel(45) * 2 < 25 * 44 * 44, 'level 45 takes under half the old XP');
  assert.strictEqual(P.titleFor(100), 'Immortal'); assert.strictEqual(P.titleFor(80), 'Poker God'); assert.strictEqual(P.titleFor(44), 'Legend');
  for (const l of P.LEVEL_MILESTONES) assert.ok(P.ACHIEVEMENTS.find(a => a.id === 'level_' + l), 'achievement for level ' + l);
  const names = P.ACHIEVEMENTS.map(a => a.name); assert.strictEqual(new Set(names).size, names.length, 'no two achievements share a name');
  assert.ok(P.ACHIEVEMENTS.find(a => a.id === 'daily_all').desc.includes(String(P.DAILY_COUNT)), 'daily_all names the real number of dailies');
  const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-curve-'));
  fs.mkdirSync(path.join(home, '.mini-poker'), { recursive: true });
  // a save from the old curve: level 37 (xp 32400), spins already backfilled, 2 spins banked
  fs.writeFileSync(path.join(home, '.mini-poker', 'profile.json'), JSON.stringify({ bankroll: 5000, xp: 32400, savedAt: 1, spinBackfill: true, megaBackfill: true, spins: 2, superSpins: 0, megaSpins: 0 }));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    let p = new P.Profile(); const a = { level: p.level, spins: p.spins, sup: p.superSpins, mega: p.megaSpins, bank: p.bankroll, jump: p.curveJump, l45: !!p.achievements.level_45 };
    p = new P.Profile(); a.again = [p.spins, p.superSpins, p.megaSpins];
    console.log(JSON.stringify(a));
  `], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home, HOLDEM_REMOTE: '' }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.ok(r.level > 37, 'the easier curve raises the level (' + r.level + ')');
  assert.deepStrictEqual(r.jump && r.jump.from, 37);
  const L = r.jump.to;
  assert.ok(r.spins >= 2 + (L - 37), 'one spin per jumped level');
  assert.strictEqual(r.sup >= Math.floor(L / 10) - 3, true);
  assert.ok(r.mega >= Math.floor(L / 25) - 1);
  let jumpChips = 0; for (let l = 38; l <= r.jump.to; l++) jumpChips += l * 500;
  assert.ok(r.bank - 5000 < jumpChips / 2, 'jumped levels pay spins, not chips (got ' + (r.bank - 5000) + ')');
  assert.ok(r.l45, 'milestones already passed unlock on load');
  assert.deepStrictEqual(r.again, [r.spins, r.sup, r.mega], 'the catch-up happens once');
});

test('wheel spins: one per level (backfilled once), super spins every 10 levels, spin gifts', () => {
  // runs in a child process with a throwaway HOME so the real save is never touched
  const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-spins-'));
  fs.mkdirSync(path.join(home, '.mini-poker'), { recursive: true });
  // an old save at level 12 (xp 1650) from before spins existed
  fs.writeFileSync(path.join(home, '.mini-poker', 'profile.json'), JSON.stringify({ bankroll: 5000, xp: 1650, savedAt: 1 }));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const r = {};
    let p = new P.Profile(); p.unlock = () => {}; p.checkBankroll = () => {};
    r.level = p.level; r.back = [p.spins, p.superSpins];
    p = new P.Profile(); r.reload = [p.spins, p.superSpins];           // backfill happens once
    p.unlock = () => {}; p.checkBankroll = () => {}; p.checkNear = () => {};
    p.spins = 0; p.superSpins = 0; p.xp = P.xpForLevel(9);            // level 9
    p.addXp(P.xpForLevel(10) - p.xp);                                  // → level 10
    r.lv10 = [p.level, p.spins, p.superSpins];
    p.addXp(P.xpForLevel(13) - p.xp);                                  // 10 → 13: three spins, no super
    r.lv13 = [p.level, p.spins, p.superSpins];
    p.spins = 1; p.superSpins = 1; p.lastSpin = null;
    p.takeSpin(); r.daily = [p.spins, p.dailyReady()];                  // the free daily spin goes first
    p.takeSpin(); r.banked = p.spins;
    r.none = p.takeSpin();
    const i = p.takeSpin('super'); r.superI = i; const b0 = p.bankroll; r.superWon = p.awardSpin(0, 'super').chips - P.LUCKY_PRIZES[0] * 10; r.superPaid = p.bankroll - b0 === P.SUPER_PRIZES[0];
    // item slots: extra spins, XP, and a cosmetic only the wheel gives (chips if you already own it)
    p.event = () => {}; // a daily challenge finished by these spins would add 15 XP on some dates
    const s0 = p.spins, ss0 = p.superSpins, xp0 = p.xp;
    p.awardSpin(2, 'lucky'); p.awardSpin(2, 'super'); p.awardSpin(6, 'lucky');
    r.items = [p.spins - s0, p.superSpins - ss0, p.xp - xp0];
    const back = P.UNLOCKS.find(u => u.key === 'luckystar');
    r.ownedBefore = p.hasUnlock(back); const first = p.awardSpin(9, 'lucky'); r.ownedAfter = p.hasUnlock(back) && first.unlock === 'back:luckystar';
    const b1 = p.bankroll, dupe = p.awardSpin(9, 'lucky'); r.dupe = [dupe.chips, p.bankroll - b1, p.wheelItems.length];
    r.req = p.unlockReq(P.UNLOCKS.find(u => u.key === 'jackpot'));
    p.superSpins = 0;
    r.superLeft = p.superSpins; r.superNone = p.takeSpin('super');
    p.spins = 0; p.superSpins = 0;
    p.claimGifts([{ id: 'srv-a', amount: 0, spins: 30, superSpins: 2 }], { trusted: true });
    p.claimGifts([{ id: 'srv-a', amount: 0, spins: 30 }], { trusted: true });          // same id: once
    p.claimGifts([{ id: 'x', amount: 0, spins: 99, to: 'me' }]);                         // unsigned: refused
    p.claimGifts([{ id: 'srv-b', amount: 0, spins: -5 }], { trusted: true });           // nothing to give
    r.gifted = [p.spins, p.superSpins];
    r.saved = JSON.parse(require('fs').readFileSync(${JSON.stringify(path.join(home, '.mini-poker', 'profile.json'))}, 'utf8')).spins;
    // the signature covers spins: a signed chip gift can't be edited into spins
    r.msg = [P.giftMessage({ id: 'g', amount: 5, to: 't' }), P.giftMessage({ id: 'g', amount: 0, to: 't', spins: 3 })];
    console.log(JSON.stringify(r)); process.exit(0);
  `], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home, HOLDEM_REMOTE: '' }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.strictEqual(r.level, 12);
  assert.deepStrictEqual(r.back, [12, 1], 'one spin per level reached, one super per 10 levels');
  assert.deepStrictEqual(r.reload, [12, 1], 'backfill is not given twice');
  assert.deepStrictEqual(r.lv10, [10, 1, 1], 'level 10 gives a spin and a super spin');
  assert.deepStrictEqual(r.lv13, [13, 4, 1], 'three more levels, three more spins');
  assert.deepStrictEqual(r.daily, [1, false], 'daily spin used before banked ones');
  assert.strictEqual(r.banked, 0);
  assert.strictEqual(r.none, null, 'no spins left');
  assert.ok(r.superI != null && r.superWon === 0 && r.superPaid, 'super wheel pays ten times the lucky prize');
  assert.deepStrictEqual(r.items, [1, 1, 250], '+1 spin, +1 super spin, +250 XP');
  assert.ok(!r.ownedBefore && r.ownedAfter, 'the wheel gives the Lucky Star back');
  assert.deepStrictEqual(r.dupe, [5000, 5000, 1], 'a second copy pays chips instead');
  assert.ok(/Super Wheel/.test(r.req));
  assert.strictEqual(r.superLeft, 0); assert.strictEqual(r.superNone, null);
  assert.deepStrictEqual(r.gifted, [30, 2], 'spin gifts land once; unsigned and empty gifts are ignored');
  assert.strictEqual(r.saved, 30, 'spins are saved');
  assert.strictEqual(r.msg[0], 'mini-poker-gift|g|5|t', 'chip gifts sign the same as before');
  assert.notStrictEqual(r.msg[1], 'mini-poker-gift|g|0|t');
});

test('prestige: level 100 restarts at 1 with a star, keeps chips and unlocks, more XP, ranks above level', () => {
  const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-prestige-'));
  fs.mkdirSync(path.join(home, '.mini-poker'), { recursive: true });
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const p = new P.Profile(); p.checkBankroll = () => {};
    const r = {};
    p.xp = P.xpForLevel(99); r.early = [p.canPrestige(), p.doPrestige()];
    p.xp = P.xpForLevel(100); p.bankroll = 7000000; p.checkAll(); p.xp = P.xpForLevel(100); p.bankroll = 7000000; // as in real play, level and rank achievements unlock on the way up
    const lvUnlock = P.UNLOCKS.filter(u => !u.ach && !u.wheel && !u.supporter && u.level > 1).pop();
    r.ownedBefore = p.hasUnlock(lvUnlock);
    const m0 = p.megaSpins, s0 = p.superSpins;
    r.reward = p.doPrestige();
    r.after = [p.level, p.prestige, p.bankroll, p.megaSpins - m0, p.superSpins - s0, p.hasUnlock(lvUnlock), !!p.achievements.prestige_1, p.bestLevel];
    const x0 = p.xp; for (let i = 0; i < 10; i++) p.addXp(1); r.gain = p.xp - x0;  // 10 XP at +10% = 11
    for (let i = 2; i <= 12; i++) { p.xp = P.xpForLevel(100); p.doPrestige(); }
    r.max = [p.prestige, p.canPrestige(), !!p.achievements.prestige_10];
    const q = new P.Profile(); r.saved = [q.prestige, q.peakLevel >= 100];
    console.log(JSON.stringify(r));
  `], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home, HOLDEM_REMOTE: '' }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.deepStrictEqual(r.early, [false, null], 'no prestige before level 100');
  assert.ok(r.ownedBefore, 'a level unlock is owned at 100');
  assert.deepStrictEqual(r.reward, { megaSpins: 2, superSpins: 10, chipSet: 'star1' });
  // the Born Again achievement's 100 XP lifts a fresh prestige straight to level 2 (+$1,000)
  assert.ok(r.after[0] <= 2 && r.after[1] === 1, 'back near level 1 with star 1: ' + r.after);
  assert.ok(r.after[2] >= 7000000 && r.after[2] <= 7002000, 'chips kept');
  assert.deepStrictEqual(r.after.slice(3), [2, 10, true, true, 100], 'spins paid, unlock kept, achievement, best level remembered');
  assert.strictEqual(r.gain, 11, 'prestige 1 earns 10% more XP, fractions carry');
  assert.deepStrictEqual(r.max, [10, false, true], 'prestige stops at 10');
  assert.deepStrictEqual(r.saved, [10, true], 'prestige is saved');
  // the server keeps it and ranks prestige above raw level
  const old = process.env.DATA_DIR; process.env.DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-lbp-'));
  try {
    const { Leaderboard } = require('../src/net/leaderboard');
    const b = new Leaderboard(); b.sshRows = () => []; b.save = () => {};
    assert.ok(b.submit({ id: 'aaaaaaaa1', name: 'High', xp: require('../src/profile').xpForLevel(90), bankroll: 1 }, '1.1.1.1'));
    assert.ok(b.submit({ id: 'bbbbbbbb2', name: 'Star', xp: 100, prestige: 2, bankroll: 1 }, '1.1.1.1'));
    assert.ok(b.submit({ id: 'cccccccc3', name: 'Cheat', xp: 100, prestige: 999, bankroll: 1 }, '1.1.1.2'));
    const t = b.top(10);
    assert.deepStrictEqual(t.level.map(r => r.name), ['Cheat', 'Star', 'High']);
    assert.strictEqual(t.level[0].prestige, 10, 'prestige is capped at 10');
    assert.strictEqual(t.level[1].prestige, 2);
  } finally { if (old == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = old; }
});

test('animations: spin all rolls then lands, level-up banner, unlock reveal; 17 new unlockables', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const { _test } = require(${JSON.stringify(path.join(__dirname, '../src/app'))});
    const { Canvas } = require(${JSON.stringify(path.join(__dirname, '../src/ui/screen'))});
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const T = require(${JSON.stringify(path.join(__dirname, '../src/ui/theme'))});
    _test.setCfg({ server: 'localhost:1', online: false, name: 'Me' }); _test.setProfile(new P.Profile()); T.animations = true;
    const text = cv => cv.ch.join('');
    const r = { lucky: 3, super: 1, mega: 0, chips: 25000, xp: 0, triples: 0, items: [] };
    let backed = 0; const s = new _test.SpinAllScreen(() => backed++, r), o = {};
    let cv = new Canvas(90, 26); s.draw(cv); o.rolling = text(cv).includes('any key to skip') && !text(cv).includes('YOU WON');
    s.key(); o.skipNoBack = backed === 0;
    cv = new Canvas(90, 26); s.draw(cv); o.landed = text(cv).includes('YOU WON');
    s.t0 -= 99999; s.key(); o.back = backed === 1;
    _test.showFx({ type: 'level', level: 7, title: 'Regular' }); cv = new Canvas(90, 26); _test.drawFx(cv); _test.fxState().at -= 800;
    cv = new Canvas(90, 26); _test.drawFx(cv); o.level = text(cv).includes('L E V E L') && text(cv).includes('Regular');
    o.levelKeepsKeys = _test.fxKey() === false;
    _test.fxState().at -= 99999; _test.drawFx(new Canvas(90, 26));
    _test.showFx({ type: 'unlock', kind: 'felt', key: 'sapphire', label: 'Sapphire Hall', more: 0 }); _test.drawFx(new Canvas(90, 26)); _test.fxState().at -= 1200;
    cv = new Canvas(90, 26); _test.drawFx(cv); o.unlock = text(cv).includes('NEW FELT UNLOCKED') && text(cv).includes('Sapphire Hall');
    o.unlockCloses = _test.fxKey() === true && _test.fxState() === null;
    console.log(JSON.stringify(o)); process.exit(0);
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-home-')), HOLDEM_SERVER: 'localhost:1', HOLDEM_CLOUD: 'http://localhost:1' }) }).toString();
  const o = JSON.parse(out.trim().split('\n').pop());
  assert.deepStrictEqual(o, { rolling: true, skipNoBack: true, landed: true, back: true, level: true, levelKeepsKeys: true, unlock: true, unlockCloses: true });
  const P = require('../src/profile');
  const fresh = ['sapphire', 'phoenix', 'tangerine', 'tiger', 'orchid', 'frost', 'graphite', 'velvet', 'solarflare', 'matrix', 'immortal', 'starforged', 'prism', 'crownjewel', 'megastar', 'chipstack', 'marathon'];
  for (const k of fresh) assert.ok(P.UNLOCKS.some(u => u.key === k), 'unlockable ' + k);
  const keys = P.UNLOCKS.map(u => u.kind + ':' + u.key);
  assert.strictEqual(new Set(keys).size, keys.length, 'no duplicate unlockables');
  for (const u of P.UNLOCKS) if (u.ach) assert.ok(P.ACHIEVEMENTS.some(a => a.id === u.ach), 'achievement exists: ' + u.ach);
});

test('scratcher gifts: up to $1B on a golden ticket, prizes revealed last, any key scratches', () => {
  const assert = require('assert');
  const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-scr-'));
  const old = process.env.DATA_DIR; process.env.DATA_DIR = data;
  const { Leaderboard } = require('../src/net/leaderboard');
  const board = new Leaderboard();
  if (old === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = old;
  board.submit({ id: 'sammy1234567', name: 'Sammy', bankroll: 5000, xp: 0 }, '10.0.0.9');
  assert.ok(!board.addGift('Sammy', 1e9 + 1, 'x').ok, 'gifts cap at $1B');
  assert.ok(!board.addGift('Sammy', 0, 'x', { spins: 5, scratch: true }).ok, 'a scratcher needs chips');
  assert.ok(!board.addGift('Sammy', 1e9 + 1, 'x', { scratch: true }).ok, 'scratchers cap at $1B');
  const r = board.addGift('Sammy', 10e6, 'Golden ticket', { scratch: true });
  assert.ok(r.ok);
  const g = board.giftsFor('sammy1234567');
  assert.strictEqual(g[0].scratch, true); assert.strictEqual(g[0].amount, 10e6);
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const { _test } = require(${JSON.stringify(path.join(__dirname, '../src/app'))});
    const { Canvas } = require(${JSON.stringify(path.join(__dirname, '../src/ui/screen'))});
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    _test.setCfg({ server: 'localhost:1', online: false, name: 'Me' }); _test.setProfile(new P.Profile());
    const o = { early: true };
    for (let t = 0; t < 50; t++) { _test.startScratchGift({ amount: 10e6, note: 'x' }); const g = _test.scratchState(); if (g.order.slice(0, 6).some(i => g.cells[i] === g.prize) || g.cells.filter(c => c === g.prize).length !== 3) o.early = false; }
    const g = _test.scratchState(); g.at -= 1000;
    for (let i = 0; i < 9; i++) _test.scratchKey();
    o.done = !!g.doneAt; g.doneAt -= 1000;
    const cv = new Canvas(90, 28); _test.drawScratchGift(cv); o.text = cv.ch.join('').includes('10,000,000 added');
    o.close = _test.scratchKey() && _test.scratchState() === null;
    o.short = [_test.shortMoney(10e6), _test.shortMoney(2.5e6), _test.shortMoney(750000)];
    const p = new P.Profile(); let seen = null; p.onUnlock(e => { if (e.type === 'gift') seen = e; });
    p.claimGifts([{ id: 'srv-scr1', amount: 10e6, scratch: true, note: 'Golden ticket' }], { trusted: true });
    o.claim = !!(seen && seen.scratch);
    console.log(JSON.stringify(o)); process.exit(0);
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-home-')), HOLDEM_SERVER: 'localhost:1', HOLDEM_CLOUD: 'http://localhost:1' }) }).toString();
  assert.deepStrictEqual(JSON.parse(out.trim().split('\n').pop()), { early: true, done: true, text: true, close: true, short: ['$10M', '$2.5M', '$750K'], claim: true });
});

test('1,000 levels and ten ranks: flat late curve, rank-ups pay spins not chips, server keeps rank', () => {
  const assert = require('assert');
  const P = require('../src/profile');
  assert.strictEqual(P.MAX_LEVEL, 1000);
  for (const l of [1, 2, 50, 99, 100, 101, 400, 999, 1000]) { assert.strictEqual(P.levelFor(P.xpForLevel(l)), l, 'level ' + l); if (l > 1) assert.strictEqual(P.levelFor(P.xpForLevel(l) - 1), l - 1); }
  assert.strictEqual(P.levelFor(1e15), 1000, 'capped at 1,000');
  assert.strictEqual(P.xpForLevel(101) - P.xpForLevel(100), P.LATE_STEP);
  assert.deepStrictEqual([1, 9, 24, 25, 75, 150, 250, 400, 550, 700, 850, 999, 1000].map(l => P.rankFor(l).name),
    ['Bronze III', 'Bronze II', 'Bronze I', 'Silver III', 'Gold III', 'Platinum III', 'Diamond III', 'Master III', 'Grandmaster III', 'Champion III', 'Legend III', 'Legend I', 'Mythic']);
  for (let l = 2; l <= 1000; l++) assert.ok(P.rankFor(l).index >= P.rankFor(l - 1).index, 'ranks never go down as levels go up');
  for (const t of P.RANK_TIERS.slice(1)) assert.ok(P.ACHIEVEMENTS.some(a => a.id === 'rank_' + t.id), 'achievement for ' + t.name);
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const p = new P.Profile(); p.event = () => {}; const ev = [];
    p.onUnlock(e => ev.push(e));
    p.xp = P.xpForLevel(300); const b0 = p.bankroll, s0 = p.superSpins, m0 = p.megaSpins;
    p.addXp(P.xpForLevel(301) - p.xp);
    const lvl = ev.find(e => e.type === 'level');
    p.xp = P.xpForLevel(399); ev.length = 0; const s1 = p.superSpins, m1 = p.megaSpins;
    p.addXp(P.xpForLevel(400) - p.xp);
    const rk = ev.find(e => e.type === 'rank');
    p.xp = P.xpForLevel(1000) + 5e6; const top = p.levelProgress();
    console.log(JSON.stringify({ reward: lvl.reward, rank: rk && rk.rank.name, mega: p.megaSpins - m1 >= 1, tierMega: rk && rk.megaSpins, top, master: !!p.achievements.rank_master }));
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-rank-')) }) }).toString();
  const o = JSON.parse(out.trim().split('\n').pop());
  assert.strictEqual(o.reward, 50000, 'level-up chips stop growing after level 100');
  assert.strictEqual(o.rank, 'Master III'); assert.strictEqual(o.tierMega, 1); assert.ok(o.mega);
  assert.ok(o.master, 'rank achievement unlocks');
  assert.deepStrictEqual(o.top, { level: 1000, frac: 1, toNext: 0, max: true });
});

test('crews: join, start and leave from the game; crews board adds members up', () => {
  const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-crew-'));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    process.env.DATA_DIR = ${JSON.stringify(data)};
    (async () => {
      const srv = await require(${JSON.stringify(path.join(__dirname, '../src/net/server'))}).startServer({ port: 0, quiet: true });
      const B = 'http://127.0.0.1:' + srv.port, r = {};
      const post = (u, b) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(x => x.json());
      await post('/score', { id: 'aaaa11112222', name: 'Alice', xp: 500, bankroll: 20000 });
      await post('/score', { id: 'bbbb33334444', name: 'Bob', xp: 100, bankroll: 5000 });
      r.start = await post('/api/crew', { id: 'aaaa11112222', tag: 'aces', tagColor: '#ff6b6b' });
      r.noCode = await post('/api/crew', { id: 'bbbb33334444', tag: 'ACES' });
      r.join = await post('/api/crew', { id: 'bbbb33334444', tag: 'ACES', tagColor: '#ff6b6b', code: r.start.crew.code });
      r.bad = await post('/api/crew', { id: 'bbbb33334444', tag: 'X' });
      r.long = await post('/api/crew', { id: 'bbbb33334444', tag: 'TOOLONG' });
      let lb = await (await fetch(B + '/leaderboard?id=bbbb33334444')).json();
      r.crews = lb.crews; r.myTag = lb.myTag;
      r.leave = await post('/api/crew', { id: 'bbbb33334444', tag: '' });
      lb = await (await fetch(B + '/leaderboard?id=bbbb33334444')).json();
      r.after = [lb.myTag, lb.crews.map(g => g.members)];
      const { Cards } = require(${JSON.stringify(path.join(__dirname, '../src/net/cards'))});
      r.ssh = new Cards(null).setTag('ssh-acct-x', 'ACES', null, false).ok;
      console.log(JSON.stringify(r)); process.exit(0);
    })().catch(e => { console.error(e); process.exit(1); });
  `]).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.deepStrictEqual([r.start.ok, r.start.tag, r.start.tagColor], [true, 'ACES', '#ff6b6b'], 'a crew tag is cleaned up and saved');
  assert.ok(!r.noCode.ok && r.noCode.needsCode, 'joining any crew needs its invite code');
  assert.ok(r.join.ok && r.join.crew.code, 'with the code you join; members of a public crew see the code');
  assert.ok(!r.bad.ok && !r.long.ok, 'tags must be 2 to 4 letters or numbers');
  assert.strictEqual(r.myTag, 'ACES');
  assert.deepStrictEqual(r.crews.map(g => [g.tag, g.members, g.bankroll, g.captain]), [['ACES', 2, 25000, 'Alice']], 'both players count toward the crew');
  assert.deepStrictEqual(r.after, ['', [1]], 'leaving takes you off the crew');
  assert.strictEqual(r.ssh, false, 'SSH ids can only change their crew from the game on the server');
});

test('achievements already earned get unlocked and paid; chip sets come from levels, prestige and achievements', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const p = new P.Profile(); p.event = () => {};
    // a player past 25 hands and 100 pot wins before those achievements existed
    p.stats.hands = 730; p.stats.handsWon = 272; p.achievements.hands_100 = 1;
    const x0 = p.xp; const n = p.checkAll();
    const r = { n, got: ['hands_25', 'wins_100', 'hands_100'].map(k => !!p.achievements[k]), xp: p.xp - x0, again: p.checkAll() };
    // bankroll reached once counts even after losing it
    p.stats.maxBankroll = 2e6; p.bankroll = 10; p.save(); r.bank = !!p.achievements.bank_1m;
    r.chips0 = p.ownedChipSets();
    p.xp = P.xpForLevel(100); p.checkAll(); r.prest = p.doPrestige(); r.chips1 = p.ownedChipSets();
    r.star2 = p.hasChipSet('star2'); r.req = p.chipSetReq(P.CHIP_SETS.find(c => c.key === 'star2'));
    console.log(JSON.stringify(r));
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-ach-')) }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.deepStrictEqual(r.got, [true, true, true], 'stuck achievements unlock');
  assert.ok(r.n >= 2 && r.xp >= 90, 'and pay their XP');
  assert.strictEqual(r.again, 0, 'only once');
  assert.ok(r.bank, 'bankroll milestones count the best bankroll reached');
  assert.ok(!r.chips0.includes('star1') && r.chips1.includes('star1') && r.chips1.includes('ruby'), 'prestige 1 gives the Starlight chip set, level 20 gives Ruby');
  assert.strictEqual(r.prest.chipSet, 'star1'); assert.strictEqual(r.star2, false); assert.ok(/prestige 2/.test(r.req));
  const T = require('../src/ui/theme');
  for (const c of require('../src/profile').CHIP_SETS) assert.strictEqual((T.CHIPSETS[c.key].colors || []).length, 10, c.key + ' has 10 colours');
  T.chipSkin = T.CHIPSETS.ruby.colors;
  const { Canvas } = require('../src/ui/screen'); const tbl = require('../src/ui/table');
  if (tbl.chipRow) { const cv = new Canvas(10, 1); tbl.chipRow(cv, 0, 0, 1000000); assert.strictEqual(cv.ch[0], '●', 'chips stay a plain ●'); }
  T.chipSkin = null;
});

test('crew perks: more XP, daily lucky + super spin for crews of 2+, no chips, once a day', () => {
  const assert = require('assert');
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    const P = require(${JSON.stringify(path.join(__dirname, '../src/profile'))});
    const p = new P.Profile(); p.event = () => {}; const r = {};
    p.xp = 0; let x = p.xp; p.addXp(100); r.solo = p.xp - x;
    p.setCrew('ACES', 1); r.join = !!p.achievements.crew_join; r.chipset = p.hasChipSet('crewcolors');
    x = p.xp; p.addXp(100); r.one = p.xp - x;
    r.soloDaily = p.claimCrewDaily();
    p.setCrew('ACES', 6); r.squad = !!p.achievements.crew_5;
    x = p.xp; p.addXp(100); r.six = p.xp - x;
    const b = p.bankroll, s0 = p.spins, ss0 = p.superSpins;
    r.daily = p.claimCrewDaily(); r.got = [p.spins - s0, p.superSpins - ss0, p.bankroll - b];
    r.again = p.claimCrewDaily();
    const q = new P.Profile(); q.setCrew('ACES', 6); r.afterReload = q.claimCrewDaily();
    p.setCrew('', 0); x = p.xp; p.addXp(100); r.left = p.xp - x;
    console.log(JSON.stringify(r));
  `], { env: Object.assign({}, process.env, { HOME: fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-crewperk-')) }) }).toString();
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.strictEqual(r.solo, 100);
  assert.ok(r.join && r.chipset, 'joining unlocks Band Together and the Crew Colors chip set');
  assert.strictEqual(r.one, 105, '+5% XP in a crew');
  assert.strictEqual(r.soloDaily, null, 'a one-person crew gets no daily spins');
  assert.ok(r.squad, '5+ members unlocks Squad Goals');
  assert.strictEqual(r.six, 110, '+10% XP at most');
  assert.deepStrictEqual(r.got, [1, 1, 0], 'daily crew bonus: 1 lucky + 1 super spin, no chips');
  assert.strictEqual(r.again, null, 'once a day');
  assert.strictEqual(r.afterReload, null, 'still once a day after restarting the game');
  assert.strictEqual(r.left, 100, 'leaving the crew ends the XP bonus');
});

test('crews need an invite code to join; private crews hide it from members, only the captain changes it', () => {
  const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-crewp-'));
  const out = require('child_process').execFileSync(process.execPath, ['-e', `
    process.env.DATA_DIR = ${JSON.stringify(data)};
    (async () => {
      const srv = await require(${JSON.stringify(path.join(__dirname, '../src/net/server'))}).startServer({ port: 0, quiet: true });
      const B = 'http://127.0.0.1:' + srv.port, r = {};
      const post = (u, b) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(x => x.json());
      const A = 'aaaa11112222', Bo = 'bbbb33334444', C = 'cccc55556666';
      for (const [id, name] of [[A, 'Alice'], [Bo, 'Bob'], [C, 'Cara']]) await post('/score', { id, name, xp: 100, bankroll: 1000 });
      r.start = await post('/api/crew', { id: A, tag: 'VIP', private: true });
      const code = r.start.crew && r.start.crew.code;
      r.noCode = await post('/api/crew', { id: Bo, tag: 'VIP' });
      r.wrong = await post('/api/crew', { id: Bo, tag: 'VIP', code: 'ZZZZZZ' });
      r.right = await post('/api/crew', { id: Bo, tag: 'VIP', code: code.toLowerCase() });
      r.bobSet = await post('/api/crew', { id: Bo, action: 'public' });
      let lb = await (await fetch(B + '/leaderboard?id=' + Bo)).json();
      r.listPrivate = lb.crews[0].private; r.bobInfo = lb.myCrewInfo;
      r.web = (await (await fetch(B + '/api/leaderboard')).json()).crews[0];
      r.newcode = await post('/api/crew', { id: A, action: 'newcode' });
      r.oldCode = await post('/api/crew', { id: C, tag: 'VIP', code });
      r.pub = await post('/api/crew', { id: A, action: 'public' });
      r.open = await post('/api/crew', { id: C, tag: 'VIP' });
      r.openCode = await post('/api/crew', { id: C, tag: 'VIP', code: r.newcode.code });
      r.pubStart = await post('/api/crew', { id: C, tag: 'OPEN' });
      r.anyone = await post('/api/crew', { id: Bo, tag: 'OPEN' });
      r.anyoneCode = await post('/api/crew', { id: Bo, tag: 'OPEN', code: r.pubStart.crew.code });
      // the captain leaves: a member can take over
      await post('/api/crew', { id: C, tag: '' });
      r.takeover = await post('/api/crew', { id: Bo, action: 'private' });
      console.log(JSON.stringify({ r, code })); process.exit(0);
    })().catch(e => { console.error(e); process.exit(1); });
  `]).toString();
  const { r, code } = JSON.parse(out.trim().split('\n').pop());
  assert.ok(r.start.ok && r.start.crew.captain && r.start.crew.private && /^[A-Z2-9]{6}$/.test(code), 'starting a private crew gives the captain a 6-letter code');
  assert.ok(!r.noCode.ok && r.noCode.private, 'no code: refused, and the game knows to ask for one');
  assert.ok(!r.wrong.ok && /Wrong/.test(r.wrong.error), 'wrong code refused');
  assert.ok(r.right.ok && r.right.crew && !r.right.crew.captain && !r.right.crew.code, 'right code (any case) joins; members never see the code');
  assert.ok(!r.bobSet.ok, 'only the captain can make it public');
  assert.strictEqual(r.listPrivate, true); assert.strictEqual(r.web.private, true, 'website shows it as private');
  assert.deepStrictEqual(r.bobInfo, { tag: 'VIP', private: true, captain: false }, 'member view hides the code');
  assert.ok(r.newcode.ok && r.newcode.code !== code && !r.oldCode.ok, 'a new code stops the old one working');
  assert.ok(r.pub.ok && !r.pub.private && !r.open.ok && r.openCode.ok && r.openCode.crew.code === r.newcode.code, 'public crews still need the code, and their members can see it');
  assert.ok(r.pubStart.ok && !r.pubStart.crew.private && r.pubStart.crew.code && !r.anyone.ok && r.anyoneCode.ok, 'every new crew gets a code; nobody joins without it');
  assert.ok(r.takeover.ok && r.takeover.captain && r.takeover.code, 'when the captain leaves, a member can take over');
});

test('admin gifts can be big: up to $1B a gift, scratchers too; more is refused', () => {
  const assert = require('assert');
  const old = process.env.DATA_DIR; process.env.DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-giftcap-'));
  try {
    const { Leaderboard } = require('../src/net/leaderboard');
    const b = new Leaderboard(); b.scores.p1 = { id: 'p1', name: 'Samuel', bankroll: 1000 }; b.sshRows = () => [];
    assert.ok(b.addGift('samuel', 25e6, 'hi').ok, '$25M in one gift');
    assert.ok(b.addGift('samuel', 1e9, 'hi').ok, '$1B in one gift');
    assert.ok(b.addGift('samuel', 5e8, 'hi', { scratch: true }).ok, '$500M scratcher');
    assert.ok(!b.addGift('samuel', 1e9 + 1, 'hi').ok, 'over $1B refused');
    assert.ok(b.addGift('samuel', 0, 'hi', { spins: 5000 }).ok && !b.addGift('samuel', 0, 'hi', { spins: 10001 }).ok, 'spins up to 10,000');
  } finally { if (old == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = old; }
});

test('admin gifts can send wheel spins', () => {
  const old = process.env.DATA_DIR; process.env.DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-lb-'));
  const { Leaderboard } = require('../src/net/leaderboard');
  const b = new Leaderboard();
  b.scores.p1 = { id: 'p1', name: 'The Jug', bankroll: 1000 };
  b.sshRows = () => [];
  const ok = b.addGift('the jug', 0, 'hi', { spins: 1 });
  assert.ok(ok.ok && ok.spins === 1 && ok.amount === 0, JSON.stringify(ok));
  assert.strictEqual(b.giftsFor('p1')[0].spins, 1);
  assert.ok(b.addGift('The Jug', 0, '', { superSpins: 2 }).ok);
  { const m = b.addGift('The Jug', 0, '', { megaSpins: 1 }); assert.ok(m.ok && m.megaSpins === 1, 'mega spins can be sent'); }
  { const t = new Leaderboard(); t.save = () => {}; t.sshRows = () => []; t.scores.x1 = { id: 'x1', name: 'Test', bankroll: 1 }; t.gifts.x1 = [{ id: 'g' }];
    const r = t.remove('x1'); assert.ok(r.ok && !t.scores.x1 && !t.gifts.x1 && !t.remove('x1').ok, 'admin can remove a leaderboard entry'); }
  { const { Cards } = require('../src/net/cards'), c = new Cards(null), was = process.env.OWNER_IDS; process.env.OWNER_IDS = 'own1, own2';
    try { assert.ok(c.publicCard('own2').owner && !c.publicCard('nobody'), 'owner ids get the House badge, others do not'); } finally { if (was == null) delete process.env.OWNER_IDS; else process.env.OWNER_IDS = was; } }
  { const m = b.addGift('The Jug', 1, 'big', { big: true }); assert.ok(m.ok && b.giftsFor(m.id).some(g => g.big === true && g.amount === 1), 'big gifts are flagged'); }
  assert.ok(!b.addGift('The Jug', 0, '').ok, 'nothing to send');
  assert.ok(!b.addGift('The Jug', -300000, '').ok, 'no negative chips');
  assert.ok(!b.addGift('The Jug', 0, '', { spins: -1 }).ok, 'no negative spins');
  assert.ok(b.addGift('The Jug', 5000, '').ok, 'chip gifts still work');
  if (old == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = old;
});

test('leaderboard crews: tags group players, ranked by chips together; the richest wears the crown', () => {
  const old = process.env.DATA_DIR; process.env.DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-crew-'));
  const { Leaderboard } = require('../src/net/leaderboard');
  const b = new Leaderboard();
  b.sshRows = () => [];
  const add = (id, name, bankroll, level) => { b.scores[id] = { id, name, bankroll, level, net: 0, hands: 1 }; };
  add('a', 'King', 9e6, 20); add('b', 'The Jug', 5e6, 14); add('c', 'Sammy', 4e6, 10); add('d', 'Bob', 1e6, 3); add('e', 'Loner', 2e6, 5);
  const tags = { b: 'JUG', c: 'JUG', d: 'ACE' };
  const tagOf = r => (tags[r.id] ? { tag: tags[r.id], tagColor: '#66ccff' } : null);
  const r = b.crews(tagOf, 'c');
  assert.deepStrictEqual(r.crews.map(g => [g.tag, g.members, g.bankroll, g.captain]), [['JUG', 2, 9e6, 'The Jug'], ['ACE', 1, 1e6, 'Bob']]);
  assert.strictEqual(r.myTag, 'JUG');
  assert.ok(r.crews[0].you && !r.crews[1].you);
  assert.strictEqual(r.myCrew.rank, 1);
  const none = b.crews(tagOf, 'e');
  assert.strictEqual(none.myTag, ''); assert.strictEqual(none.myCrew, null, 'no tag, no crew');
  assert.deepStrictEqual(b.crews(() => null).crews, [], 'no tags, no crews');
  const top = b.top(50, 'c');
  assert.ok(top.bankroll[0].king && top.level[0].king && !top.bankroll[1].king, 'crown follows the richest player to every board');
  // your rival is the player one place above you
  assert.deepStrictEqual(top.me.bankroll.ahead, { name: 'The Jug', value: 5e6 }, 'Sammy (3rd) chases The Jug');
  assert.strictEqual(b.top(50, 'a').me.bankroll.ahead, undefined, 'nobody is ahead of first place');
  if (old == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = old;
});

test('saved tournaments: only between hands, chips must add up, prizes come from the game, one use', () => {
  const { Table } = require('../src/game/table');
  const T = { levels: [[10, 20], [15, 30], [25, 50]], handsPerLevel: 6, entrants: 3 };
  const mk = () => { const t = new Table({ startingChips: 1500, tournament: T, autoRefillBots: false, nextHandDelay: 0 }); const id = t.addHuman('Me', () => {}); t.opts.heroId = id; return t; };
  const t = mk(); t.addBot('rock'); t.addBot('maniac');
  const e = t.engine;
  e.seats[1].chips = 2500; e.seats[2].chips = 500; t.handsPlayed = 9; t.level = 1; e.sb = 15; e.bb = 30;
  e.status = 'betting';
  assert.strictEqual(t.snapshot(), null, 'no saving in the middle of a hand');
  e.status = 'hand_done';
  const snap = JSON.parse(JSON.stringify(t.snapshot()));
  assert.ok(snap && snap.seats.length === 3 && snap.handsPlayed === 9 && snap.bb === 30);
  // resume: same stacks, same blinds, same bots
  const r = mk();
  assert.ok(r.restore(snap, 4500));
  assert.deepStrictEqual(r.engine.seats.filter(Boolean).map(x => x.chips), [1500, 2500, 500]);
  assert.strictEqual(r.engine.bb, 30); assert.strictEqual(r.handsPlayed, 9);
  assert.strictEqual(r.engine.seats[snap.seats.find(x => x.hero).seat].id, r.opts.heroId, 'hero is back in their seat');
  // a save edited to give the hero more chips doesn't load
  const cheat = JSON.parse(JSON.stringify(snap)); cheat.seats.find(x => x.hero).chips = 1e9;
  assert.ok(!mk().restore(cheat, 4500), 'chips that do not add up');
  const two = JSON.parse(JSON.stringify(snap)); two.seats.forEach(x => { x.hero = true; });
  assert.ok(!mk().restore(two, 4500), 'only one hero');
  // the save keeps only which tournament it was; prizes are rebuilt
  const { _test } = require('../src/app');
  assert.strictEqual(_test.tierFromRef({ kind: 'spin', id: 'spin', mult: 1000 }).prize, 1000 * 1000);
  assert.strictEqual(_test.tierFromRef({ kind: 'spin', id: 'spin', mult: 999999 }), null, 'made-up multiplier');
  assert.strictEqual(_test.tierFromRef({ kind: 'sng', i: 99 }), null);
  assert.strictEqual(_test.tierFromRef({ kind: 'freeroll', prize: 1e12 }).freeroll, 1000, 'extra fields are ignored');
  // the save slot is used up as soon as you resume, even when the save is broken
  const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.ok(/function resumeSng\(\) \{\n  const sv = profile\.savedTourney, tier = sv && tierFromRef\(sv\.ref\);\n  profile\.savedTourney = null; profile\.save\(\);/.test(app), 'resume clears the save first');
  assert.ok(/if \(!resume\) \{\n    if \(!tier\.prepaid\) profile\.bankroll -= tier\.buyIn;/.test(app), 'resuming never charges or counts the buy-in twice');
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); } catch (e) { console.log('  ✗', name); console.error(e); process.exit(1); }
    passed++; console.log('  ✓', name);
  }
  console.log(`\n  ${passed} tests passed\n`);
  process.exit(0);
})();
