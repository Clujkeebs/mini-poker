'use strict';
const assert = require('assert');
const { evaluate, handName, equity } = require('../src/game/cards');
const { Engine } = require('../src/game/engine');

const P = s => s.split(' ').map(x => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || +x[0], s: 'shdc'.indexOf(x[1]) }));
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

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
    while (e.canStart() && hands < 2000) {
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

test('casino games pay back what they claim', () => {
  const { rollCrash } = require('../src/casino/crash');
  let ret = 0; const N = 400000;
  for (let i = 0; i < N; i++) if (rollCrash() >= 2) ret += 2;
  assert(ret / N > 0.95 && ret / N < 0.99, 'crash 2x payback ' + ret / N);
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

console.log(`\n  ${passed} tests passed\n`);
