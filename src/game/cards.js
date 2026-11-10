'use strict';
// Card: { r: 2..14, s: 0..3 }  suits: 0 ♠ 1 ♥ 2 ♦ 3 ♣
const SUIT_CHARS = ['♠', '♥', '♦', '♣'];
const RANK_CHARS = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const RANK_NAMES = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
const RANK_PLURAL = { 2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights', 9: 'Nines', 10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' };
const CATEGORY = ['High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush'];

function fullDeck() {
  const d = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
  return d;
}

function shuffle(arr, rand = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function cardStr(c) { return RANK_CHARS[c.r] + SUIT_CHARS[c.s]; }

function straightHigh(mask) {
  for (let h = 14; h >= 5; h--) {
    const need = 0b11111 << (h - 4);
    if ((mask & need) === need) return h;
  }
  return 0;
}

function pack(cat, ranks) {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (ranks[i] || 0);
  return v;
}

// Evaluate best 5-card hand out of 5..7 cards. Returns { score, cat, ranks }.
function evaluate(cards) {
  const counts = new Array(15).fill(0);
  const suitRanks = [[], [], [], []];
  let mask = 0;
  for (const c of cards) {
    counts[c.r]++;
    suitRanks[c.s].push(c.r);
    mask |= 1 << c.r;
  }
  if (mask & (1 << 14)) mask |= 2;

  let flushRanks = null;
  for (let s = 0; s < 4; s++) {
    if (suitRanks[s].length >= 5) {
      let fm = 0;
      for (const r of suitRanks[s]) fm |= 1 << r;
      if (fm & (1 << 14)) fm |= 2;
      const sh = straightHigh(fm);
      if (sh) return { cat: 8, ranks: [sh], score: pack(8, [sh]) };
      flushRanks = suitRanks[s].slice().sort((a, b) => b - a).slice(0, 5);
    }
  }

  const quads = [], trips = [], pairs = [], singles = [];
  for (let r = 14; r >= 2; r--) {
    const n = counts[r];
    if (n === 4) quads.push(r);
    else if (n === 3) trips.push(r);
    else if (n === 2) pairs.push(r);
    else if (n === 1) singles.push(r);
  }

  if (quads.length) {
    const q = quads[0];
    let k = 0;
    for (let r = 14; r >= 2; r--) if (r !== q && counts[r]) { k = r; break; }
    return { cat: 7, ranks: [q, k], score: pack(7, [q, k]) };
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0];
    const p = Math.max(trips[1] || 0, pairs[0] || 0);
    return { cat: 6, ranks: [t, p], score: pack(6, [t, p]) };
  }
  if (flushRanks) return { cat: 5, ranks: flushRanks, score: pack(5, flushRanks) };
  const sh = straightHigh(mask);
  if (sh) return { cat: 4, ranks: [sh], score: pack(4, [sh]) };
  if (trips.length) {
    const t = trips[0];
    const ks = [];
    for (let r = 14; r >= 2 && ks.length < 2; r--) if (r !== t && counts[r]) ks.push(r);
    const ranks = [t, ...ks];
    return { cat: 3, ranks, score: pack(3, ranks) };
  }
  if (pairs.length >= 2) {
    const [a, b] = pairs;
    let k = 0;
    for (let r = 14; r >= 2; r--) if (r !== a && r !== b && counts[r]) { k = r; break; }
    const ranks = [a, b, k];
    return { cat: 2, ranks, score: pack(2, ranks) };
  }
  if (pairs.length === 1) {
    const p = pairs[0];
    const ks = [];
    for (let r = 14; r >= 2 && ks.length < 3; r--) if (r !== p && counts[r]) ks.push(r);
    const ranks = [p, ...ks];
    return { cat: 1, ranks, score: pack(1, ranks) };
  }
  const ranks = singles.slice(0, 5);
  return { cat: 0, ranks, score: pack(0, ranks) };
}

function handName(ev) {
  const r = ev.ranks;
  switch (ev.cat) {
    case 8: return r[0] === 14 ? 'Royal Flush' : `Straight Flush, ${RANK_NAMES[r[0]]} high`;
    case 7: return `Four ${RANK_PLURAL[r[0]]}`;
    case 6: return `Full House, ${RANK_PLURAL[r[0]]} full of ${RANK_PLURAL[r[1]]}`;
    case 5: return `Flush, ${RANK_NAMES[r[0]]} high`;
    case 4: return `Straight, ${RANK_NAMES[r[0]]} high`;
    case 3: return `Three ${RANK_PLURAL[r[0]]}`;
    case 2: return `Two Pair, ${RANK_PLURAL[r[0]]} & ${RANK_PLURAL[r[1]]}`;
    case 1: return `Pair of ${RANK_PLURAL[r[0]]}`;
    default: return `${RANK_NAMES[r[0]]} High`;
  }
}

function combos5(cards) {
  const out = [];
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) out.push([cards[a], cards[b], cards[c], cards[d], cards[e]]);
  return out;
}

// Returns the exact 5 cards making the best hand (for highlighting).
function bestFive(cards) {
  if (cards.length <= 5) return cards.slice();
  const target = evaluate(cards).score;
  for (const combo of combos5(cards)) if (evaluate(combo).score === target) return combo;
  return cards.slice(0, 5);
}

function preflopName(hole) {
  const [a, b] = hole[0].r >= hole[1].r ? hole : [hole[1], hole[0]];
  if (a.r === b.r) return `Pocket ${RANK_PLURAL[a.r]}`;
  return `${RANK_CHARS[a.r]}-${RANK_CHARS[b.r]} ${a.s === b.s ? 'suited' : 'offsuit'}`;
}

const sameCard = (x, y) => x.r === y.r && x.s === y.s;

// Monte Carlo equity: hands = array of known hole arrays (null = random), board = known board.
function equity(hands, board, iterations = 600, rand = Math.random) {
  const known = [...board];
  hands.forEach(h => h && known.push(...h));
  const deck = fullDeck().filter(c => !known.some(k => sameCard(k, c)));
  const wins = new Array(hands.length).fill(0);
  const need = 5 - board.length;
  const randomCount = hands.filter(h => !h).length * 2;
  // Exact enumeration on the river/turn when all hands are known and few cards remain
  if (randomCount === 0 && need <= 1) {
    const runouts = need === 0 ? [[]] : deck.map(c => [c]);
    for (const extra of runouts) tally(hands, [...board, ...extra], wins);
    return wins.map(w => w / runouts.length);
  }
  const d = deck.slice();
  for (let it = 0; it < iterations; it++) {
    // partial Fisher-Yates for the cards we need
    const take = need + randomCount;
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(rand() * (d.length - i));
      const t = d[i]; d[i] = d[j]; d[j] = t;
    }
    let idx = 0;
    const full = board.slice();
    for (let i = 0; i < need; i++) full.push(d[idx++]);
    const hs = hands.map(h => h || [d[idx++], d[idx++]]);
    tally(hs, full, wins);
  }
  return wins.map(w => w / iterations);
}

function tally(hands, board, wins) {
  let best = -1, winners = [];
  for (let i = 0; i < hands.length; i++) {
    const s = evaluate([...hands[i], ...board]).score;
    if (s > best) { best = s; winners = [i]; } else if (s === best) winners.push(i);
  }
  for (const w of winners) wins[w] += 1 / winners.length;
}

module.exports = { SUIT_CHARS, RANK_CHARS, CATEGORY, fullDeck, shuffle, cardStr, evaluate, handName, bestFive, preflopName, equity, sameCard };
