'use strict';
// Poker Academy: bite-sized lessons, endless drills, daily goals and streaks, and a
// chess-style skill rating that moves with your quiz answers AND your real decisions
// at the table. The course adapts: it watches how you play, finds your leaks and
// puts the lessons that fix them first.
const path = require('path');
const { readJSON, writeJSON, DIR } = require('./config');
const { fullDeck, shuffle, evaluate, equity, handName, preflopName, CATEGORY, RANK_CHARS } = require('./game/cards');
const { chen } = require('./game/bot');
const BJ = require('./game/blackjack');

const FILE = path.join(DIR, 'academy.json');
const today = () => new Date().toLocaleDateString('en-CA');
const dayOf = t => new Date(t).toLocaleDateString('en-CA');
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

// seeded PRNG so a question can be rebuilt from {gen, seed} (mistake review, hand of the day)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (rand, a) => a[Math.floor(rand() * a.length)];
const pct = x => Math.round(x * 100) + '%';
// +3, 0, −2 (a real minus sign)
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const deal = (rand, n, not = []) => shuffle(fullDeck().filter(c => !not.some(k => k.r === c.r && k.s === c.s)), rand).slice(0, n);
const short = h => { const [a, b] = h[0].r >= h[1].r ? h : [h[1], h[0]]; const R = r => (r === 10 ? 'T' : RANK_CHARS[r]); return R(a.r) + R(b.r) + (a.r === b.r ? '' : a.s === b.s ? 's' : 'o'); };

const SKILLS = {
  rules: { name: 'Hand rankings', icon: '♠' },
  preflop: { name: 'Starting hands', icon: '♥' },
  position: { name: 'Position', icon: '◎' },
  odds: { name: 'Pot odds', icon: '%' },
  outs: { name: 'Outs & equity', icon: '◆' },
  reading: { name: 'Reading the board', icon: '▦' },
  sizing: { name: 'Bet sizing', icon: '$' },
  aggression: { name: 'Aggression & bluffs', icon: '↯' },
  tourney: { name: 'Tournaments', icon: '♛' },
  mental: { name: 'Mental game', icon: '☯' },
  pro: { name: 'Pro skills', icon: '✪' },
};

const TITLES = [[0, 'Fish'], [600, 'Rookie'], [900, 'Regular'], [1200, 'Grinder'], [1500, 'Shark'], [1800, 'Pro'], [2000, 'Master'], [2200, 'Grandmaster'], [2500, 'Legend']];
// Glicko-1 (Glickman), as used by chess.com
const TABLE_WEIGHT = 0.6; // one graded table decision, before clarity and how much was at stake
const RD_START = 350, RD_MIN = 45, PROVISIONAL_RD = 110, RD_C = Math.sqrt((350 * 350 - 50 * 50) / 365);
const LEVELS = [[400, 'New to poker', 'I know what a flush is… mostly'], [800, 'Beginner', 'I know the rules and play casually'], [1200, 'Intermediate', 'I think about position and pot odds'], [1600, 'Advanced', 'I study the game and win regularly']];
function glicko(r, rd, rj, rdj, score) {
  const q = Math.LN10 / 400, g = 1 / Math.sqrt(1 + (3 * q * q * rdj * rdj) / (Math.PI * Math.PI));
  const E = 1 / (1 + Math.pow(10, (-g * (r - rj)) / 400));
  const d2 = 1 / (q * q * g * g * E * (1 - E));
  const inv = 1 / (rd * rd) + 1 / d2;
  return { r: r + (q / inv) * g * (score - E), rd: Math.sqrt(1 / inv), E };
}
const ratingTitle = r => { let t = TITLES[0][1]; for (const [m, n] of TITLES) if (r >= m) t = n; return t; };
// Each title is split into three divisions (III → II → I), so there's always a next rank close by.
// division(1340) → { name: 'Grinder II', title: 'Grinder', div: 'II', floor: 1300, next: 1400, nextName: 'Grinder I', frac: 0.4 }
function division(r) {
  r = Math.round(r);
  let i = 0; for (let k = 0; k < TITLES.length; k++) if (r >= TITLES[k][0]) i = k;
  const [lo, title] = TITLES[i], hi = TITLES[i + 1] ? TITLES[i + 1][0] : null;
  if (hi == null) { const step = 100, n = Math.floor((r - lo) / step); return { name: n ? `${title} +${n}` : title, title, div: '', floor: lo + n * step, next: lo + (n + 1) * step, nextName: `${title} +${n + 1}`, frac: (r - lo - n * step) / step, idx: i * 3 + n }; }
  const step = (hi - lo) / 3, d = Math.min(2, Math.floor((r - lo) / step)), DIV = ['III', 'II', 'I'];
  const floor = Math.round(lo + d * step), next = Math.round(lo + (d + 1) * step);
  return { name: `${title} ${DIV[d]}`, title, div: DIV[d], floor, next, nextName: d < 2 ? `${title} ${DIV[d + 1]}` : TITLES[i + 1][1] + ' III', frac: (r - floor) / Math.max(1, next - floor), idx: i * 3 + d };
}
// chess-style names for graded table decisions, from how clear the spot was (0 = coin flip, 1 = obvious)
function decisionLabel(verdict, clarity, mega) {
  if (verdict === 'good') return clarity < 0.35 ? 'Great decision' : 'Good';
  if (mega) return 'Mega blunder';
  return clarity < 0.35 ? 'Inaccuracy' : clarity < 0.7 ? 'Mistake' : 'Blunder';
}
const LABELS = ['Great decision', 'Good', 'Inaccuracy', 'Mistake', 'Blunder', 'Mega blunder'];
const LABEL_SCORE = { 'Great decision': 1, Good: 1, Inaccuracy: 0.6, Mistake: 0.3, Blunder: 0.1, 'Mega blunder': 0 };
const CATS = { preflop: 'Preflop hands', raised: 'Facing raises', calls: 'Calling bets', folds: 'Folding to bets', value: 'Betting strong hands', allin: 'All-in spots', free: 'Free checks', blackjack: 'Blackjack moves' };

// ───────────────────────── question generators ─────────────────────────
// Each returns { skill, diff, prompt:[lines], cards?, choices:[...], answer, explain }
const POS6 = ['UTG', 'HJ', 'CO', 'BTN', 'SB'];
const POS_NAME = { UTG: 'Under the gun', HJ: 'Hijack', CO: 'Cutoff', BTN: 'Button', SB: 'Small blind', BB: 'Big blind' };
const OPEN_T = { UTG: 8, HJ: 7, CO: 6, BTN: 4, SB: 5 };
const DRAWS = { 4: 'a gutshot straight draw', 6: 'two overcards', 8: 'an open-ended straight draw', 9: 'a flush draw', 12: 'a flush draw + gutshot', 15: 'a flush draw + open-ender' };

function choicesFrom(rand, correct, pool, n = 4) {
  const out = [correct];
  for (const p of shuffle(pool.slice(), rand)) { if (out.length >= n) break; if (!out.includes(p)) out.push(p); }
  const s = shuffle(out, rand);
  return { choices: s, answer: s.indexOf(correct) };
}

