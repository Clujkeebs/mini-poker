'use strict';
const { equity, evaluate, fullDeck, sameCard } = require('./cards');
const { MAX_SEATS } = require('./engine');

// Each personality: preflop hand-strength thresholds (Chen points) + postflop tendencies.
//  play: limp/call a single bet · open: raise when first in · call3: call a raise · threeBet: re-raise
//  stick: how far below pot odds it will still call (1 = exact pot odds, lower = stickier)
//  aggro: chance to bet/raise strong hands · bluff: chance to bluff when checked to
const PERSONALITIES = {
  rock:    { label: 'Tight',  play: 7,   open: 7.5, call3: 7.5,   threeBet: 11.5, stick: 1.25, aggro: 0.55, bluff: 0.06, cbet: 0.55 },
  shark:   { label: 'TAG',    play: 6,   open: 6.5, call3: 6.5,   threeBet: 10.5, stick: 1.15, aggro: 0.75, bluff: 0.14, cbet: 0.7 },
  pro:     { label: 'Pro',    play: 5.5, open: 6,   call3: 6, threeBet: 10,   stick: 1.1,  aggro: 0.7,  bluff: 0.18, cbet: 0.65 },
  station: { label: 'Loose',  play: 3,   open: 10,  call3: 4,   threeBet: 13,   stick: 0.8,  aggro: 0.3,  bluff: 0.04, cbet: 0.3 },
  nit:     { label: 'Nit',    play: 8.5, open: 9,   call3: 9.5, threeBet: 13,   stick: 1.35, aggro: 0.5,  bluff: 0.02, cbet: 0.4 },
  bluffer: { label: 'Bluffer', play: 5,  open: 5.5, call3: 6.5, threeBet: 9,    stick: 1.05, aggro: 0.85, bluff: 0.45, cbet: 0.9 },
  whale:   { label: 'Whale',  play: 3,   open: 6,   call3: 3.5, threeBet: 9,    stick: 0.7,  aggro: 0.6,  bluff: 0.15, cbet: 0.5 },
  maniac:  { label: 'Maniac', play: 4,   open: 5,   call3: 5, threeBet: 7.5,  stick: 0.92, aggro: 0.9,  bluff: 0.32, cbet: 0.85 },
};

