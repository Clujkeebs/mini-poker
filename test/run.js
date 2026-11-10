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

console.log(`\n  ${passed} tests passed\n`);