// a real hand with exactly `outs` outs to a straight or better, on the flop (3) or turn (4)
function findDraw(rand, outs, boardN) {
  for (let t = 0; t < 500; t++) {
    const cs = deal(rand, 2 + boardN);
    if (evaluate(cs).cat >= 1) continue;
    let n = 0;
    for (const c of fullDeck()) { if (cs.some(k => k.r === c.r && k.s === c.s)) continue; if (evaluate([...cs, c]).cat >= 4) n++; }
    if (n === outs) return { hole: cs.slice(0, 2), board: cs.slice(2) };
  }
  return null;
}
const GEN = {
  handName(rand) {
    const cs = deal(rand, 7), hole = cs.slice(0, 2), board = cs.slice(2);
    const ev = evaluate(cs);
    const c = choicesFrom(rand, CATEGORY[ev.cat], CATEGORY.filter((_, i) => Math.abs(i - ev.cat) <= 3));
    return { skill: 'rules', diff: 650 + ev.cat * 40, prompt: ['What is your best five-card hand?'], cards: { hole, board }, scene: { opp: 2, pot: 300 }, ...c, explain: `You have ${handName(ev)}. Your best five cards can use both, one or none of your hole cards.` };
  },
  whichWins(rand) {
    for (let t = 0; t < 60; t++) {
      const cs = deal(rand, 9), a = cs.slice(0, 2), b = cs.slice(2, 4), board = cs.slice(4);
      const ea = evaluate([...a, ...board]), eb = evaluate([...b, ...board]);
      const same = ea.cat === eb.cat;
      if (!same && rand() < 0.6) continue; // favour close, instructive spots
      const ans = ea.score > eb.score ? 'You win' : ea.score < eb.score ? 'Villain wins' : 'Split pot';
      const choices = ['You win', 'Villain wins', 'Split pot'];
      return { skill: 'rules', diff: same ? (ea.score === eb.score ? 1250 : 1100) : 800, prompt: ['Showdown! Who takes the pot?'], cards: { hole: a, villain: b, board }, scene: { opp: 1, pot: 800 }, choices, answer: choices.indexOf(ans), explain: `You: ${handName(ea)}. Villain: ${handName(eb)}.${same ? ' Same hand type, so the higher ranks and then the kickers decide.' : ''}${ea.score === eb.score ? ' The best five cards are identical, so the pot is split.' : ''}` };
    }
    return GEN.handName(rand);
  },
  outs(rand) {
    for (let t = 0; t < 600; t++) {
      const cs = deal(rand, 5), hole = cs.slice(0, 2), flop = cs.slice(2);
      if (evaluate(cs).cat >= 1) continue;
      let outs = 0;
      for (const c of fullDeck()) { if (cs.some(k => k.r === c.r && k.s === c.s)) continue; if (evaluate([...cs, c]).cat >= 4) outs++; }
      if (![4, 8, 9, 12, 15].includes(outs)) continue;
      const pool = ['4', '6', '8', '9', '12', '15', '2', '10'];
      const c = choicesFrom(rand, String(outs), pool);
      return { skill: 'outs', diff: outs >= 12 ? 1350 : outs === 4 ? 1200 : 1050, prompt: ['How many outs do you have to make a straight or better?'], cards: { hole, board: flop }, scene: { opp: 1, pot: 200 }, ...c, explain: `${outs} outs: you have ${DRAWS[outs]}. A flush draw has 9 outs (13 of a suit minus the 4 you see); an open-ender has 8; a gutshot has 4.` };
    }
    return GEN.ruleOf4(rand);
  },
  ruleOf4(rand) {
    const outs = pick(rand, [4, 8, 9, 12, 15]), turn = rand() < 0.5;
    const eq = turn ? outs / 46 : 1 - ((47 - outs) / 47) * ((46 - outs) / 46);
    const approx = Math.round(eq * 100);
    const pool = [approx, Math.round(approx / 2), Math.min(95, approx * 2), approx + 12, Math.max(2, approx - 10), outs].map(v => '~' + v + '%');
    const c = choicesFrom(rand, '~' + approx + '%', [...new Set(pool)]);
    const dr = findDraw(rand, outs, turn ? 4 : 3);
    return { skill: 'outs', diff: turn ? 1150 : 1250, cards: dr || undefined, scene: { opp: 1, pot: 300 }, prompt: [`You have ${DRAWS[outs]} (${outs} outs) on the ${turn ? 'turn' : 'flop'}.`, `Roughly how often will you hit by the river${turn ? ' (one card to come)' : ' (two cards to come)'}?`], ...c, explain: `Rule of ${turn ? 2 : 4}: outs × ${turn ? 2 : 4} ≈ ${outs * (turn ? 2 : 4)}%. Exact: ${approx}%.` };
  },
  potOdds(rand) {
    const pot = 50 * (2 + Math.floor(rand() * 18)), frac = pick(rand, [0.33, 0.5, 0.66, 0.75, 1, 1.5, 2]);
    const bet = Math.max(25, Math.round((pot * frac) / 25) * 25);
    const need = bet / (pot + 2 * bet);
    const ans = pct(need);
    const pool = [pct(bet / pot), pct(bet / (pot + bet)), pct(need + 0.1), pct(Math.max(0.05, need - 0.08)), pct(need * 1.5)];
    const c = choicesFrom(rand, ans, [...new Set(pool)].filter(x => x !== ans));
    return { skill: 'odds', diff: frac >= 1.5 || frac === 0.66 ? 1250 : 1050, scene: { opp: 1, pot, bet, street: 3 }, prompt: [`The pot is $${pot}. Your opponent bets $${bet}.`, 'How much equity do you need to call?'], ...c, explain: `You call $${bet} to win $${pot + bet} (pot + bet), so the final pot is $${pot + 2 * bet}. Needed equity = call ÷ final pot = ${bet}/${pot + 2 * bet} = ${ans}.` };
  },
  callOrFold(rand) {
    for (let t = 0; t < 40; t++) {
      const outs = pick(rand, [4, 8, 9, 12, 15]), pot = 50 * (2 + Math.floor(rand() * 16)), bet = Math.round((pot * pick(rand, [0.33, 0.5, 0.75, 1, 1.5])) / 25) * 25 || 25;
      const eq = outs / 46, need = bet / (pot + 2 * bet);
      if (Math.abs(eq - need) < 0.04) continue;
      const call = eq > need, dr = findDraw(rand, outs, 4);
      return { cards: dr || undefined, scene: { opp: 1, pot, bet, allIn: true }, skill: 'odds', diff: Math.abs(eq - need) < 0.08 ? 1450 : 1250, prompt: [`Turn. Pot $${pot}. Villain bets $${bet} and is all-in.`, `You have ${DRAWS[outs]} (${outs} outs). Call or fold?`], choices: ['Call', 'Fold'], answer: call ? 0 : 1, explain: `Your equity ≈ ${outs}×2 = ${outs * 2}% (exact ${pct(eq)}). You need ${pct(need)} (${bet}/${pot + 2 * bet}). ${call ? 'Equity beats the price: call.' : 'Not enough equity for the price: fold.'} He's all-in, so there are no future bets to win (no implied odds).` };
    }
    return GEN.potOdds(rand);
  },
  bluffMath(rand) {
    const pot = 50 * (2 + Math.floor(rand() * 18)), frac = pick(rand, [0.33, 0.5, 0.75, 1, 1.5, 2]);
    const bet = Math.max(25, Math.round((pot * frac) / 25) * 25), need = bet / (pot + bet), ans = pct(need);
    const pool = [pct(bet / (pot + 2 * bet)), pct(bet / pot > 1 ? 0.9 : bet / pot), pct(need + 0.12), pct(Math.max(0.05, need - 0.1))];
    const c = choicesFrom(rand, ans, [...new Set(pool)].filter(x => x !== ans));
    return { skill: 'sizing', diff: 1350, scene: { opp: 1, pot, myBet: bet, street: 5 }, prompt: [`You bluff $${bet} into a $${pot} pot with nothing.`, 'How often must your opponent fold for the bluff to break even?'], ...c, explain: `You risk $${bet} to win $${pot}: break-even fold rate = risk ÷ (risk + reward) = ${bet}/${pot + bet} = ${ans}. Bigger bluffs need more folds.` };
  },
  preflopOpen(rand, target = 1100) {
    for (let t = 0; t < 80; t++) {
      const pos = pick(rand, POS6), hole = deal(rand, 2), c = chen(hole), thr = OPEN_T[pos];
      const gap = Math.abs(c - thr);
      if (gap < 1) continue;
      if (target < 1050 && gap < 3) continue; // beginners get the clear-cut ones
      const raise = c >= thr;
      return { skill: pos === 'UTG' || pos === 'BTN' ? 'position' : 'preflop', diff: gap >= 4 ? 850 : gap >= 2 ? 1100 : 1350, prompt: [`6-handed. Everyone folds to you on the ${POS_NAME[pos]} (${pos}).`, `You hold ${preflopName(hole)}. Open-raise or fold?`], cards: { hole }, scene: { pos, foldedToYou: true }, choices: ['Raise', 'Fold'], answer: raise ? 0 : 1, explain: `${short(hole)} is ${raise ? 'strong enough' : 'too weak'} to open from ${pos}. ${pos === 'UTG' ? 'Under the gun five players act after you, so play tight.' : pos === 'BTN' ? 'On the button you act last on every street, so open wide.' : pos === 'SB' ? 'From the small blind you are out of position postflop: stay fairly tight.' : 'The later your seat, the wider you can open.'}` };
    }
    return GEN.handName(rand);
  },
  lastToAct(rand) {
    const order = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'];
    const left = shuffle(order.slice(), rand).slice(0, 2 + Math.floor(rand() * 2)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const ans = left[left.length - 1];
    const choices = shuffle(left.slice(), rand);
    return { skill: 'position', diff: 800, scene: { pos: left[0], left, street: 3, pot: 240 }, prompt: [`After the flop, these players are left: ${left.join(', ')}.`, 'Who acts LAST on every street?'], choices, answer: choices.indexOf(ans), explain: `After the flop, action starts left of the button (SB, BB, UTG, HJ, CO) and ends with the button. ${ans} is the latest seat left, so they act last and see everyone's move first.` };
  },
  equityGuess(rand) {
    const RANKS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
    for (let t = 0; t < 30; t++) {
      const cs = deal(rand, 4), a = cs.slice(0, 2), b = cs.slice(2);
      if (chen(a) < 6 || chen(b) < 4) continue;
      const e = equity([a, b], [], 1500, rand)[0];
      const buckets = [[0.27, '~20%'], [0.42, '~35%'], [0.58, '~50%'], [0.73, '~65%'], [1.01, '~80%']];
      const edges = [0.27, 0.42, 0.58, 0.73];
      if (edges.some(x => Math.abs(e - x) < 0.025)) continue;
      const ans = buckets.find(([m]) => e < m)[1];
      void RANKS;
      return { skill: 'outs', diff: 1300, prompt: [`All-in preflop: your ${short(a)} vs villain's ${short(b)}.`, 'About how often do you win?'], cards: { hole: a, villain: b }, scene: { opp: 1, allIn: true, bothAllIn: true }, choices: buckets.map(x => x[1]), answer: buckets.findIndex(x => x[1] === ans), explain: `${short(a)} wins about ${pct(e)} here. Pair vs two overcards ≈ 55/45; a pair vs a lower pair ≈ 80/20; a dominated hand (AK vs AQ) ≈ 25%.` };
    }
    return GEN.potOdds(rand);
  },
  texture(rand) {
    for (let t = 0; t < 80; t++) {
      const flop = deal(rand, 3), suits = new Set(flop.map(c => c.s)).size, rs = flop.map(c => c.r).sort((x, y) => y - x);
      const span = rs[0] - rs[2], paired = new Set(rs).size < 3;
      const wet = suits <= 2 && span <= 4 && !paired, dry = suits === 3 && (span >= 7 || paired);
      if (!wet && !dry) continue;
      return { skill: 'reading', diff: 900, prompt: ['Is this flop WET (lots of draws) or DRY (few draws)?'], cards: { board: flop }, scene: { opp: 2, pot: 180 }, choices: ['Wet', 'Dry'], answer: wet ? 0 : 1, explain: wet ? 'Two of a suit + connected ranks: flush and straight draws everywhere. Bet bigger to charge draws.' : 'Rainbow (three suits) and disconnected/paired: few draws. Small bets work well here.' };
    }
    return GEN.lastToAct(rand);
  },
  nuts(rand) {
    for (let t = 0; t < 20; t++) {
      const board = deal(rand, 5);
      const deck = fullDeck().filter(c => !board.some(k => k.r === c.r && k.s === c.s));
      let best = null;
      for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) { const e = evaluate([deck[i], deck[j], ...board]); if (!best || e.score > best.score) best = e; }
      if (best.cat < 3) continue;
      const c = choicesFrom(rand, CATEGORY[best.cat], CATEGORY.filter((_, i) => i >= 2));
      return { skill: 'reading', diff: 1500, prompt: ['River. What is the NUTS (best possible hand) on this board?'], cards: { board }, scene: { opp: 1, pot: 600 }, ...c, explain: `The nuts is ${handName(best)}. Check in order: straight flush possible? Paired board (quads/full house)? Three of a suit (flush)? Connected (straight)?` };
    }
    return GEN.texture(rand);
  },
  pushFold(rand) {
    for (let t = 0; t < 80; t++) {
      const bb = 3 + Math.floor(rand() * 12), pos = pick(rand, POS6), hole = deal(rand, 2), c = chen(hole);
      const thr = 3 + bb * 0.5 + { UTG: 2, HJ: 1.5, CO: 1, BTN: 0, SB: -0.5 }[pos];
      if (Math.abs(c - thr) < 1.5) continue;
      const shove = c >= thr;
      return { skill: 'tourney', diff: Math.abs(c - thr) > 3 ? 1150 : 1400, prompt: [`Tournament. You have ${bb} big blinds on the ${POS_NAME[pos]}.`, `Folded to you with ${preflopName(hole)}. All-in or fold?`], cards: { hole }, scene: { pos, foldedToYou: true, stackBB: bb }, choices: ['All-in', 'Fold'], answer: shove ? 0 : 1, explain: `With ${bb} BB you're in push-or-fold mode: raising small and folding wastes your stack. ${short(hole)} ${shove ? 'is good enough to shove' : 'is too weak to shove'} from ${pos}. The shorter your stack and the later your seat, the wider you shove.` };
    }
    return GEN.preflopOpen(rand);
  },
};
Object.assign(GEN, {
  // ── learning the table ──
  whatStreet(rand) {
    const n = pick(rand, [0, 3, 4, 5]), names = { 0: 'Preflop', 3: 'Flop', 4: 'Turn', 5: 'River' };
    const cs = deal(rand, 2 + n), choices = ['Preflop', 'Flop', 'Turn', 'River'];
    return { skill: 'rules', diff: 600, prompt: ['Which betting round (street) is this?'], cards: { hole: cs.slice(0, 2), board: cs.slice(2) }, scene: { opp: 2, pot: n ? 120 * n : 0 }, choices, answer: choices.indexOf(names[n]),
      explain: 'Preflop: no shared cards yet. Flop: the first 3 shared cards. Turn: the 4th card. River: the 5th and last card. There is a betting round on each street.' };
  },
  whichSeat(rand) {
    const role = pick(rand, ['BTN', 'SB', 'BB', 'UTG']), label = { BTN: 'on the button (the dealer seat)', SB: 'in the small blind', BB: 'in the big blind', UTG: 'under the gun (first to act preflop)' }[role];
    const q = { skill: 'position', diff: 650, prompt: [`Who is ${label}?`], scene: { opp: 5, hidePos: true, pos: pick(rand, ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']) } };
    const v = sceneView(q), i = v.positions.indexOf(role);
    const nameOf = k => (k === 0 ? 'You' : v.seats[k].name);
    const others = [0, 1, 2, 3, 4, 5].filter(k => k !== i).map(nameOf);
    const c = choicesFrom(rand, nameOf(i), others);
    const where = { BTN: 'The button has the white D chip.', SB: 'The small blind is the first seat to the left of the button (clockwise) and posts the small bet.', BB: 'The big blind is two seats left of the button and posts the full bet.', UTG: 'Under the gun is the seat left of the big blind: first to act before the flop.' }[role];
    return Object.assign(q, c, { explain: `${where} Here that is ${nameOf(i)}.` });
  },
  // ── pro skills: blackjack and card counting ──
  bjBasic(rand) {
    const deck = shuffle(fullDeck().concat(fullDeck()), rand);
    const mine = [deck[0], deck[1]], up = deck[2];
    if (BJ.isBlackjack(mine)) return GEN.bjBasic(rand);
    const best = BJ.basicStrategy(mine, up, { canDouble: true, canSplit: true, canSurrender: true });
    const pair = mine[0].r === mine[1].r || (BJ.cardValue(mine[0]) === 10 && BJ.cardValue(mine[1]) === 10 && false);
    const NAME = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender' };
    const choices = ['Hit', 'Stand', 'Double', ...(mine[0].r === mine[1].r ? ['Split'] : []), 'Surrender'];
    const v = BJ.handValue(mine), u = BJ.cardValue(up);
    const easy = !v.soft && !pair && (v.total >= 17 || v.total <= 8 || v.total === 11);
    const why = { H: 'Hit: you can\'t bust with one card here, or your total is too weak to stand on.', S: 'Stand: the dealer\'s up-card is weak, so let the dealer take the risk of busting.', D: 'Double: you are a favourite to beat this up-card, so double the bet for one card.', P: 'Split: this pair plays better as two separate hands.', R: 'Surrender: this is one of the worst spots in blackjack. Give up half the bet instead of losing it all most of the time.' }[best];
    return { skill: 'pro', diff: easy ? 850 : v.soft || mine[0].r === mine[1].r ? 1350 : 1100, prompt: [`Blackjack. You have ${v.soft ? 'soft ' : ''}${v.total}. The dealer shows ${u === 11 ? 'an Ace' : u}.`, 'What does basic strategy say?'], cards: { hole: mine, dealer: [up] }, choices, answer: choices.indexOf(NAME[best]), explain: `${why} Basic strategy is the maths-perfect play for every hand: it cuts the house edge to about 0.5%.` };
  },
  hiLo(rand) {
    const n = 5 + Math.floor(rand() * 6), cs = shuffle(fullDeck().concat(fullDeck()), rand).slice(0, n);
    const rc = cs.reduce((a, c) => a + BJ.hiLo(c), 0);
    const c = choicesFrom(rand, signed(rc), [rc - 2, rc - 1, rc + 1, rc + 2, -rc].filter(x => x !== rc).map(signed));
    return { skill: 'pro', diff: 1000 + n * 40, prompt: ['Card counting (Hi-Lo). These cards were dealt from a fresh shoe.', 'What is the running count?'], cards: { seen: cs }, ...c, explain: `2-6 count +1, 7-9 count 0, 10-A count −1. Here: ${cs.map(k => { const v = BJ.hiLo(k); return v > 0 ? '+1' : v < 0 ? '−1' : '0'; }).join(' ')} = ${signed(rc)}. A high count means lots of tens and aces are left, which favours you.` };
  },
  trueCount(rand) {
    const decks = pick(rand, [1, 2, 3, 4, 5]), tc = Math.floor(rand() * 9) - 2, rc = tc * decks + Math.floor(rand() * decks);
    const t = Math.trunc(rc / decks);
    const c = choicesFrom(rand, signed(t), [t - 1, t + 1, t + 2, rc, t - 2].filter(x => x !== t).map(signed));
    return { skill: 'pro', diff: 1250, prompt: [`Running count ${signed(rc)}, about ${decks} deck${decks > 1 ? 's' : ''} left in the shoe.`, 'What is the true count? (round toward zero)'], ...c, explain: `True count = running count ÷ decks left = ${rc} ÷ ${decks} ≈ ${t}. The same running count matters more when fewer decks are left.` };
  },
  betRamp(rand) {
    const tc = Math.floor(rand() * 9) - 3, big = tc >= 2, choices = ['Bet the minimum', 'Bet bigger'];
    return { skill: 'pro', diff: 1100, prompt: [`The true count is ${signed(tc)}.`, 'How should a card counter bet the next hand?'], choices, answer: big ? 1 : 0, explain: big ? `At +${tc} the shoe is rich in tens and aces: blackjacks and dealer busts are more likely, so you have the edge. Bet more (roughly 1 unit per point of true count).` : `At ${signed(tc)} the house still has the edge. Bet the table minimum and wait for the count to rise.` };
  },
  combos(rand) {
    const R = 'AKQJT98765432';
    const k = pick(rand, ['pair', 'suited', 'offsuit', 'any', 'pairBlock', 'anyBlock']);
    const a = R[Math.floor(rand() * 6)], b = R[7 + Math.floor(rand() * 6)];
    const Q = { pair: [`${a}${a}`, 6, 'A pair: 4 cards of that rank, 4×3÷2 = 6 combos.'], suited: [`${a}${b}s`, 4, 'Suited: one combo per suit = 4.'], offsuit: [`${a}${b}o`, 12, 'Offsuit: 4×4 = 16 total, minus the 4 suited = 12.'], any: [`${a}${b} (suited or not)`, 16, '4 of each rank: 4×4 = 16 combos.'],
      pairBlock: [`${a}${a}, when one ${a} is on the board`, 3, 'Only 3 of that rank are left: 3×2÷2 = 3 combos. Cards you can see "block" combos.'], anyBlock: [`${a}${b}, when one ${a} is on the board`, 12, '3 of the first card are left × 4 of the second = 12 combos.'] }[k];
    const c = choicesFrom(rand, String(Q[1]), ['3', '4', '6', '8', '12', '16', '9'].filter(x => x !== String(Q[1])));
    return { skill: 'pro', diff: k.endsWith('Block') ? 1450 : 1200, prompt: [`How many combos (ways to be dealt) of ${Q[0]} are there?`], ...c, explain: Q[2] + ' Pros count combos to work out what an opponent is likely to hold.' };
  },
  ev(rand) {
    const pot = 50 * (4 + Math.floor(rand() * 16)), call = 25 * (2 + Math.floor(rand() * 12)), eq = pick(rand, [0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6]);
    const ev = Math.round(eq * (pot + call) - (1 - eq) * call);
    const fmtEv = x => (x >= 0 ? '+$' : '−$') + Math.abs(x);
    const c = choicesFrom(rand, fmtEv(ev), [ev + call, -ev, Math.round(eq * pot), ev - call, Math.round(ev / 2) - 10].filter(x => x !== ev).map(fmtEv));
    return { skill: 'pro', diff: 1400, scene: { opp: 1, pot, bet: call, street: 4 }, prompt: [`The pot is $${pot} and you must call $${call}. You win ${Math.round(eq * 100)}% of the time.`, 'What is the EV (average profit) of calling?'], ...c, explain: `EV = win% × what you win − lose% × what you lose = ${eq} × $${pot + call} − ${(1 - eq).toFixed(2)} × $${call} = ${fmtEv(ev)}. Positive EV: the call makes money in the long run.` };
  },
});
const GEN_SKILL = { whatStreet: 'rules', whichSeat: 'position', bjBasic: 'pro', hiLo: 'pro', trueCount: 'pro', betRamp: 'pro', combos: 'pro', ev: 'pro',  handName: 'rules', whichWins: 'rules', outs: 'outs', ruleOf4: 'outs', equityGuess: 'outs', potOdds: 'odds', callOrFold: 'odds', bluffMath: 'sizing', preflopOpen: 'preflop', lastToAct: 'position', texture: 'reading', nuts: 'reading', pushFold: 'tourney' };

// ───────────────────────── concept questions ─────────────────────────
const Q = (skill, diff, q, choices, explain) => ({ skill, diff, prompt: q.split('\n'), choices, answer: 0, explain });
const STATIC = {
  pro: [
    Q('pro', 1000, 'In Hi-Lo card counting, what is a 5 worth?', ['+1', '0', '−1'], '2 through 6 are +1: when small cards leave the shoe, the cards left are better for you.'),
    Q('pro', 1200, 'Why does a high true count help the player?', ['More tens and aces: more blackjacks and dealer busts', 'The dealer must hit more', 'You get paid 2 to 1'], 'Blackjacks pay 3:2 to you but only 1:1 to the dealer, and a ten-rich shoe busts dealers more often.'),
    Q('pro', 1300, 'A play is +EV but you lost the hand. Was it a mistake?', ['No: it makes money over time', 'Yes: you lost', 'Only if you lost a lot'], 'Judge decisions, not results. Luck decides one hand; EV decides thousands.'),
  ],
  rules: [
    Q('rules', 600, 'Which hand is stronger?', ['A flush', 'A straight', 'Three of a kind'], 'Flush beats straight beats three of a kind.'),
    Q('rules', 700, 'Which hand is stronger?', ['A full house', 'A flush', 'Two pair'], 'Full house (trips + a pair) beats a flush.'),
    Q('rules', 800, 'You hold A♠ K♦. The board is Q♣ Q♥ Q♦ Q♠ 2♥.\nWhat do you have?', ['Four Queens, Ace kicker', 'A full house', 'Two pair'], 'Quads on board; your Ace is the fifth card (kicker). Anyone holding a King or lower loses to you.'),
    Q('rules', 900, 'Is A-2-3-4-5 a straight?', ['Yes, the lowest one (the wheel)', 'No, Aces are always high', 'Only if suited'], 'The Ace can play low in A-2-3-4-5, the "wheel". It cannot wrap around (Q-K-A-2-3 is not a straight).'),
  ],
  preflop: [
    Q('preflop', 800, 'Which starting hand is strongest?', ['A♠ K♠', 'K♥ Q♥', 'J♣ T♣'], 'High cards that are suited and connected are the best non-pair hands.'),
    Q('preflop', 900, 'How much does being suited add to a hand\'s equity?', ['About 2–3%', 'About 20%', 'It doubles it'], 'Suitedness helps, but only a little. Don\'t play junk just because it\'s suited.'),
    Q('preflop', 1000, 'Why are hands like K♣ 7♦ dangerous?', ['When you hit, a better king often has you beat', 'They never make pairs', 'They\'re illegal to raise'], 'Weak kickers are "dominated": when you pair your king, KQ/KJ crush you.'),
    Q('preflop', 1100, 'What is "limping"?', ['Just calling the big blind preflop', 'Folding to a raise', 'Going all-in'], 'Limping is weak: it gives up the initiative. Usually raise or fold when first in.'),
  ],
  position: [
    Q('position', 800, 'Which seat is the best at the table?', ['The button', 'The small blind', 'Under the gun'], 'The button acts last after the flop on every street: the most information.'),
    Q('position', 1000, 'Why does acting last matter?', ['You see what everyone does before you decide', 'You get more cards', 'You pay fewer blinds'], 'Information wins. Acting last lets you bluff, value-bet and control the pot better.'),
    Q('position', 1100, 'You should play ___ hands under the gun than on the button.', ['Fewer', 'More', 'The same'], 'Early position = more players behind who might wake up with a big hand.'),
  ],
  odds: [
    Q('odds', 900, 'What are pot odds?', ['The price of a call vs the size of the pot', 'Your chance of having the best hand', 'How big the pot is'], 'Pot odds compare what you must pay to what you can win. Compare them to your equity.'),
    Q('odds', 1200, 'What are implied odds?', ['Money you expect to win on later streets if you hit', 'The odds shown on the board', 'Your odds against one player'], 'Implied odds make speculative calls (small pairs, suited connectors) profitable when stacks are deep.'),
    Q('odds', 1100, 'A pot-sized bet gives you what pot odds?', ['2 to 1 (you need 33%)', '1 to 1 (you need 50%)', '3 to 1 (you need 25%)'], 'Pay 1 pot to win 2 pots: you need 1/3 = 33% equity.'),
  ],
  outs: [
    Q('outs', 900, 'What is an "out"?', ['A card that improves you to the likely winner', 'A card that\'s been folded', 'A way to leave the table'], 'Count the unseen cards that turn your hand into the best one.'),
    Q('outs', 1100, 'Rule of 2 and 4: on the FLOP with two cards to come, multiply outs by…', ['4', '2', '10'], 'Outs × 4 on the flop (two cards to come), × 2 on the turn (one card to come).'),
    Q('outs', 1300, 'Why should you "discount" some outs?', ['They may also give your opponent a better hand', 'They\'re less likely to come', 'The dealer skips them'], 'If the card that makes your straight also puts four to a flush on board, it\'s not a clean out.'),
  ],
  reading: [
    Q('reading', 1000, 'The board has three hearts. What does that mean?', ['Anyone with one more heart may have a flush… no, they need TWO hearts', 'Anyone with one heart has a flush', 'Nothing'], 'With three of a suit on board, a player needs two of that suit in hand for a flush (on a 4-flush board, one is enough).'),
    Q('reading', 1100, 'On a paired board (e.g. 8-8-3), which hands become possible?', ['Full houses and quads', 'Only flushes', 'Only straights'], 'Paired boards make full houses and quads possible; flushes and straights drop in value.'),
    Q('reading', 1300, 'A tight player suddenly raises big on a 4-flush river. Usually that means…', ['A flush or better', 'A bluff', 'Two pair'], 'Tight players rarely bluff big on scary rivers. Believe them and fold medium hands.'),
  ],
  sizing: [
    Q('sizing', 1000, 'Why bet bigger on wet boards?', ['To charge draws a bad price', 'Because it looks strong', 'The rules require it'], 'Make drawing hands pay more than their pot odds allow.'),
    Q('sizing', 1100, 'A good default preflop open-raise is…', ['2.5–3× the big blind', '10× the big blind', 'Exactly the big blind'], 'Add about 1 BB for each limper ahead of you.'),
    Q('sizing', 1300, 'Why use the same bet size with your bluffs and your value hands?', ['So opponents can\'t tell them apart', 'To save chips', 'It\'s required by the rules'], 'If your sizes tell a story, observant players will read it.'),
  ],
  aggression: [
    Q('aggression', 1000, 'Why is betting usually better than calling?', ['You can win by them folding OR by having the best hand', 'Betting is cheaper', 'Calling isn\'t allowed after the flop'], 'Betting gives you two ways to win. Calling only wins at showdown.'),
    Q('aggression', 1150, 'What is a continuation bet (c-bet)?', ['Betting the flop after you raised preflop', 'Calling twice in a row', 'A bet on the river only'], 'The preflop raiser often bets the flop: you represent strength whether you hit or not.'),
    Q('aggression', 1300, 'Which hand makes the best bluff on a busted river?', ['One that blocks their strong hands and can\'t win at showdown', 'Second pair', 'The nuts'], 'Bluff with hands that can\'t win otherwise. Holding the Ace of their flush suit makes them less likely to have the nut flush.'),
    Q('aggression', 1400, 'A "semi-bluff" is…', ['Betting a draw that can improve to the best hand', 'Betting half the pot', 'A bluff on the river'], 'Semi-bluffs win when they fold AND when you hit. That\'s why draws are great hands to bet.'),
  ],
  tourney: [
    Q('tourney', 1000, 'Below about 12 big blinds you should mostly…', ['Go all-in or fold', 'Limp and see flops', 'Min-raise every hand'], 'Short stacks lose too much by raising and folding. Shove-or-fold maximizes fold equity.'),
    Q('tourney', 1200, 'Near the money bubble, big stacks should…', ['Attack the medium stacks who fear busting', 'Play only aces', 'Never raise'], 'Players afraid of busting before the money fold too much. Pressure them.'),
    Q('tourney', 1400, 'Why are tournament chips not worth the same as cash?', ['Winning chips adds less prize value than losing them costs (ICM)', 'They are made of plastic', 'They are worth more'], 'Busting ends your tournament. Survival has value, so avoid marginal all-ins against covering stacks.'),
  ],
  mental: [
    Q('mental', 700, 'What is "tilt"?', ['Playing worse because you\'re upset', 'A bad table', 'Folding too much'], 'Tilt costs more chips than any bad beat. Take a break after a big loss.'),
    Q('mental', 900, 'A good cash-game bankroll is about…', ['20–40 buy-ins for your stakes', '1 buy-in', '2 buy-ins'], 'Variance is huge. With 20+ buy-ins a downswing won\'t knock you out of the game.'),
    Q('mental', 1100, 'You got all-in as an 80% favourite and lost. That was…', ['A good decision with a bad result', 'A mistake', 'Bad luck you should avoid next time'], 'Judge decisions, not results. Make that play every time and you\'ll profit long-term.'),
    Q('mental', 1200, 'When should you move down in stakes?', ['When your bankroll drops below your buy-in rule', 'Never', 'After every losing hand'], 'Moving down protects your bankroll and confidence. It\'s what pros do.'),
  ],
};
STATIC.rules[3].answer = 0;
// Scenario questions get a real table: the cards are written in the question, so give them to the table too.
const parseCards = str => (str.match(/(10|[2-9TJQKA])[♠♥♦♣]/g) || []).map(t => ({ r: { T: 10, J: 11, Q: 12, K: 13, A: 14 }[t[0]] || parseInt(t, 10), s: '♠♥♦♣'.indexOf(t[t.length - 1]) }));
const TABLES = [
  ['You hold A♠ K♦', { hole: 'A♠ K♦', board: 'Q♣ Q♥ Q♦ Q♠ 2♥' }, { opp: 1, pot: 400 }],
  ['Why are hands like K♣ 7♦', { hole: 'K♣ 7♦' }, { opp: 2, pot: 30 }],
  ['The board has three hearts', { hole: 'A♣ Q♦', board: 'K♥ 9♥ 4♥' }, { opp: 2, pot: 240 }],
  ['On a paired board', { hole: 'K♥ Q♥', board: '8♠ 8♦ 3♣' }, { opp: 1, pot: 180 }],
  ['A tight player suddenly raises', { hole: 'A♥ J♣', board: '2♠ 7♠ J♦ Q♠ 4♠' }, { opp: 1, pot: 600, bet: 900 }],
  ['Which seat is the best', null, { opp: 5, pos: 'BTN', foldedToYou: false }],
  ['Why does acting last matter', null, { opp: 1, pos: 'BTN', pot: 200, street: 3 }],
  ['You should play ___ hands under the gun', null, { opp: 5, pos: 'UTG' }],
];
for (const list of Object.values(STATIC)) for (const q of list) {
  const t = TABLES.find(([start]) => q.prompt.join(' ').startsWith(start));
  if (!t) continue;
  const [, c, scene] = t;
  if (c) q.cards = { hole: parseCards(c.hole), ...(c.board ? { board: parseCards(c.board) } : {}) };
  q.scene = scene;
}

STATIC.reading[0].choices = ['They need two hearts in hand for a flush', 'Anyone with one heart has a flush', 'A flush is impossible'];

// ───────────────────────── the course ─────────────────────────
const UNITS = [
  { name: 'The Basics', lessons: [
    { id: 'l_words', title: 'The table & poker words', skill: 'rules', gens: ['whichSeat', 'whatStreet', 'whichSeat', 'whatStreet'], teach: [
      ['Poker words you will hear all the time:', '', 'BUTTON (D): the dealer seat. It acts last after the flop.', 'SMALL BLIND (SB) and BIG BLIND (BB): the two seats', 'left of the button. They pay forced bets to start the pot.', 'UNDER THE GUN (UTG): first to act before the flop.', '', 'Press W at any time to look up a word.'],
      ['A hand has four betting rounds ("streets"):', '', 'PREFLOP: you have only your two cards.', 'FLOP: three shared cards are dealt face up.', 'TURN: the fourth shared card.', 'RIVER: the fifth and last shared card.', '', 'On your turn: FOLD (give up), CHECK (pass), CALL (match a bet),', 'or RAISE (bet more).']] },
    { id: 'l_rank', title: 'Hand rankings', skill: 'rules', gens: ['handName', 'handName', 'whichWins'], teach: [
      ['Every hand is your best FIVE cards out of seven:', 'your 2 hole cards + the 5 on the board.', '', 'From strongest to weakest:', 'Royal flush › Straight flush › Four of a kind ›', 'Full house › Flush › Straight › Three of a kind ›', 'Two pair › One pair › High card'],
      ['Ties are broken by the ranks, then by kickers:', 'A♠ K♣ beats A♦ Q♥ on an A-7-4-3-2 board,', 'because the King kicker plays.', '', 'If the five best cards are the same, the pot is split.']] },
    { id: 'l_show', title: 'Showdowns', skill: 'rules', gens: ['whichWins', 'whichWins', 'handName'], teach: [
      ['At showdown the best five cards win.', '', 'Watch for:', '• the board playing (everyone has the same 5)', '• kickers deciding pairs and two pair', '• the wheel: A-2-3-4-5 is the lowest straight']] },
  ] },
  { name: 'Starting Hands', lessons: [
    { id: 'l_pre1', title: 'What to play', skill: 'preflop', gens: ['preflopOpen', 'preflopOpen', 'equityGuess'], teach: [
      ['Most hands you\'re dealt should be FOLDED.', '', 'Play: big pairs, big Aces (AK, AQ, AJ),', 'suited Broadway (KQs, QJs) and, in late seats,', 'small pairs and suited connectors (87s, 65s).', '', 'Avoid weak Aces and Kings offsuit: when you', 'hit, a better kicker has you crushed.']] },
    { id: 'l_pre2', title: 'Raise, don\'t limp', skill: 'preflop', gens: ['preflopOpen', 'preflopOpen'], teach: [
      ['When you\'re first in, RAISE (about 2.5–3 BB)', 'or FOLD. Don\'t just call the big blind.', '', 'Raising wins the blinds right away, thins the', 'field and puts you in control of the hand.']] },
  ] },
  { name: 'Position', lessons: [
    { id: 'l_pos1', title: 'Why position wins', skill: 'position', gens: ['lastToAct', 'lastToAct', 'preflopOpen'], teach: [
      ['Seats, from first to act to last after the flop:', 'SB, BB, UTG, HJ, CO, BTN.', '', 'The button (BTN) acts LAST on the flop, turn', 'and river. It sees everyone\'s move first,', 'so it can play many more hands profitably.']] },
    { id: 'l_pos2', title: 'Opening by seat', skill: 'position', gens: ['preflopOpen', 'preflopOpen', 'preflopOpen'], teach: [
      ['Open tight early, wide late:', '', 'UTG  ~15% of hands  (77+, AJ+, KQs)', 'CO   ~27%           (adds suited Aces, connectors)', 'BTN  ~45%           (most suited hands, broadways)', '', 'The fewer players left to act, the fewer big', 'hands you can run into.']] },
  ] },
  { name: 'Pot Odds', lessons: [
    { id: 'l_odds1', title: 'The price of a call', skill: 'odds', gens: ['potOdds', 'potOdds', 'potOdds'], teach: [
      ['Pot odds tell you how often you must win', 'for a call to break even:', '', '   needed equity = call ÷ (pot after you call)', '', 'Pot $100, bet $50 → call $50 into $200 = 25%.', 'Pot-sized bet → 33%. Half pot → 25%.']] },
    { id: 'l_odds2', title: 'Call or fold?', skill: 'odds', gens: ['callOrFold', 'callOrFold', 'potOdds'], teach: [
      ['Compare your equity to the price:', '', '   equity > needed → CALL', '   equity < needed → FOLD', '', 'Implied odds (money you win later when you hit)', 'can justify a slightly worse price, but not', 'when your opponent is already all-in.']] },
  ] },
  { name: 'Outs & Equity', lessons: [
    { id: 'l_outs1', title: 'Counting outs', skill: 'outs', gens: ['outs', 'outs', 'outs'], teach: [
      ['An OUT is a card that makes your hand.', '', 'Flush draw (4 to a suit) ......... 9 outs', 'Open-ended straight draw ........ 8 outs', 'Gutshot (inside straight) ........ 4 outs', 'Flush draw + open-ender ......... 15 outs']] },
    { id: 'l_outs2', title: 'The rule of 2 and 4', skill: 'outs', gens: ['ruleOf4', 'ruleOf4', 'equityGuess'], teach: [
      ['Quick equity from outs:', '', '   Flop (2 cards to come): outs × 4', '   Turn (1 card to come):  outs × 2', '', '9-out flush draw on the flop ≈ 36%, on the turn ≈ 18%.', 'Classic all-ins: pair vs overcards ≈ 55/45,', 'pair vs lower pair ≈ 80/20.']] },
  ] },
  { name: 'Reading the Board', lessons: [
    { id: 'l_read1', title: 'Wet and dry boards', skill: 'reading', gens: ['texture', 'texture', 'texture'], teach: [
      ['DRY board: K♠ 7♦ 2♣ (rainbow, disconnected).', 'Few draws. Whoever raised preflop usually wins.', '', 'WET board: J♥ T♥ 8♣ (two-tone, connected).', 'Tons of draws. Bet bigger to charge them,', 'and be careful with one pair.']] },
    { id: 'l_read2', title: 'Finding the nuts', skill: 'reading', gens: ['nuts', 'nuts', 'texture'], teach: [
      ['The NUTS is the best possible hand right now.', '', 'Scan the board in order:', '1. Three to a suit + connected? Straight flush.', '2. Paired board? Quads / full houses.', '3. Three of a suit? Flush.', '4. Three cards within 5 ranks? Straight.']] },
  ] },
  { name: 'Betting', lessons: [
    { id: 'l_bet1', title: 'Bet sizing', skill: 'sizing', gens: ['bluffMath', 'potOdds', 'bluffMath'], teach: [
      ['Size with a purpose:', '', '• Small (⅓ pot) on dry boards and for thin value', '• Big (⅔–1 pot) on wet boards to charge draws', '', 'A bluff of B into pot P must work B/(P+B) of', 'the time: a pot-sized bluff needs 50% folds.']] },
    { id: 'l_bet2', title: 'Value and bluffs', skill: 'aggression', gens: ['texture', 'callOrFold'], teach: [
      ['Bet for VALUE when worse hands will call.', 'BLUFF when better hands will fold.', '', 'Draws make the best bluffs (semi-bluffs):', 'they win when you fold them out AND when you hit.', '', 'Betting gives you two ways to win; calling only one.']] },
  ] },
  { name: 'Tournaments', lessons: [
    { id: 'l_mtt1', title: 'Push or fold', skill: 'tourney', gens: ['pushFold', 'pushFold', 'pushFold'], teach: [
      ['Under ~12 big blinds, stop raising small.', 'Go ALL-IN or FOLD.', '', 'Your shove wins the blinds when they fold,', 'and you still have equity when called.', 'Shorter stack + later seat = shove wider.']] },
    { id: 'l_mtt2', title: 'Stacks and the bubble', skill: 'tourney', gens: ['pushFold', 'pushFold'], teach: [
      ['Tournament chips aren\'t cash: busting ends', 'your run, so survival has value (ICM).', '', 'Near the money, medium stacks fold a lot.', 'Big stacks should attack them; short stacks', 'must pick spots before the blinds eat them.']] },
  ] },
  { name: 'Mental Game', lessons: [
    { id: 'l_mind1', title: 'Bankroll', skill: 'mental', gens: [], teach: [
      ['Keep 20–40 buy-ins for the stakes you play.', '', 'Even great players lose 10+ buy-ins in a', 'downswing. A proper bankroll keeps you in', 'the game long enough for skill to win.']] },
    { id: 'l_mind2', title: 'Tilt and variance', skill: 'mental', gens: [], teach: [
      ['Judge DECISIONS, not results.', '', 'Getting your money in as an 80% favourite', 'and losing is still a winning play.', '', 'Lost a big pot and feel angry? Take a break.', 'Tilt costs more than any bad beat.']] },
  ] },
];
UNITS.push({ name: 'Pro Skills', lessons: [
  { id: 'l_bj', title: 'Blackjack basic strategy', skill: 'pro', gens: ['bjBasic', 'bjBasic', 'bjBasic', 'bjBasic'], teach: [
    ['Basic strategy is the perfect play for every blackjack hand.', '', 'The big rules:', '• Stand on hard 17+. Hit 8 or less.', '• 12-16: stand against a dealer 2-6, hit against 7-A.', '• Double 11 (and 10 against 2-9).', '• Always split Aces and 8s. Never split 10s or 5s.', '', 'Every move you make at the blackjack table is graded.']] },
  { id: 'l_count', title: 'Card counting: Hi-Lo', skill: 'pro', gens: ['hiLo', 'hiLo', 'hiLo'], teach: [
    ['Card counting tracks whether the cards left are good for you.', '', 'Hi-Lo: 2, 3, 4, 5, 6 = +1    7, 8, 9 = 0    10, J, Q, K, A = −1', '', 'Add them up as cards are dealt: that is the RUNNING COUNT.', 'Positive = many tens and aces left = good for the player.', '', 'Counting in your head is legal, but real casinos may ask counters to leave.']] },
  { id: 'l_true', title: 'True count & betting', skill: 'pro', gens: ['trueCount', 'betRamp', 'trueCount', 'betRamp'], teach: [
    ['TRUE COUNT = running count ÷ decks left in the shoe.', '', '+6 with 6 decks left is only +1. +6 with 1 deck left is +6!', '', 'Counters bet the minimum when the true count is low', 'and raise their bet as it climbs (about 1 unit per point).']] },
  { id: 'l_combos', title: 'Combos & ranges', skill: 'pro', gens: ['combos', 'combos', 'combos', 'equityGuess'], teach: [
    ['Pros think in RANGES: every hand an opponent could have.', '', 'Count the ways (combos) to be dealt each hand:', '• a pair: 6    • suited hand: 4    • offsuit hand: 12', '', 'Cards you can see remove combos ("blockers").', 'An Ace on the board leaves only 3 combos of AA.']] },
  { id: 'l_ev', title: 'Expected value', skill: 'pro', gens: ['ev', 'ev', 'callOrFold', 'ev'], teach: [
    ['EV (expected value) is what a play wins on average.', '', 'EV = (win% × what you win) − (lose% × what you lose)', '', 'A +EV play makes money over time even if it loses tonight.', 'Pros judge decisions by EV, not by results.']] },
] });

// More to learn: units added after the Pro Skills, each lesson with its own question pool.
const P = (diff, q, choices, explain) => ({ diff, prompt: q.split('\n'), choices, answer: 0, explain });
UNITS.splice(UNITS.findIndex(u => u.name === 'Reading the Board') + 1, 0, { name: 'Reading Players', lessons: [
  { id: 'l_types', title: 'The 5 player types', skill: 'reading', gens: [], teach: [
    ['Every player has a style', '', 'At the table each bot has a label next to its name.', 'It tells you how it plays:', '', '  Tight / Nit: plays few hands. A bet means a good hand.', '  Loose: plays lots of hands and calls a lot.', '  Maniac: bets and raises with almost anything.', '  Bluffer: bets big with nothing quite often.', '  Pro / TAG: plays few hands, but plays them hard.'],
    ['How to beat each one', '', 'Tight player bets big? Believe them and fold.', 'Loose player? Don\'t bluff. Bet your good hands big.', 'Maniac? Wait for a good hand and let them bet into you.', 'Bluffer? Call more often with decent hands.']],
    pool: [
      P(800, 'A "Tight" player who rarely bets suddenly bets big.\nWhat do they usually have?', ['A strong hand', 'A bluff', 'Nothing at all'], 'Tight players only bet big with good hands. Believe them unless you are very strong.'),
      P(900, 'Against a "Loose" player who calls everything,\nwhat works best?', ['Betting your good hands, not bluffing', 'Bluffing a lot', 'Always checking'], 'They call too much, so bluffs fail, but your good hands get paid.'),
      P(1000, 'A "Maniac" raises every hand. You have an okay hand.\nWhat is usually best?', ['Wait for a strong hand, then let them bet into you', 'Re-raise every hand', 'Fold everything forever'], 'Maniacs give chips away. Be patient and let them bluff into your good hands.'),
      P(1000, 'A "Bluffer" bets big on the river. You have one pair.\nWhat should you lean toward?', ['Calling more often', 'Always folding', 'Raising all-in every time'], 'Bluffers bet big with nothing often, so a decent hand can call more.'),
      P(1100, 'Which player type is hardest to play against?', ['Pro / TAG (few hands, played hard)', 'Loose (calls everything)', 'Maniac'], 'Tight-aggressive players are disciplined and pressure you. That is why it\'s the winning style.'),
    ] },
  { id: 'l_tells', title: 'Betting patterns', skill: 'reading', gens: ['texture'], teach: [
    ['Bets tell a story', '', 'You can\'t see cards, but you can see bets.', '', '• A big bet after a scary card often means they hit it.', '• Checking and then suddenly raising = usually strong.', '• A tiny bet on the river is often a weak hand', '  hoping to get to showdown cheaply.'],
    ['Ask: does the story make sense?', '', 'Think back over the hand. Did they act strong', 'the whole way? Then a big river bet makes sense.', '', 'Did they check, check, then bet huge when the', 'flush card came? Maybe they hit it, maybe a bluff.']],
    pool: [
      P(900, 'A player checks, you bet, and they RAISE.\nWhat does that usually mean?', ['A strong hand', 'A weak hand', 'They misclicked'], 'Check-raising is one of the strongest moves in poker. Respect it.'),
      P(1000, 'The 3rd heart lands on the river and your opponent\nbets big. What might they have?', ['A flush', 'Nothing, always', 'One small pair'], 'Big bets after the scary card often mean they hit it. Not always, but often.'),
      P(1100, 'A very small bet on the river often means…', ['A weak hand wanting a cheap showdown', 'The nuts every time', 'Nothing can be learned'], 'Tiny bets are often "blocking bets" from medium or weak hands.'),
      P(1200, 'A player who acted weak all hand makes a huge bet\nat the end. The best first step is…', ['Ask if their story makes sense', 'Always call', 'Always fold'], 'Replay the hand. A story that doesn\'t add up is more likely a bluff.'),
    ] },
] });
UNITS.splice(UNITS.findIndex(u => u.name === 'Outs & Equity') + 1, 0, { name: 'Beginner Mistakes', lessons: [
  { id: 'l_mist1', title: 'Calling too much', skill: 'odds', gens: ['callOrFold', 'potOdds'], teach: [
    ['The most common leak', '', 'Beginners call "just to see" way too often.', 'Each small call adds up to a lot of lost chips.', '', 'If you wouldn\'t bet or raise, ask yourself:', 'do I really need to call here?'],
    ['Fold more, raise more', '', 'Good players mostly fold or raise.', 'Calling is for special spots, like when the', 'pot odds are right for your draw.']],
    pool: [
      P(800, 'You have nothing but want to "see one more card"\nfor a big bet. Usually you should…', ['Fold', 'Call', 'Go all-in'], 'Calling big bets with nothing is the #1 way to lose chips slowly.'),
      P(900, 'Good players mostly…', ['Fold or raise', 'Call everything', 'Check everything'], 'Raising gives you two ways to win. Calling a lot gives chips away.'),
      P(1000, 'You call because "I already put chips in". This is…', ['A mistake: chips in the pot aren\'t yours any more', 'Always correct', 'Good strategy'], 'Only the future matters. Chips you already bet belong to the pot.'),
    ] },
  { id: 'l_mist2', title: 'Chasing and overvaluing', skill: 'outs', gens: ['outs', 'ruleOf4'], teach: [
    ['Don\'t chase every draw', '', 'Needing one card for a flush feels exciting,', 'but you miss most of the time (about 4 in 5 per card).', '', 'Only chase when the price is cheap enough', '(remember pot odds).'],
    ['One pair is not a monster', '', 'Top pair feels great, but on a scary board', 'with lots of betting, it is often beaten.', '', 'Big pot + lots of raises + one pair = slow down.']],
    pool: [
      P(900, 'You have a flush draw on the turn. Someone bets the\nwhole pot. Chance to hit ≈ 18%, you need 33%. So…', ['Fold', 'Call', 'Always raise'], '18% is less than 33%: the price is too high.'),
      P(1000, 'You have top pair. Two players raise big on a board\nwith four hearts. You should…', ['Be careful: one pair is often beaten here', 'Go all-in, top pair always wins', 'Raise again'], 'Lots of action on a scary board usually means someone has more than one pair.'),
      P(1100, 'Roughly how often do you hit a flush draw with ONE\ncard to come?', ['About 1 in 5', 'About 1 in 2', 'Almost always'], '9 outs × 2 ≈ 18%, about 1 time in 5.'),
    ] },
] });
UNITS.splice(UNITS.findIndex(u => u.name === 'Pro Skills'), 0, { name: 'Casino Smarts', lessons: [
  { id: 'l_edge', title: 'The house edge', skill: 'pro', gens: [], teach: [
    ['The casino always has a small edge', '', 'Every casino game pays a little less than fair.', 'That gap is the HOUSE EDGE.', '', 'Roulette (one zero): about 2.7%.', 'So on average, every $100 bet loses about $2.70.', '', 'In the short run anything happens. In the long run', 'the edge wins. In Mini Poker it\'s only play money!'],
    ['Systems don\'t beat it', '', '"Double your bet after every loss" (the MARTINGALE)', 'feels safe, but one long losing streak wipes out', 'all the small wins. Table limits stop you too.', '', 'No betting pattern changes the house edge.', 'Blackjack with perfect play is one of the best games.']],
    pool: [
      P(800, 'What is the "house edge"?', ['The small advantage the casino has in every game', 'A rule about table limits', 'The seat next to the dealer'], 'Every bet pays a bit less than fair. That gap is the casino\'s edge.'),
      P(900, 'Roulette has a 2.7% edge. You bet $100 a thousand\ntimes. On average you lose about…', ['$2,700', '$0', '$100'], '1,000 × $100 × 2.7% = $2,700. Over many bets, the edge adds up.'),
      P(1000, 'Doubling your bet after every loss (Martingale)…', ['Can\'t beat the house edge; a losing streak wipes you out', 'Guarantees a profit', 'Removes the house edge'], 'Long losing streaks happen, and table limits stop the doubling.'),
      P(1100, 'Which game gives the player the best odds when\nplayed perfectly?', ['Blackjack with basic strategy', 'Slots', 'Keno'], 'Perfect blackjack has a house edge under 1%. Slots are usually much worse.'),
    ] },
  { id: 'l_session', title: 'Smart sessions', skill: 'mental', gens: [], teach: [
    ['Set your limits first', '', 'Before you start, decide two numbers:', '• how much you are willing to lose', '• a win amount where you happily stop', '', 'Then stick to them, win or lose.'],
    ['Streaks are normal', '', 'Five reds in a row does NOT make black "due".', 'Every spin is brand new. This mistake is called', 'the GAMBLER\'S FALLACY.']],
    pool: [
      P(800, 'Red came up 5 times in a row. The next spin is…', ['Just as likely to be red as before', 'Much more likely to be black', 'Guaranteed red'], 'Each spin is independent. Thinking black is "due" is the gambler\'s fallacy.'),
      P(900, 'A good habit before a casino session is…', ['Setting a loss limit and a win goal', 'Bringing everything you have', 'Playing until you win it back'], 'Limits keep a bad night small and let you leave happy.'),
      P(1000, 'You lost a lot and want to bet big to win it back.\nThis is called…', ['Chasing losses (a kind of tilt)', 'A winning strategy', 'Card counting'], 'Chasing losses leads to bigger losses. Take a break.'),
    ] },
] });
const LESSONS = UNITS.flatMap((u, ui) => u.lessons.map((l, li) => Object.assign(l, { unit: ui, index: li })));
const LESSON = Object.fromEntries(LESSONS.map(l => [l.id, l]));
// beginner-friendly wording for the original lessons
{ const PLAIN = require('./lessons_plain'); for (const l of LESSONS) if (PLAIN[l.id]) l.teach = PLAIN[l.id]; }
const MAX_LEVEL = 5;

// ───────────────────────── state ─────────────────────────
function fresh() {
  return { v: 2, rating: 800, rd: RD_START, peak: 800, rated: 0, levelSet: false, lastRated: 0, skills: {}, lessons: {}, axp: 0, day: { date: today(), axp: 0, hit: false, q: 0, ok: 0 }, goal: 30, streak: 0, best: 0, lastHit: null, freezes: 0, history: [], review: [], real: [], style: { hands: 0, vpip: 0, pfr: 0, aggr: 0, calls: 0, facedBet: 0, foldBet: 0, hand: -1, acted: false }, leaks: { call: [0, 0], fold: [0, 0], loose: [0, 0], tight: [0, 0], value: [0, 0] }, decisions: { good: 0, bad: 0 }, hotd: null, answered: 0, correct: 0 };
}

class Academy {
  // opts.file: where to save (tests pass a scratch path, or null to never save)
  constructor(profile, opts = {}) {
    this.profile = profile;
    this.file = 'file' in opts ? opts.file : FILE;
    this.s = Object.assign(fresh(), (this.file && readJSON(this.file)) || {});
    this.listeners = [];
    if (this.s.rd == null) { this.s.rd = this.s.rated > 30 ? 80 : this.s.rated > 0 ? 200 : RD_START; this.s.levelSet = this.s.rated > 0; }
    this.rollDay();
  }
  save() { if (this.file) try { writeJSON(this.file, this.s); } catch {} }
  emit(e) { for (const fn of this.listeners) try { fn(e); } catch {} }
  rollDay() { const t = today(); if (this.s.day.date !== t) this.s.day = { date: t, axp: 0, hit: false, q: 0, ok: 0 }; }
  get rating() { return Math.round(this.s.rating); }
  get title() { return ratingTitle(this.s.rating); }
  // Streak still alive? (met yesterday, met today, or a freeze would cover the gap)
  liveStreak() {
    const s = this.s; if (!s.lastHit) return 0;
    const gap = daysBetween(s.lastHit, today());
    return gap <= 1 || gap - 1 <= s.freezes ? s.streak : 0;
  }
  skill(id) { return this.s.skills[id] || (this.s.skills[id] = { r: this.s.rating, n: 0, ok: 0 }); }

  // ── rating ──
  // Glicko rating, the system chess.com uses: every answer is a "game" against a question
  // rated at its difficulty. Your rating deviation (RD) is how unsure the system is about
  // you: new players (RD 350) move fast, settled players (RD ~50) move slowly, and RD
  // creeps back up while you're away. Floor 100, like chess.com.
  rate(skillId, diff, ok, weight = 1) {
    const s = this.s, before = division(s.rating), wasProv = this.provisional;
    this.decayRd();
    // real-table decisions are noisier evidence than a clean quiz question: a less certain "opponent"
    const oppRd = weight >= 1 ? 50 : 150;
    const r0 = s.rating, g = glicko(s.rating, s.rd, diff, oppRd, ok ? 1 : 0);
    // a single table decision is only part of a "game": it moves the rating by `weight` of a full result
    const w = Math.min(2, weight);
    s.rating = Math.max(100, Math.min(3000, r0 + (g.r - r0) * w)); s.rd = Math.max(RD_MIN, s.rd + (g.rd - s.rd) * Math.min(1, w)); s.rated++;
    s.lastRated = Date.now();
    if (s.rating > s.peak && s.rd <= PROVISIONAL_RD) s.peak = s.rating;
    if (skillId) {
      const k = this.skill(skillId), gk = glicko(k.r, k.rd || RD_START, diff, oppRd, ok ? 1 : 0);
      k.r = Math.max(100, Math.min(3000, gk.r)); k.rd = Math.max(RD_MIN, gk.rd); k.n++; if (ok) k.ok++;
    }
    const t = today(), h = s.history;
    if (h.length && h[h.length - 1][0] === t) h[h.length - 1][1] = Math.round(s.rating); else h.push([t, Math.round(s.rating)]);
    if (h.length > 90) h.shift();
    const after = division(s.rating);
    if (!this.provisional && (after.idx > before.idx || wasProv)) {
      if (after.idx > (s.bestDiv == null ? -1 : s.bestDiv)) { const first = s.bestDiv != null || wasProv; s.bestDiv = after.idx; if (first) this.emit({ type: 'rank', up: true, name: after.name, title: after.title, newTitle: after.title !== before.title || wasProv, placed: wasProv }); }
    }
    return s.rating - r0;
  }
  // Quiz answers train your per-skill knowledge (it picks your lessons) but never touch the
  // skill rating: that only moves with decisions you make while actually playing.
  rateKnowledge(skillId, diff, ok) {
    if (!skillId) return 0;
    const k = this.skill(skillId), r0 = k.r, gk = glicko(k.r, k.rd || RD_START, diff, 50, ok ? 1 : 0);
    k.r = Math.max(100, Math.min(3000, gk.r)); k.rd = Math.max(RD_MIN, gk.rd); k.n++; if (ok) k.ok++;
    return k.r - r0;
  }
  // a graded play: rating, report and events in one place
  grade(cat, skill, verdict, clarity, why, opts = {}) {
    const s = this.s;
    clarity = Math.max(0, Math.min(1, clarity));
    const mega = verdict === 'bad' && !!opts.mega;
    const importance = Math.max(0, Math.min(1, opts.importance == null ? 0.4 : opts.importance));
    // close spots are harder but the judge is less sure about them; obvious spots are easy, so
    // blunders there cost the most; decisions with more of your stack on the line count more
    // harder spots: close calls, big pots, the river, several opponents (top spots rate ~1950, so Legend is earnable)
    const diff = mega ? 600 : Math.round(1400 - 600 * clarity + 250 * importance + (opts.extra || 0));
    const weight = (opts.weight || TABLE_WEIGHT) * (0.5 + 0.5 * clarity) * (0.7 + 0.6 * importance) * (mega ? 1.6 : 1);
    s.decisions[verdict]++;
    const d = this.rate(skill, diff, verdict === 'good', weight);
    const label = decisionLabel(verdict, clarity, mega);
    const R = s.report || (s.report = { labels: {}, cats: {}, recent: [], acc: [] });
    R.labels[label] = (R.labels[label] || 0) + 1;
    const c = R.cats[cat] || (R.cats[cat] = [0, 0]); c[1]++; if (verdict === 'good') c[0]++;
    R.acc.push(LABEL_SCORE[label]); if (R.acc.length > 50) R.acc.shift();
    R.recent.push({ label, why, delta: Math.round(d * 10) / 10, at: Date.now(), cat, game: opts.game || 'poker' }); if (R.recent.length > 20) R.recent.shift();
    s.run = verdict === 'good' ? (s.run || 0) + 1 : 0;
    if (verdict === 'good' && [5, 10, 20, 35, 50].includes(s.run)) { this.addAxp(s.run >= 20 ? 10 : 5); this.emit({ type: 'hot', run: s.run }); }
    this.emit({ type: 'decision', verdict, label, clarity, why, delta: d, run: s.run, game: opts.game });
    return d;
  }
  // accuracy over your last 50 graded decisions, like chess.com's accuracy score
  accuracy() { const a = (this.s.report || {}).acc || []; return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 100) : null; }
  report() { return Object.assign({ labels: {}, cats: {}, recent: [], acc: [] }, this.s.report || {}); }
  // RD grows with time away (from 50 back to 350 over about a year), so returning players re-settle quickly
  decayRd() {
    const s = this.s; if (!s.lastRated) return;
    const days = (Date.now() - s.lastRated) / 864e5;
    if (days >= 1) { s.rd = Math.min(RD_START, Math.sqrt(s.rd * s.rd + RD_C * RD_C * days)); s.lastRated = Date.now(); }
  }
  get provisional() { return this.s.rd > PROVISIONAL_RD; }
  // what a result would win or lose, shown BEFORE you decide (like chess.com shows +8 / −8 before a game)
  stakes(diff = this.s.rating, weight = 1) {
    const s = this.s, oppRd = weight >= 1 ? 50 : 150;
    const w = Math.min(1, weight);
    const up = (glicko(s.rating, s.rd, diff, oppRd, 1).r - s.rating) * w, down = (glicko(s.rating, s.rd, diff, oppRd, 0).r - s.rating) * w;
    return { win: Math.max(1, Math.round(up)), lose: Math.min(-1, Math.round(Math.max(down, 100 - s.rating))) };
  }
  // what one table decision is worth right now (shown on your turn)
  tableStakes() { return this.stakes(this.s.rating + 100, TABLE_WEIGHT * 0.75); }
  division() { return division(this.s.rating); }
  // every blackjack move is checked against basic strategy
  noteBlackjack(move, cards, up, can) {
    try {
      const best = BJ.basicStrategy(cards, up, can);
      const ok = move === best, v = BJ.handValue(cards);
      const pair = cards.length === 2 && cards[0].r === cards[1].r;
      const diff = !v.soft && !pair && (v.total >= 17 || v.total <= 8 || v.total === 11) ? 850 : v.soft || pair ? 1300 : 1050;
      const NAME = { H: 'hit', S: 'stand', D: 'double', P: 'split', R: 'surrender' };
      const why = ok ? `Basic strategy: ${NAME[best]}` : `Basic strategy says ${NAME[best]} with ${v.soft ? 'soft ' : ''}${v.total} vs ${BJ.cardValue(up) === 11 ? 'A' : BJ.cardValue(up)}`;
      // hitting a hard 17+ or standing on 8 or less is never right: a mega blunder
      const mega = !ok && !v.soft && ((move === 'H' && v.total >= 17) || (move === 'S' && v.total <= 8));
      const clarity = diff <= 850 ? 0.9 : diff >= 1300 ? 0.3 : 0.6;
      const d = this.grade('blackjack', 'pro', ok ? 'good' : 'bad', clarity, mega ? `Never ${NAME[move]} on ${v.total}! ${why}` : why, { game: 'blackjack', weight: TABLE_WEIGHT * 0.6, mega, importance: 0.4 });
      this.save();
      return { ok, best, delta: d, why };
    } catch { return null; }
  }
  // chess.com asks new players for their level; same here
  needsLevel() { return !this.s.levelSet && this.s.rated === 0; }
  setLevel(r) { Object.assign(this.s, { rating: r, peak: r, rd: RD_START, levelSet: true }); this.save(); }

  // ── a quiz answer ──
  answer(q, ok, meta = {}) {
    this.rollDay();
    const s = this.s, d = this.rateKnowledge(q.skill, q.diff, ok); void meta.weight;
    s.answered++; s.day.q++;
    if (ok) { s.correct++; s.day.ok++; }
    const gain = ok ? Math.max(2, Math.round(q.diff / 300)) : 1;
    this.addAxp(gain);
    if (!ok && q.gen && q.seed != null && !meta.review) { s.review.push({ gen: q.gen, seed: q.seed }); if (s.review.length > 40) s.review.shift(); }
    if (ok && meta.review) s.review = s.review.filter(r => !(r.gen === q.gen && r.seed === q.seed));
    this.save();
    return { delta: 0, knowledge: d, axp: gain };
  }
  addAxp(n) {
    const s = this.s; s.axp += n; s.day.axp += n;
    if (!s.day.hit && s.day.axp >= s.goal) this.hitGoal();
  }
  hitGoal() {
    const s = this.s, t = today();
    s.day.hit = true;
    if (s.lastHit !== t) {
      const gap = s.lastHit ? daysBetween(s.lastHit, t) : 99;
      if (gap === 1) s.streak++;
      else if (gap > 1 && gap - 1 <= s.freezes) { s.freezes -= gap - 1; s.streak++; this.emit({ type: 'freeze', used: gap - 1 }); }
      else s.streak = 1;
      s.lastHit = t;
      s.best = Math.max(s.best, s.streak);
      if (s.streak % 7 === 0 && s.freezes < 2) { s.freezes++; this.emit({ type: 'freezeEarned' }); }
    }
    const chips = 1000 + Math.min(30, s.streak) * 250;
    const p = this.profile; p.bankroll += chips; p.addXp(25); p.save();
    p.unlock && p.unlock('acad_goal');
    if (s.streak >= 7) p.unlock && p.unlock('acad_streak7');
    if (s.streak >= 30) p.unlock && p.unlock('acad_streak30');
    this.emit({ type: 'goal', streak: s.streak, chips });
  }

  // ── lessons ──
  unlocked(l) {
    if (l.unit === 0 && l.index === 0) return true;
    if (this.s.lessons[l.id]) return true;
    if (this.forYou().some(x => x.id === l.id)) return true; // the course jumps ahead to fix a leak
    const prev = LESSONS[LESSONS.indexOf(l) - 1];
    return !!(prev && this.s.lessons[prev.id]);
  }
  nextLesson() { return LESSONS.find(l => !this.s.lessons[l.id] && this.unlocked(l)) || null; }
  finishLesson(l, ok, total) {
    const s = this.s, first = !s.lessons[l.id], acc = total ? ok / total : 1;
    const stars = acc >= 1 ? 3 : acc >= 0.8 ? 2 : acc >= 0.5 ? 1 : 0;
    const prev = s.lessons[l.id] || { stars: 0, best: 0, done: 0, plays: 0 };
    // levels (like Duolingo): replay a lesson and pass with 2+ stars to level it up, up to 5, harder each time
    const lv0 = prev.level || (prev.done ? 1 : 0);
    const level = stars >= 2 ? Math.min(MAX_LEVEL, lv0 + 1) : Math.max(1, lv0);
    s.lessons[l.id] = { stars: Math.max(prev.stars, stars), best: Math.max(prev.best, acc), done: prev.done || Date.now(), plays: prev.plays + 1, level };
    const p = this.profile;
    let chips = 0, xp = 0;
    if (first && stars > 0) { chips = 1500 + l.unit * 750; xp = 30; }
    else if (level > lv0 && lv0 >= 1) { chips = 750 * level; xp = 10 * level; }
    else if (stars > prev.stars) { chips = 500 * (stars - prev.stars); xp = 10; }
    if (chips) { p.bankroll += chips; p.addXp(xp); }
    this.addAxp(10 + (stars === 3 ? 5 : 0));
    p.unlock && p.unlock('acad_first');
    if (LESSONS.every(x => s.lessons[x.id])) p.unlock && p.unlock('acad_grad');
    p.save(); this.save();
    return { stars, chips, xp, first, level, levelUp: level > lv0 && lv0 >= 1 };
  }
  levelOf(l) { const r = this.s.lessons[l.id]; return r ? (r.level || 1) : 0; }

  // ── adaptive engine ──
  // weakness 0..1 per skill from quiz accuracy, skill rating and leaks seen at the table
  weakness() {
    const s = this.s, L = s.leaks, rate = ([n, bad]) => (n >= 6 ? bad / n : 0);
    const play = { odds: Math.max(rate(L.call), rate(L.fold) * 0.8), outs: rate(L.fold) * 0.6, preflop: Math.max(rate(L.loose), rate(L.tight)), position: rate(L.loose) * 0.8, aggression: rate(L.value), sizing: rate(L.value) * 0.5 };
    const out = {};
    for (const id of Object.keys(SKILLS)) {
      const k = s.skills[id];
      const quiz = k && k.n >= 3 ? Math.max(0, Math.min(1, (s.rating - k.r) / 300 + (1 - k.ok / k.n) * 0.5)) : 0.35;
      out[id] = Math.min(1, quiz * 0.6 + (play[id] || 0) * 1.4);
    }
    return out;
  }
  leakList() {
    const L = this.s.leaks, out = [];
    const add = (k, skill, text, fix) => { const [n, bad] = L[k]; if (n >= 6 && bad / n >= 0.25) out.push({ key: k, skill, rate: bad / n, n, text, fix }); };
    add('call', 'odds', 'You call bets without the odds', 'Pot Odds');
    add('fold', 'odds', 'You fold hands that had the odds to call', 'Outs & Equity');
    add('loose', 'preflop', 'You play too many weak hands preflop', 'Starting Hands');
    add('tight', 'preflop', 'You fold strong hands preflop', 'Starting Hands');
    add('value', 'aggression', 'You check strong hands instead of betting', 'Betting');
    return out.sort((a, b) => b.rate - a.rate);
  }
  forYou() {
    const leaks = this.leakList(), done = this.s.lessons, out = [];
    for (const lk of leaks) for (const l of LESSONS) if (l.skill === lk.skill && !done[l.id] && !out.includes(l)) out.push(l);
    return out.slice(0, 2);
  }
  style() {
    const st = this.s.style;
    if (st.hands < 20) return { label: 'Analysing…', desc: `Play ${20 - st.hands} more hands so the coach can read your style`, vpip: 0, pfr: 0, af: 0, hands: st.hands };
    const vpip = st.vpip / st.hands, pfr = st.pfr / st.hands, af = st.calls ? st.aggr / st.calls : st.aggr;
    let label, desc;
    if (vpip < 0.14) { label = 'Rock'; desc = 'Very tight: you wait for monsters. Open more hands in late position.'; }
    else if (vpip > 0.42 && af < 1) { label = 'Calling Station'; desc = 'You play lots of hands and call too much. Fold more, raise more.'; }
    else if (vpip > 0.42) { label = 'Maniac'; desc = 'Loose and wild. Scary to play against, but tighten your ranges.'; }
    else if (af < 1 || pfr < vpip * 0.45) { label = vpip < 0.25 ? 'Tight-Passive' : 'Loose-Passive'; desc = 'You call more than you bet. Aggression wins pots: raise or fold.'; }
    else if (vpip <= 0.28) { label = 'Tight-Aggressive (TAG)'; desc = 'The classic winning style. Keep it up.'; }
    else { label = 'Loose-Aggressive (LAG)'; desc = 'Wide and aggressive: powerful if your reads are sharp.'; }
    return { label, desc, vpip, pfr, af, hands: st.hands };
  }

  // ── building sessions ──
  makeGen(gen, seed, target) {
    const q = GEN[gen](rng(seed), target != null ? target : this.s.rating);
    return Object.assign(q, { gen, seed });
  }
  seed() { return (Math.random() * 2 ** 31) >>> 0; }
  lessonQuestions(l) {
    const qs = [], lv = this.levelOf(l), want = 5 + Math.min(3, lv); // replays get longer…
    const target = this.s.rating + lv * 120;                          // …and harder
    for (const g of l.gens) qs.push(this.makeGen(g, this.seed(), target));
    const own = (l.pool || []).map(q => Object.assign({ skill: l.skill }, q));
    const st = shuffle(own.length ? own : (STATIC[l.skill] || []).slice()).slice(0, l.gens.length ? 2 + Math.min(2, lv) : 5);
    qs.push(...st.map(shuffleChoices));
    while (qs.length < want && l.gens.length) qs.push(this.makeGen(pick(Math.random, l.gens), this.seed(), target));
    return shuffle(qs);
  }
  // adaptive daily workout: weighted by weakness, difficulty near your rating, plus a real hand
  workout(n = 8) {
    const w = this.weakness(), skills = Object.keys(SKILLS);
    const gensBy = {}; for (const [g, sk] of Object.entries(GEN_SKILL)) (gensBy[sk] = gensBy[sk] || []).push(g);
    const qs = [];
    const real = this.realQuestions(2);
    qs.push(...real);
    const rev = this.s.review.slice(-2).map(r => Object.assign(this.makeGen(r.gen, r.seed), { review: true }));
    qs.push(...rev);
    let guard = 0;
    while (qs.length < n && guard++ < 100) {
      const tot = skills.reduce((a, k) => a + 0.15 + w[k], 0);
      let x = Math.random() * tot, sk = skills[0];
      for (const k of skills) { x -= 0.15 + w[k]; if (x <= 0) { sk = k; break; } }
      if (gensBy[sk] && Math.random() < 0.75) {
        let best = null;
        for (let t = 0; t < 4; t++) { const q = this.makeGen(pick(Math.random, gensBy[sk]), this.seed()); if (!best || Math.abs(q.diff - this.s.rating) < Math.abs(best.diff - this.s.rating)) best = q; }
        qs.push(best);
      } else if (STATIC[sk]) qs.push(shuffleChoices(pick(Math.random, STATIC[sk])));
    }
    return shuffle(qs.slice(0, n));
  }
  practice(skillId, n = 8) {
    const gens = Object.keys(GEN_SKILL).filter(g => GEN_SKILL[g] === skillId);
    const qs = [];
    for (let i = 0; i < n; i++) qs.push(gens.length && (i % 3 !== 2 || !STATIC[skillId]) ? this.makeGen(pick(Math.random, gens), this.seed()) : shuffleChoices(pick(Math.random, STATIC[skillId])));
    return qs;
  }
  reviewQuestions() { return this.s.review.slice(-10).map(r => Object.assign(this.makeGen(r.gen, r.seed), { review: true })); }
  // the same tough spot for every player today
  handOfTheDay() {
    let h = 0; for (const c of today() + 'hotd') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const gens = ['callOrFold', 'nuts', 'pushFold', 'equityGuess', 'outs', 'bluffMath', 'whichWins'];
    const q = this.makeGen(gens[h % gens.length], h, 1500);
    q.diff = Math.max(q.diff, 1400); q.hotd = true;
    return q;
  }
  hotdDone() { return this.s.hotd && this.s.hotd.date === today() ? this.s.hotd : null; }
  finishHotd(ok) {
    this.s.hotd = { date: today(), ok };
    if (ok) { this.profile.bankroll += 2500; this.profile.addXp(10); this.profile.save(); }
    this.save();
  }

  // ── watching real play ──
  // Called with the table view right before the human's action is sent.
  noteDecision(v, action) {
    try { this._note(v, action); } catch {}
  }
  _note(v, action) {
    const me = v.seats[v.you], L = v.legal;
    if (!me || !L || !me.hole || !me.hole[0]) return;
    const st = this.s.style, type = action.type, pre = v.board.length === 0;
    const opp = v.seats.filter((s, i) => s && i !== v.you && s.inHand && !s.folded).length;
    if (!opp) return;
    if (v.handNo !== st.hand) { st.hand = v.handNo; st.acted = false; st.hands++; }
    const aggressive = type === 'raise' || type === 'allin' && L.chips > L.toCall;
    if (pre && !st.acted) {
      st.acted = true;
      if (type !== 'fold' && !(type === 'check')) st.vpip++;
      if (aggressive) st.pfr++;
    }
    if (!pre) {
      if (aggressive || (type === 'raise')) st.aggr++;
      else if (type === 'call') st.calls++;
      if (L.toCall > 0) { st.facedBet++; if (type === 'fold') st.foldBet++; }
    }
    const Lk = this.s.leaks;
    let verdict = null, best = null, why = '', clarity = 0.5, skill = 'odds';
    const seats = v.seats.map((s, i) => (s && s.inHand ? i : -1)).filter(i => i >= 0);
    const n = seats.length, k = (seats.indexOf(v.you) - seats.indexOf(v.dealer) + n) % n; // 0 = button
    const pos = n <= 3 ? (k === 0 ? 'BTN' : k === 1 ? 'SB' : 'BB') : k === 0 ? 'BTN' : k === 1 ? 'SB' : k === 2 ? 'BB' : k === n - 1 ? 'CO' : k === n - 2 ? 'HJ' : 'UTG';
    if (pre) {
      const unopened = v.currentBet <= v.bb && L.toCall <= v.bb;
      const c = chen(me.hole);
      if (unopened && (L.toCall > 0 || type !== 'check') && pos !== 'BB') {
        // first in (nobody has raised): judge the open by hand strength vs position
        const thr = OPEN_T[pos] + (n >= 7 && pos === 'UTG' ? 1 : 0);
        skill = 'preflop';
        if (type !== 'fold') { Lk.loose[0]++; if (c <= thr - 3) { verdict = 'bad'; best = 'fold'; Lk.loose[1]++; why = `${short(me.hole)} is too weak to play from ${pos}.`; } else if (c >= thr) verdict = 'good'; }
        if (type === 'fold') { Lk.tight[0]++; if (c >= thr + 3) { verdict = 'bad'; best = 'raise'; Lk.tight[1]++; why = `${short(me.hole)} is a strong hand from ${pos}: open-raise it.`; } else if (c < thr) verdict = 'good'; }
        clarity = Math.min(1, Math.abs(c - thr) / 6);
        if (verdict) this._remember({ pre: true, pos, hole: me.hole, board: [], pot: v.pot, toCall: L.toCall, best: best || (type === 'fold' ? 'fold' : 'raise'), why: why || (type === 'fold' ? `Folding ${short(me.hole)} from ${pos} is right.` : `${short(me.hole)} is a fine open from ${pos}.`), verdict });
      } else if (!unopened && L.toCall > 0) {
        // someone raised: you need a much better hand to continue (big raises need even more)
        skill = 'preflop';
        const size = v.currentBet / v.bb, stiff = size >= 6 ? 1 : 0;
        const playMin = 9 + stiff, junk = 6 + stiff, premium = 12;
        if (type !== 'fold') { Lk.loose[0]++; if (c <= junk) { verdict = 'bad'; best = 'fold'; Lk.loose[1]++; why = `${short(me.hole)} is too weak to play against a raise.`; } else if (c >= playMin) verdict = 'good'; clarity = Math.min(1, Math.abs(c - (c <= junk ? junk + 1.5 : playMin - 1.5)) / 5); }
        else { Lk.tight[0]++; if (c >= premium) { verdict = 'bad'; best = 'raise'; Lk.tight[1]++; why = `${short(me.hole)} is a premium hand: re-raise, don't fold.`; } else if (c <= junk + 1) verdict = 'good'; clarity = Math.min(1, Math.abs(c - (premium - 1.5)) / 6); }
        if (verdict) this._remember({ pre: true, pos, hole: me.hole, board: [], pot: v.pot, toCall: L.toCall, best: best || (type === 'fold' ? 'fold' : 'call'), why: why || (type === 'fold' ? `Folding ${short(me.hole)} to a raise is right.` : `${short(me.hole)} is strong enough to play against a raise.`), verdict });
      }
    } else {
      const eq = equity([me.hole, ...Array(opp).fill(null)], v.board, 1000)[0];
      if (L.toCall > 0) {
        // people who bet are stronger than a random hand, and bigger bets mean stronger hands
        const before = Math.max(1, v.pot - L.toCall), frac = Math.min(1.5, L.toCall / before);
        const need = L.toCall / (v.pot + L.toCall), adj = eq * (1 - (v.board.length >= 4 ? 0.1 : 0.06) - 0.12 * frac);
        // drawing hands on the flop/turn can call a bit lighter: later streets can pay you off
        const implied = v.board.length < 5 && eq > 0.25 ? 0.04 : 0;
        if (type === 'call') { Lk.call[0]++; if (adj + implied < need - 0.1) { verdict = 'bad'; best = 'fold'; Lk.call[1]++; why = `You needed ${pct(need)} to win but had about ${pct(adj)}.`; } else if (adj + implied >= need) verdict = 'good'; }
        if (type === 'fold') { Lk.fold[0]++; if (adj > need + 0.18 && eq > 0.45) { verdict = 'bad'; best = 'call'; Lk.fold[1]++; why = `You had about ${pct(adj)} to win and only needed ${pct(need)}.`; } else if (adj + implied < need) verdict = 'good'; }
        if ((type === 'raise' || type === 'allin') && adj > need + 0.15) { verdict = 'good'; why = `Strong hand (${pct(adj)}): raising builds the pot.`; }
        clarity = Math.min(1, Math.abs(adj + implied - need) / 0.3);
        if (verdict) this._remember({ hole: me.hole, board: v.board.slice(), pot: v.pot, toCall: L.toCall, opp, eq, need, best: best || type, why: why || `About ${pct(adj)} to win vs ${pct(need)} needed: ${type} was right.`, verdict });
      } else if (v.board.length === 5) {
        skill = 'aggression';
        Lk.value[0] += eq > 0.8 ? 1 : 0;
        clarity = Math.min(1, (eq - 0.8) / 0.15);
        if (eq > 0.8 && type === 'check') { verdict = 'bad'; best = 'raise'; Lk.value[1]++; why = `With about ${pct(eq)} to win on the river, bet: worse hands will call.`; this._remember({ hole: me.hole, board: v.board.slice(), pot: v.pot, toCall: 0, opp, eq, best, why, verdict }); }
        else if (eq > 0.8 && aggressive) { verdict = 'good'; why = `Value bet with a strong hand (${pct(eq)}).`; }
      }
    }
    // ── the really bad ones: mega blunders override everything above ──
    const stack = (L.chips || 0) + (me.bet || 0), bb = v.bb || 1;
    let mega = false, cat = skill === 'preflop' ? (v.currentBet > v.bb ? 'raised' : 'preflop') : skill === 'aggression' ? 'value' : type === 'fold' ? 'folds' : 'calls';
    let importance = type === 'fold' ? Math.min(1, v.pot / Math.max(1, stack + v.pot)) : Math.min(1, (L.toCall || 0) / Math.max(1, stack));
    if (type === 'allin') importance = 1;
    if (type === 'fold' && L.toCall === 0) { // folding when you could check for free
      verdict = 'bad'; mega = true; clarity = 1; cat = 'free'; skill = 'odds'; why = 'You folded when checking was free! Never fold if you can check.';
    } else if (!pre && type === 'fold' && L.toCall > 0) {
      const eqN = equity([me.hole, ...Array(opp).fill(null)], v.board, 600)[0];
      if (eqN >= 0.9) { verdict = 'bad'; mega = true; clarity = 1; why = `You folded a monster (${pct(eqN)} to win)! That pot was yours.`; }
    } else if (pre && type === 'allin' && stack >= 25 * bb && chen(me.hole) <= 5) {
      verdict = 'bad'; mega = true; clarity = 1; cat = 'allin'; skill = 'preflop'; why = `All-in for ${Math.round(stack / bb)} big blinds with ${short(me.hole)}?! Way too much to risk on junk.`;
    } else if (pre && type === 'call' && L.toCall >= 20 * bb && chen(me.hole) <= 6) {
      verdict = 'bad'; mega = true; clarity = 1; cat = 'allin'; skill = 'preflop'; why = `Calling ${Math.round(L.toCall / bb)} big blinds with ${short(me.hole)} is a huge leak.`;
    } else if (verdict === 'bad' && clarity >= 0.85 && importance >= 0.5) {
      mega = true; why = why + ' (with most of your stack on the line)';
    }
    if (type === 'allin' && cat !== 'free') cat = 'allin';
    const extra = (v.board.length === 5 ? 120 : v.board.length === 4 ? 60 : 0) + 60 * Math.min(3, opp - 1);
    if (verdict) this.grade(cat, skill, verdict, clarity, why || `Good ${type === 'allin' ? 'all-in' : type}`, { mega, importance, extra });
    this.save();
  }
  _remember(sc) {
    sc.at = Date.now();
    if (sc.verdict !== 'bad') return;
    this.s.real.push(sc); if (this.s.real.length > 40) this.s.real.shift();
  }
  recentMistakes(n = 20) { return this.s.real.slice(-n).reverse(); }
  realQuestions(n = 2) {
    return this.s.real.slice(-12).reverse().filter(r => !r.reviewed).slice(0, n).map(r => {
      const choices = r.pre ? ['Fold', 'Call', 'Raise'] : r.toCall > 0 ? ['Fold', 'Call', 'Raise'] : ['Check', 'Bet'];
      const want = r.best === 'raise' ? (r.toCall > 0 || r.pre ? 'Raise' : 'Bet') : r.best === 'check' ? 'Check' : r.best[0].toUpperCase() + r.best.slice(1);
      const prompt = [r.pre ? `From your own game: folded to you on the ${r.pos}.` : `From your own game, ${dayOf(r.at) === today() ? 'today' : dayOf(r.at)}: pot $${r.pot}${r.toCall ? `, you face a $${r.toCall} bet` : ', checked to you on the river'}${r.opp > 1 ? ` (${r.opp} opponents)` : ''}.`, 'What\'s the best play?'];
      return { skill: r.pre ? 'preflop' : r.toCall ? 'odds' : 'aggression', diff: 1200, prompt, cards: { hole: r.hole, board: r.board }, choices, answer: Math.max(0, choices.indexOf(want)), explain: r.why, real: r };
    });
  }
  markReviewed(r) { r.reviewed = true; this.save(); }
  publicRating() { return this.s.rated >= 5 ? this.rating : 0; }
}

function shuffleChoices(q) {
  const order = shuffle(q.choices.map((_, i) => i));
  return Object.assign({}, q, { choices: order.map(i => q.choices[i]), answer: order.indexOf(q.answer) });
}

// ───────────────────────── poker words, in plain English ─────────────────────────
// [word, how it shows up in text (regex), plain meaning]
const GLOSSARY = [
  ['Button (BTN, D)', /\b(button|BTN)\b/i, 'The dealer seat, marked with a white D. It acts last after the flop, which makes it the best seat.'],
  ['Small blind (SB)', /\b(small blind|SB)\b/i, 'The seat left of the button. Pays a forced half-bet before the cards are dealt.'],
  ['Big blind (BB)', /\b(big blinds?|BB)\b/i, 'Two seats left of the button. Pays a forced full bet. Stacks are often counted in big blinds: "10 BB" = 10 of those bets.'],
  ['Ante', /\bantes?\b/i, 'A small amount EVERY player puts in before the cards. Some casinos use antes so every pot starts bigger.'],
  ['Straddle', /\bstraddle/i, 'An extra blind: the player after the big blind puts in double the big blind before seeing cards. Makes pots bigger.'],
  ['Under the gun (UTG)', /\b(under the gun|UTG)\b/i, 'First to act before the flop. Everyone acts after you, so it is the hardest seat: play only strong hands.'],
  ['Hijack (HJ) / Cutoff (CO)', /\b(hijack|HJ|cutoff|CO)\b/i, 'The two seats just before the button. Late seats, so you can play more hands.'],
  ['Position', /\bposition\b/i, 'Where you sit compared with the button. Acting later ("in position") means you see what others do first.'],
  ['Preflop', /\bpre-?flop\b/i, 'The first betting round, after you get your two cards and before any shared cards.'],
  ['Flop', /\bflop\b/i, 'The first three shared cards, dealt face up together.'],
  ['Turn', /\bturn\b/i, 'The fourth shared card.'],
  ['River', /\briver\b/i, 'The fifth and last shared card, followed by the last betting round.'],
  ['Board', /\bboard\b/i, 'The shared cards in the middle that everyone can use.'],
  ['Hole cards', /\bhole cards?\b/i, 'Your two private cards.'],
  ['Pot', /\bpot\b/i, 'All the chips bet so far in this hand. The winner takes it.'],
  ['Check', /\bcheck(s|ed)?\b/i, 'Pass without betting (only allowed when nobody has bet).'],
  ['Call', /\bcall(s|ed|ing)?\b/i, 'Match the current bet to stay in.'],
  ['Raise / Open-raise', /\b(open-?raise|raise)\b/i, 'Bet more than the current bet. An open-raise is the first raise of the hand.'],
  ['Fold', /\bfolds?\b/i, 'Give up your cards and anything you put in the pot.'],
  ['All-in / Shove', /\b(all-in|shove)\b/i, 'Bet every chip you have.'],
  ['Villain', /\bvillain\b/i, 'Poker slang for your opponent in the hand.'],
  ['Outs', /\bouts?\b/i, 'Cards still in the deck that would make your hand a winner.'],
  ['Draw', /\bdraws?\b/i, 'A hand that is not made yet but could be, like four cards to a flush.'],
  ['Gutshot / Open-ended', /\b(gutshot|open-ended|open-ender)\b/i, 'Straight draws. Open-ended: either end completes it (8 outs). Gutshot: one card in the middle (4 outs).'],
  ['Equity', /\bequity\b/i, 'Your chance of winning if all the cards were dealt out. 40% equity means you win 4 times in 10.'],
  ['Pot odds', /\bpot odds\b|\bthe price\b/i, 'What a call costs compared with what you can win. If you need more equity than you have, fold.'],
  ['The nuts', /\bnuts\b/i, 'The best possible hand on this board.'],
  ['Kicker', /\bkickers?\b/i, 'Your side card that breaks ties. AK beats AQ on an ace board because the king kicker is higher.'],
  ['Suited / Offsuit', /\b(suited|offsuit)\b|\b[2-9TJQKA]{2}[so]\b/i, 'Suited: both cards the same suit (written "s", like AKs). Offsuit: different suits ("o", like K9o).'],
  ['Pocket pair', /\bpocket|\bpair\b/i, 'Two hole cards of the same rank, like 7-7.'],
  ['Showdown', /\bshowdown\b/i, 'When the betting is over and the players left show their cards.'],
  ['Wet / Dry board', /\b(wet|dry)\b/i, 'Wet: cards that make lots of draws (same suits, close ranks). Dry: few draws (mixed suits, far apart).'],
  ['Rainbow', /\brainbow\b/i, 'A board with no two cards of the same suit.'],
  ['Bluff / Semi-bluff', /\b(semi-)?bluff/i, 'Betting a weak hand to make others fold. A semi-bluff is a bet with a draw that can still win if called.'],
  ['Value bet', /\bvalue\b/i, 'Betting a strong hand so a worse hand pays you.'],
  ['Tight / Loose', /\b(tight|loose)\b/i, 'Tight: plays few hands. Loose: plays many.'],
  ['Aggressive / Passive', /\b(aggressive|passive|aggression)\b/i, 'Aggressive: bets and raises. Passive: checks and calls.'],
  ['Stack', /\bstacks?\b/i, 'The chips a player has in front of them.'],
  ['Implied odds', /\bimplied odds\b/i, 'Extra chips you expect to win later if you hit your draw.'],
  ['ICM', /\bICM\b/i, 'Tournament maths: chips you lose cost you more prize money than chips you win add, so avoid risky all-ins.'],
  ['Tilt', /\btilt\b/i, 'Playing badly because you are upset, usually after losing.'],
  ['Bankroll', /\bbankroll\b/i, 'The money set aside just for poker. Pros never risk too much of it at once.'],
  ['Range', /\branges?\b/i, 'All the hands a player could have here, not just one.'],
  ['Combos', /\bcombos?\b/i, 'The number of ways to be dealt a hand. Any pair: 6 ways. AK: 16 ways (4 aces × 4 kings).'],
  ['EV (expected value)', /\bEV\b|\bexpected value\b/i, 'How much a play wins or loses on average if you made it many times.'],
  ['Running count', /\brunning count\b/i, 'Card counting: add 1 for each 2-6 you see, subtract 1 for each 10, J, Q, K or A.'],
  ['True count', /\btrue count\b/i, 'The running count divided by the decks left. A higher true count favours you, so bet more.'],
];
function glossaryFor(text, max = 2) {
  const t = Array.isArray(text) ? text.join(' ') : String(text), out = [];
  for (const g of GLOSSARY) { if (g[1].test(t)) out.push(g); if (out.length >= max) break; }
  return out;
}

// ───────────────────────── question → table ─────────────────────────
const SEAT_POS = ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']; // clockwise from the dealer
const NAMES = ['Rosa', 'Hank', 'Mei', 'Otto', 'Priya', 'Dex', 'Lou', 'Vera', 'Sam', 'Ivy'];
function sceneView(q, youName = 'You') {
  const sc = q.scene; if (!sc) return null;
  let h = 7; for (const ch of JSON.stringify(q.prompt)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = rng(h), cards = q.cards || {};
  const used = [...(cards.hole || []), ...(cards.villain || []), ...(cards.board || [])];
  const hole = cards.hole || deal(rand, 2, used); used.push(...hole);
  let board = cards.board || (sc.street ? deal(rand, sc.street, used) : []); used.push(...board);
  const pos = sc.pos || pick2(rand, SEAT_POS), dealer = (6 - SEAT_POS.indexOf(pos)) % 6;
  const posOf = i => SEAT_POS[(i - dealer + 6) % 6];
  const ORDER = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const bb = 20, stack = sc.stackBB ? sc.stackBB * bb : 2000;
  const names = shuffle(NAMES.slice(), rand);
  // who is still in: explicit list, everyone (folded-to-you preflop), or `opp` random opponents
  const others = [1, 2, 3, 4, 5];
  let live;
  if (sc.left) live = others.filter(i => sc.left.includes(posOf(i)));
  else if (sc.foldedToYou) live = others.filter(i => ORDER.indexOf(posOf(i)) > ORDER.indexOf(pos));
  else live = shuffle(others.slice(), rand).slice(0, sc.opp || 1).sort();
  const villainSeat = live[0];
  const seats = [0, 1, 2, 3, 4, 5].map(i => {
    const me = i === 0, p = posOf(i), inLive = me || live.includes(i);
    let bet = 0;
    if (!board.length) bet = p === 'SB' ? bb / 2 : p === 'BB' ? bb : 0;
    if (i === villainSeat && sc.bet) bet = sc.bet;
    if (me && sc.myBet) bet = sc.myBet;
    if (sc.bothAllIn && (me || i === villainSeat)) bet = stack;
    const chips = Math.max(0, stack - bet);
    const allIn = !!(sc.allIn && i === villainSeat) || !!(sc.bothAllIn && me);
    return {
      name: me ? youName : i === villainSeat && /villain/i.test(q.prompt.join(' ')) ? 'Villain' : names[i], chips: allIn ? 0 : chips, bet, isBot: !me, folded: !inLive, allIn, inHand: true,
      sittingOut: false, disconnected: false,
      hole: me ? hole : !inLive ? [] : i === villainSeat && cards.villain ? cards.villain : [null, null],
      last: !inLive ? { type: 'FOLD' } : null,
    };
  });
  const pot = (sc.pot || 0) + seats.reduce((a, s) => a + s.bet, 0);
  const street = ['preflop', , , 'flop', 'turn', 'river'][board.length] || 'preflop';
  return {
    handNo: 1, status: 'betting', street, board, dealer, sbSeat: (dealer + 1) % 6, bbSeat: (dealer + 2) % 6,
    toAct: 0, pot, collected: sc.pot || 0, currentBet: Math.max(0, ...seats.map(s => s.bet)), sb: bb / 2, bb,
    seats, you: 0, legal: null, log: [], result: null, positions: seats.map((_, i) => posOf(i)), showPos: !sc.hidePos,
  };
}
const pick2 = (rand, a) => a[Math.floor(rand() * a.length)];
module.exports = { LABELS, CATS, division, decisionLabel, MAX_LEVEL, signed, TABLE_WEIGHT, GLOSSARY, glossaryFor, sceneView, glicko, LEVELS, RD_START, PROVISIONAL_RD, Academy, UNITS, LESSONS, LESSON, SKILLS, GEN, STATIC, ratingTitle, rng, TITLES };