const BOT_NAMES = [
  ['Dmitri', 'rock'], ['Grandpa Joe', 'rock'], ['Hank', 'rock'], ['Mildred', 'rock'], ['Arthur', 'rock'],
  ['Gus', 'rock'], ['Eleanor', 'rock'], ['Walter', 'rock'], ['Prudence', 'rock'], ['Bernard', 'rock'],
  ['Agnes', 'rock'], ['Clyde', 'rock'], ['Doris', 'rock'], ['Stanley', 'rock'], ['Rosa', 'shark'],
  ['Marla', 'shark'], ['Zara', 'shark'], ['Viktor', 'shark'], ['Selena', 'shark'], ['Dante', 'shark'],
  ['Mako', 'shark'], ['Ingrid', 'shark'], ['Rafael', 'shark'], ['Nadia', 'shark'], ['Cobra', 'shark'],
  ['Jax', 'shark'], ['Ruby Rae', 'shark'], ['Silas', 'shark'], ['Kenji', 'pro'], ['Ivy', 'pro'],
  ['The Professor', 'pro'], ['Mei Lin', 'pro'], ['Theo', 'pro'], ['Anika', 'pro'], ['Doc Holiday', 'pro'],
  ['Priya', 'pro'], ['Lars', 'pro'], ['Camille', 'pro'], ['Omar', 'pro'], ['Yuki', 'pro'],
  ['Beatrix', 'pro'], ['Sol', 'pro'], ['Lucky Lou', 'station'], ['Sasha', 'station'], ['Monty', 'station'],
  ['Barb', 'station'], ['Earl', 'station'], ['Tammy', 'station'], ['Dwayne', 'station'], ['Cookie', 'station'],
  ['Benny', 'station'], ['Lulu', 'station'], ['Rusty', 'station'], ['Patsy', 'station'], ['Skip', 'station'],
  ['Gloria', 'station'], ['Vinnie', 'maniac'], ['Big Tex', 'maniac'], ['Nikki', 'maniac'], ['Rocco', 'maniac'],
  ['Blaze', 'maniac'], ['Moxie', 'maniac'], ['Tank', 'maniac'], ['Jolene', 'maniac'], ['Ziggy', 'maniac'],
  ['Diesel', 'maniac'], ['Roxy', 'maniac'], ['Maverick', 'maniac'], ['Spike', 'maniac'], ['Kat', 'maniac'],
  ['Ebenezer', 'nit'], ['Mabel', 'nit'], ['Herbert', 'nit'], ['Ursula', 'nit'], ['Norman', 'nit'],
  ['Edna', 'nit'], ['Percy', 'nit'], ['Gertrude', 'nit'], ['Bartholomew', 'nit'], ['Winifred', 'nit'],
  ['Slick Rick', 'bluffer'], ['Poker Face', 'bluffer'], ['Felix', 'bluffer'], ['Coco', 'bluffer'], ['Snake Eyes', 'bluffer'],
  ['Velvet', 'bluffer'], ['Mirage', 'bluffer'], ['Bandit', 'bluffer'], ['Houdini', 'bluffer'], ['Smokey', 'bluffer'],
  ['Sir Reginald', 'whale'], ['Duchess', 'whale'], ['Baron Von K', 'whale'], ['Goldie', 'whale'], ['Mr. Moneybags', 'whale'],
  ['Countess', 'whale'], ['Tycoon Ted', 'whale'], ['Diamond Di', 'whale'], ['Lady Luck', 'whale'], ['Big Daddy D', 'whale'],
  // more regulars
  ['Opal', 'rock'], ['Murray', 'rock'], ['Hazel', 'rock'], ['Cornelius', 'rock'], ['Irma', 'rock'],
  ['Floyd', 'rock'], ['Beverly', 'rock'], ['Otis', 'rock'], ['Lorraine', 'rock'], ['Chester', 'rock'],
  ['Wanda', 'rock'], ['Harold', 'rock'], ['Neville', 'shark'], ['Tasha', 'shark'], ['Orion', 'shark'],
  ['Freya', 'shark'], ['Kaito', 'shark'], ['Lena', 'shark'], ['Rook', 'shark'], ['Esme', 'shark'],
  ['Barracuda', 'shark'], ['Juno', 'shark'], ['Malik', 'shark'], ['Sloane', 'shark'], ['Hiro', 'pro'],
  ['Astrid', 'pro'], ['Mateo', 'pro'], ['Noor', 'pro'], ['Quinn', 'pro'], ['Dr. Ellis', 'pro'],
  ['Farah', 'pro'], ['Bjorn', 'pro'], ['Leona', 'pro'], ['Tobias', 'pro'], ['Zainab', 'pro'],
  ['Pierre', 'pro'], ['Cal', 'station'], ['Darlene', 'station'], ['Bubba', 'station'], ['Trixie', 'station'],
  ['Woody', 'station'], ['Peaches', 'station'], ['Hector', 'station'], ['Dolly', 'station'], ['Junior', 'station'],
  ['Brenda', 'station'], ['Sully', 'station'], ['Candy', 'station'], ['Mo', 'station'], ['Lefty', 'station'],
  ['Ricochet', 'maniac'], ['Turbo', 'maniac'], ['Pixie', 'maniac'], ['Brutus', 'maniac'], ['Frankie', 'maniac'],
  ['Jinx', 'maniac'], ['Bronco', 'maniac'], ['Sparky', 'maniac'], ['Lola', 'maniac'], ['Havoc', 'maniac'],
  ['Wild Bill', 'maniac'], ['Raven', 'maniac'], ['Mortimer', 'nit'], ['Ethel', 'nit'], ['Cuthbert', 'nit'],
  ['Phyllis', 'nit'], ['Ambrose', 'nit'], ['Muriel', 'nit'], ['Thaddeus', 'nit'], ['Dorothea', 'nit'],
  ['Wilbur', 'nit'], ['Constance', 'nit'], ['Shady Sam', 'bluffer'], ['Trickster', 'bluffer'], ['Ace High', 'bluffer'],
  ['Foxy', 'bluffer'], ['Phantom', 'bluffer'], ['Chance', 'bluffer'], ['Dodger', 'bluffer'], ['Echo', 'bluffer'],
  ['Wink', 'bluffer'], ['Rascal', 'bluffer'], ['Lady Grey', 'whale'], ['Count Orlo', 'whale'], ['Marquis', 'whale'],
  ['Oilman Otto', 'whale'], ['Heiress Ava', 'whale'], ['Sultan Sami', 'whale'], ['Old Money', 'whale'], ['Mr. Platinum', 'whale'],
  ['Lord Ashby', 'whale'], ['Rich Rita', 'whale'], ['Sheikh Kade', 'whale'], ['Admiral Bly', 'whale'], ['Pearl', 'rock'],
  ['Stellan', 'shark'], ['Gemma', 'pro'], ['Boone', 'station'], ['Zed', 'maniac'], ['Hush', 'bluffer'],
];

// Special guests: joke versions of famous people, with obviously made-up pun names.
// Kept friendly: poker jokes only, nothing mean about anyone. Knock one out to collect them.
const GUESTS = [
  { name: '★ Taylor Shift', style: 'shark', title: 'pop superstar', line: 'I knew you were trouble when you raised.' },
  { name: '★ Elon Muskrat', style: 'whale', title: 'rocket tycoon', line: 'Taking this pot to Mars.' },
  { name: '★ The Pebble', style: 'maniac', title: 'action movie star', line: 'Can you smell what the dealer is cooking?' },
  { name: '★ Snoop Doggo', style: 'station', title: 'rap legend', line: "Fo' shizzle, I'm all in." },
  { name: '★ Keanu Leaves', style: 'pro', title: 'action hero', line: 'Whoa. Full house.' },
  { name: '★ Kim Cardashian', style: 'whale', title: 'reality TV star', line: 'Is this table on camera?' },
  { name: '★ LeBron Jamz', style: 'shark', title: 'basketball king', line: 'Taking my talents to the river.' },
  { name: '★ Oprah Windfree', style: 'whale', title: 'talk show queen', line: 'You get a chip! YOU get a chip!' },
  { name: '★ Morgan Freechips', style: 'rock', title: 'famous narrator', line: 'Little did he know, he was already beat.' },
  { name: '★ Guy Fiery', style: 'maniac', title: 'flame-grilled chef', line: 'Welcome to Chipstown, baby!' },
  { name: '★ The Chipinator', style: 'rock', title: 'robot from the future', line: "I'll be back. With a rebuy." },
  { name: '★ Lady Gaggle', style: 'bluffer', title: 'pop icon', line: 'Rah rah, raise-a-raise!' },
  { name: '★ Mr. Beastly', style: 'maniac', title: 'mega YouTuber', line: 'Last one to fold wins a private island!' },
  { name: '★ Leo Messy', style: 'pro', title: 'soccer legend', line: 'Goooool! The pot is mine.' },
  { name: '★ Billie Eyelash', style: 'bluffer', title: 'chart-topping singer', line: "Duh. I'm the bad guy." },
  { name: '★ Bill Gains', style: 'nit', title: 'software billionaire', line: 'Have you tried folding and rebooting?' },
  { name: '★ Albert Wonstein', style: 'pro', title: 'genius scientist', line: 'Poker is all relative.' },
  { name: '★ Ed Sheerluck', style: 'station', title: 'singer-songwriter', line: "I'm in love with the shape of your stack." },
  { name: '★ Dolly Parted', style: 'rock', title: 'country music queen', line: "Workin' nine to five, folding till dawn." },
  { name: '★ Serena Wins', style: 'shark', title: 'tennis champion', line: 'Game, set, pot.' },
  { name: '★ Theo Johnson', style: 'whale', title: 'mystery high roller', line: 'Nobody knows where my money comes from. Raise.' },
  { name: "★ Doc Hold'emday", style: 'shark', title: 'Old West gambler', line: "Deal 'em, partner. I've got a stagecoach to catch." },
];
const GUEST_CHANCE = 0.05;
const isGuest = name => typeof name === 'string' && name.startsWith('★ ');


// guests: when true, a special guest may sit in (at most one at a table)
// names: a casino's own 100 regulars (see venuenames.js); otherwise the general bot names
function pickBots(n, exclude = [], { guests = false, names = null } = {}) {
  const pool = (names ? names.map(nm => [nm, 'pro']) : BOT_NAMES).filter(([nm]) => !exclude.includes(nm));
  const out = [];
  let guestHere = exclude.some(isGuest);
  while (out.length < n) {
    if (guests && !guestHere && Math.random() < GUEST_CHANCE) {
      const free = GUESTS.filter(g => !exclude.includes(g.name));
      if (free.length) { const g = free[Math.floor(Math.random() * free.length)]; out.push({ name: g.name, style: g.style, guest: g }); guestHere = true; continue; }
    }
    if (!pool.length) break;
    const [name, style] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    out.push({ name, style });
  }
  return out;
}

// Chen formula: classic preflop hand strength (AA = 20, 72o ≈ -1).
function chen(hole) {
  const [a, b] = hole[0].r >= hole[1].r ? hole : [hole[1], hole[0]];
  const pts = r => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  if (a.r === b.r) return Math.max(5, pts(a.r) * 2);
  let s = pts(a.r);
  if (a.s === b.s) s += 2;
  const gap = a.r - b.r - 1;
  s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && a.r < 12) s += 1;
  return Math.ceil(s);
}

// Equity vs. opponents whose hands are filtered toward made hands/draws
// (a player who bets usually has *something*). bias 0..1 = how strongly.
function rangeEquity(hole, board, nOpp, bias, iters = 450) {
  const known = [...hole, ...board];
  const deck = fullDeck().filter(c => !known.some(k => sameCard(k, c)));
  let wins = 0;
  const need = 5 - board.length;
  for (let it = 0; it < iters; it++) {
    const d = deck.slice();
    const take = () => d.splice(Math.floor(Math.random() * d.length), 1)[0];
    const opps = [];
    for (let o = 0; o < nOpp; o++) {
      let h = [take(), take()];
      for (let tries = 0; tries < 3 && board.length >= 3 && Math.random() < bias; tries++) {
        const ev = evaluate([...h, ...board]);
        const suits = [...h, ...board].reduce((m, c) => (m[c.s] = (m[c.s] || 0) + 1, m), {});
        const draw = Object.values(suits).some(n => n === 4);
        if (ev.cat >= 1 || draw || h[0].r >= 13 && h[1].r >= 12) break;
        d.push(...h); h = [take(), take()];
      }
      opps.push(h);
    }
    const full = board.slice();
    for (let i = 0; i < need; i++) full.push(take());
    const mine = evaluate([...hole, ...full]).score;
    let best = 0, ties = 0;
    for (const h of opps) { const sc = evaluate([...h, ...full]).score; if (sc > best) best = sc; }
    if (mine > best) wins++; else if (mine === best) { for (const h of opps) if (evaluate([...h, ...full]).score === best) ties++; wins += 1 / (ties + 1); }
  }
  return wins / iters;
}

const quirks = new Map();
function personalityFor(style, name) {
  const base = PERSONALITIES[style] || PERSONALITIES.pro;
  if (!name) return base;
  const key = style + '|' + name;
  if (!quirks.has(key)) {
    let h = 0; for (const c of name) h = (h * 131 + c.charCodeAt(0)) >>> 0;
    const j = k => 1 + (((h >>> k) % 1000) / 1000 - 0.5) * 0.3; // ±15%
    quirks.set(key, Object.assign({}, base, {
      play: base.play * j(1), open: base.open * j(3), call3: base.call3 * j(5), threeBet: base.threeBet * j(7),
      stick: base.stick * j(9), aggro: Math.min(0.97, base.aggro * j(11)), bluff: Math.min(0.6, base.bluff * j(13)), cbet: Math.min(0.97, base.cbet * j(15)),
    }));
  }
  return quirks.get(key);
}

// Where you sit relative to the button: 'late' (button, cutoff), 'middle', 'early' (first to act
// after the blinds), or 'blinds'. Preflop, a player in late position can open a wider range.
function positionOf(view) {
  const me = view.you;
  if (me === view.bbSeat || (me === view.sbSeat && me !== view.dealer)) return 'blinds';
  const order = [];                       // seats still in the hand, clockwise from the button
  for (let k = 1; k <= MAX_SEATS; k++) { const i = (view.dealer + k) % MAX_SEATS; if (view.seats[i] && view.seats[i].inHand) order.push(i); }
  const fromButton = order.length - 1 - order.indexOf(me);   // button = 0, cutoff = 1, ...
  if (fromButton <= 1) return 'late';
  if (fromButton >= order.length - 3) return 'early';
  return 'middle';
}
const POSITION_BONUS = { late: 0.6, middle: 0, early: -0.8, blinds: 0 };

function decide(view, style = 'pro') {
  const me0 = view.seats[view.you];
  const P = personalityFor(style, me0 && me0.name);
  const me = view.seats[view.you];
  const L = view.legal;
  const bb = view.bb;
  const pot = view.pot;
  const toCall = L.toCall;
  const stack = me.chips + me.bet;
  const r = Math.random();
  const others = view.seats.filter((s, i) => s && i !== view.you && s.inHand && !s.folded);
  const opponents = others.length;
  const raisesNow = others.filter(s => s.last && /RAISE|BET|ALL IN/.test(s.last.type)).length;

  const raiseTo = target => {
    let amt = Math.round(target / bb) * bb;
    amt = Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, amt));
    if (amt >= L.maxRaiseTo * 0.8) return { type: 'allin' };
    return { type: 'raise', amount: amt };
  };
  const potBet = frac => raiseTo(view.currentBet + (pot + toCall) * frac);
  const checkOr = a => (L.canCheck ? { type: 'check' } : a);

  // ── preflop ─────────────────────────────────────────────
  if (view.board.length === 0) {
    let h = chen(me.hole) + (Math.random() - 0.5) * 1.2; // a little unpredictability
    if (!view.currentBet || view.currentBet <= bb) h += POSITION_BONUS[positionOf(view)]; // open/limp wider on the button
    const facingRaise = view.currentBet > bb;
    const inBB = view.you === view.bbSeat;
    const shortStack = stack < bb * 15;
    // big blind gets a discount to defend, big all-ins need a premium
    if (inBB && toCall <= bb * 3) h += 1.5;
    const jam = toCall > stack * 0.35;
    if (jam) h -= 2.5 - (shortStack ? 1.5 : 0);
    if (!facingRaise) {
      if (L.canRaise && h >= P.open && r < 0.85) return shortStack && h >= P.open + 2 ? { type: 'allin' } : raiseTo(bb * (2.5 + Math.random()) + bb * 0.5 * (others.filter(s => s.bet > 0 && s.bet === bb).length));
      if (L.canCheck) return { type: 'check' };
      if (h >= P.play) return { type: 'call' };
      if (r < P.bluff * 0.25 && L.canRaise) return raiseTo(bb * 3);
      return { type: 'fold' };
    }
    // facing a raise
    if (L.canRaise && h >= P.threeBet) return shortStack || raisesNow >= 2 ? { type: 'allin' } : raiseTo(view.currentBet * (2.8 + Math.random() * 0.6));
    if (L.canRaise && r < P.bluff * 0.3 && h >= P.call3 - 1 && !jam) return raiseTo(view.currentBet * 3);
    if (h >= P.call3 + (raisesNow >= 2 ? 1.5 : 0)) return checkOr({ type: 'call' });
    return checkOr({ type: 'fold' });
  }

  // ── postflop ────────────────────────────────────────────
  const sizeEarly = L.toCall / Math.max(1, pot - L.toCall);
  const eq = L.toCall > 0
    ? rangeEquity(me.hole, view.board, Math.max(1, opponents), Math.min(0.92, 0.45 + sizeEarly * 0.45 + raisesNow * 0.1))
    : equity([me.hole, ...new Array(Math.max(1, opponents)).fill(null)], view.board, 400)[0];
  const fair = 1 / (opponents + 1);
  const rel = eq / fair;                 // >1 means ahead of a random field
  const potOdds = toCall / (pot + toCall || 1);
  const sizeFrac = toCall / Math.max(1, pot - toCall); // bet size as fraction of the pot
  const river = view.board.length === 5;

  if (L.canCheck) {
    // checked to us: value bet, semi-bluff, c-bet or bluff
    if (L.canRaise) {
      if (rel > 1.9 || eq > 0.75) return r < P.aggro ? potBet(0.55 + Math.random() * 0.4) : { type: 'check' };
      if (rel > 1.3 && r < P.aggro * 0.8) return potBet(0.4 + Math.random() * 0.3);
      if (!river && rel > 0.9 && r < P.cbet * 0.45) return potBet(0.35 + Math.random() * 0.25); // draws / c-bets
      if (r < P.bluff * (opponents === 1 ? 1.4 : 0.7)) return potBet(0.45 + Math.random() * 0.35);
    }
    return { type: 'check' };
  }

  // facing a bet: strong hands raise, the rest calls when the price is right
  if (L.canRaise && (rel > 2.2 || eq > 0.8) && r < P.aggro) return eq > 0.9 || stack < pot ? { type: 'allin' } : potBet(0.7 + Math.random() * 0.5);
  if (L.canRaise && rel > 1.5 && raisesNow < 2 && r < P.aggro * 0.35) return potBet(0.6 + Math.random() * 0.3);
  // pot-odds based call, scaled by how sticky this player is; small bets get looked up more
  const need = potOdds * P.stick * (sizeFrac < 0.4 ? 0.8 : sizeFrac > 1 ? 1.15 : 1) * (river ? 1.05 : 1);
  if (eq >= need) return { type: 'call' };
  // occasional hero calls / floats so bluffs don't always work
  if (!river && sizeFrac <= 0.6 && r < Math.max(0.03, (1.2 - P.stick) * 0.3)) return { type: 'call' };
  if (L.canRaise && !river && raisesNow === 1 && r < P.bluff * 0.25) return potBet(0.8);
  return { type: 'fold' };
}

function thinkTime(view) {
  const base = 700 + Math.random() * 1300;
  return view.legal && view.legal.toCall > view.pot * 0.5 ? base + 900 : base;
}

module.exports = { decide, pickBots, thinkTime, PERSONALITIES, chen, BOT_NAMES, GUESTS, isGuest, positionOf };
