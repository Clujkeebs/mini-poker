'use strict';
// The table coach: built in, runs on your computer, no AI service.
// It reads the hand the way a good player would (hand strength, seat, the price
// to call, what you can still hit) and says what to do and WHY, in words that
// match your skill level. It also notices your own leaks and calls them out.

const { equity, evaluate, handName, preflopName, CATEGORY } = require('./game/cards');
const { chen } = require('./game/bot');

const fmt = n => Math.round(n).toLocaleString('en-US');
const pct = x => `${Math.round(x * 100)}%`;
// hand categories from evaluate().cat (CATEGORY in cards.js is just the list of names)
const CAT = { PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4, FLUSH: 5, FULL_HOUSE: 6 };
const OPEN_T = { UTG: 8, HJ: 7, CO: 6, BTN: 4, SB: 5, BB: 5 };
const SEAT_WORDS = {
  UTG: 'first to act (the hardest seat: everyone acts after you)',
  HJ: 'a middle seat',
  CO: 'the cutoff (second-best seat)',
  BTN: 'the button (best seat: you act last after the flop)',
  SB: 'the small blind (you act first after the flop)',
  BB: 'the big blind (you already paid a full bet)',
};

// Skill level from your Academy rating (starts at 800)
function levelOf(rating) {
  if (rating == null) return 'new';
  return rating < 1000 ? 'new' : rating < 1400 ? 'learning' : rating < 1800 ? 'solid' : 'sharp';
}
const LEVEL_NAME = { new: 'Beginner', learning: 'Learning', solid: 'Solid', sharp: 'Sharp' };

function positionOf(v) {
  const seats = v.seats.map((s, i) => (s && s.inHand ? i : -1)).filter(i => i >= 0);
  const n = seats.length, k = (seats.indexOf(v.you) - seats.indexOf(v.dealer) + n) % n;
  if (n <= 3) return k === 0 ? 'BTN' : k === 1 ? 'SB' : 'BB';
  return k === 0 ? 'BTN' : k === 1 ? 'SB' : k === 2 ? 'BB' : k === n - 1 ? 'CO' : k === n - 2 ? 'HJ' : 'UTG';
}

// What you can still hit: flush and straight draws, counted as "outs"
function draws(hole, board) {
  if (board.length < 3 || board.length >= 5) return { outs: 0, names: [] };
  const all = [...hole, ...board], names = [];
  let outs = 0;
  const bySuit = {};
  for (const c of all) bySuit[c.s] = (bySuit[c.s] || 0) + 1;
  const flushSuit = Object.keys(bySuit).find(s => bySuit[s] === 4);
  if (flushSuit != null && hole.some(c => String(c.s) === flushSuit)) { outs += 9; names.push('flush draw'); }
  const ranks = new Set(all.map(c => c.r));
  if (ranks.has(14)) ranks.add(1);
  let open = false, gut = false;
  for (let lo = 1; lo <= 10; lo++) {
    const have = [0, 1, 2, 3, 4].filter(d => ranks.has(lo + d)).length;
    if (have !== 4) continue;
    const miss = [0, 1, 2, 3, 4].find(d => !ranks.has(lo + d));
    if (miss === 0 || miss === 4) open = true; else gut = true;
  }
  // already a straight? then it is not a draw
  const made = evaluate(all).cat;
  if (made >= CAT.STRAIGHT) return { outs: 0, names: [] };
  if (open) { outs += flushSuit ? 6 : 8; names.push('open-ended straight draw'); }
  else if (gut) { outs += flushSuit ? 3 : 4; names.push('gutshot straight draw'); }
  return { outs, names };
}

// What on the board could beat a made hand: a possible flush, straight or full house you don't have.
// Returns plain-English warnings (empty when the board is safe or you already beat those hands).
function boardDangers(hole, board) {
  if (board.length < 3) return [];
  const made = evaluate([...hole, ...board]).cat, out = [];
  const suits = {}; for (const c of board) suits[c.s] = (suits[c.s] || 0) + 1;
  const flushy = Math.max(...Object.values(suits));
  if (flushy >= 3 && made < CAT.FLUSH) out.push(flushy >= 4 ? 'Four cards of one suit are on the board: anyone with one more of that suit has a flush.' : 'Three cards of one suit are on the board: a flush is possible.');
  const r = new Set(board.map(c => c.r)); if (r.has(14)) r.add(1);
  let straighty = 0; for (let lo = 1; lo <= 10; lo++) straighty = Math.max(straighty, [0, 1, 2, 3, 4].filter(d => r.has(lo + d)).length);
  if (straighty >= 3 && made < CAT.STRAIGHT) out.push(straighty >= 4 ? 'Four cards in a row on the board: one card makes a straight for anybody.' : 'Three cards close in rank on the board: a straight is possible.');
  const paired = board.length - new Set(board.map(c => c.r)).size > 0;
  if (paired && made >= CAT.TRIPS && made < CAT.FULL_HOUSE) out.push('The board is paired: a full house is possible.');
  return out;
}

// The main call: what should you do, and why. Returns null when it is not your turn.
function advise(v, opts = {}) {
  const L = v && v.legal, me = v && v.you >= 0 ? v.seats[v.you] : null;
  if (!L || !me || !me.hole || !me.hole[0]) return null;
  const level = opts.level || 'new', beginner = level === 'new' || level === 'learning';
  const hole = me.hole, board = v.board, bb = v.bb || 1;
  const opp = v.seats.filter((s, i) => s && i !== v.you && s.inHand && !s.folded).length;
  const pos = positionOf(v);
  const toCall = L.toCall, pot = v.pot, stackBB = (L.chips + L.bet) / bb;
  const need = toCall > 0 ? toCall / (pot + toCall) : 0;
  const why = [], terms = [];
  let move, size = 0, concept = '', tip = '';

  const raiseTo = x => Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, Math.round(x / bb) * bb || x));
  const label = () => (move === 'fold' ? 'Fold' : move === 'check' ? 'Check' : move === 'call' ? `Call ${fmt(toCall)}` : move === 'allin' ? 'All-in' : `${L.currentBet > 0 ? 'Raise to' : 'Bet'} ${fmt(size)}`);

  if (board.length === 0) {
    // ── before the flop: hand strength vs. your seat ──
    const c = chen(hole), name = preflopName(hole);
    const raised = L.currentBet > bb;
    const thr = OPEN_T[pos] + (opp >= 6 && pos === 'UTG' ? 1 : 0);
    const tier = c >= 12 ? 'premium' : c >= 9 ? 'strong' : c >= thr ? 'playable' : c >= thr - 2 ? 'marginal' : 'weak';
    why.push(`${name} is a ${tier} starting hand (score ${c}/20).`);
    if (beginner) why.push(`You're in ${SEAT_WORDS[pos]}.`);
    if (stackBB <= 12 && c >= Math.max(7, thr - 1) && L.canRaise) {
      move = 'allin'; concept = 'Short stack';
      why.push(`You only have ${Math.round(stackBB)} big blinds. With a short stack, going all-in beats small raises: it makes others fold or pay to see.`);
      tip = 'Under ~12 big blinds, play "push or fold": all-in with good hands, fold the rest.';
    } else if (!raised) {
      if (c >= thr && L.canRaise) {
        const limpers = v.seats.filter((s, i) => s && i !== v.you && s.inHand && !s.folded && s.bet === bb).length - (pos === 'BB' ? 0 : 1);
        size = raiseTo(bb * (c >= 12 ? 3 : 2.5) + Math.max(0, limpers) * bb);
        move = 'raise'; concept = 'Open-raise';
        why.push(c >= thr + 4 ? 'Strong hand: raise to build the pot while you are likely ahead.' : `Good enough to play from this seat. Raise rather than call: it can win the blinds right away.`);
        tip = 'Coming in first? Raise or fold. Just calling (a "limp") gives others a cheap look.';
      } else if (L.canCheck) {
        move = 'check'; concept = 'Free card';
        why.push('Nobody raised and you already paid the big blind, so you see the flop for free.');
        tip = 'Never fold when you can check: a free card costs nothing.';
      } else {
        move = 'fold'; concept = 'Starting hands';
        why.push(`Too weak to play from ${pos}${beginner ? '' : ` (needs ${thr}+)`}. Folding weak hands early is how good players save chips.`);
        tip = pos === 'BTN' || pos === 'CO' ? 'Late seats can play more hands, but this one is still too weak.' : 'Early seats need stronger hands: more players still to act behind you.';
      }
    } else {
      const big = L.currentBet / bb >= 6;
      if (c >= 12 && L.canRaise) {
        size = raiseTo(L.currentBet * 3); move = 'raise'; concept = 'Re-raise (3-bet)';
        why.push('Premium hand against a raise: re-raise. You want more money in while you are the favorite.');
        terms.push('3-bet = a re-raise before the flop.');
        tip = 'With the very best hands (big pairs, AK), make them pay. Don\'t just call.';
      } else if (hole[0].r === hole[1].r && hole[0].r <= 9 && L.chips >= toCall * 15 && toCall <= L.chips * 0.08) {
        move = 'call'; concept = 'Set mining';
        why.push(`A small pair rarely wins as it is, but 1 time in 8 the flop gives you three of a kind (a "set").`);
        why.push(`The call is cheap next to your stack (${fmt(toCall)} of ${fmt(L.chips)}), so when you hit you can win a big pot.`);
        terms.push('Set mining = calling with a small pair hoping to flop three of a kind. Missed? Usually fold to a bet.');
        tip = 'Only set-mine when the call is under about 1/15 of your stack. Missed the flop? Let it go.';
      } else if (c >= 9 + (big ? 1 : 0) && need <= 0.38) {
        move = 'call'; concept = 'Calling a raise';
        why.push(`Strong enough to call ${fmt(toCall)} and see a flop${pos === 'BTN' || pos === 'CO' ? ', and you will act last' : ''}.`);
        tip = 'Calling a raise needs a better hand than raising first: the raiser usually has something.';
      } else if (L.canCheck) {
        move = 'check'; concept = 'Free card';
        why.push('You can see the flop for free.');
      } else {
        move = 'fold'; concept = 'Respect raises';
        why.push(`Someone raised to ${fmt(L.currentBet)}. ${name} isn't strong enough to pay ${fmt(toCall)} against a raise.`);
        tip = 'Raises usually mean strength. Fold your marginal hands and wait for a better spot.';
      }
    }
  } else {
    // ── after the flop: how often you win vs. the price ──
    const made = evaluate([...hole, ...board]);
    const dr = draws(hole, board);
    const iters = opts.fast ? 500 : 1400;
    let eq = equity([hole, ...new Array(Math.max(1, opp)).fill(null)], board, iters)[0];
    // people who bet usually have something: shade your chances down a little
    if (toCall > 0) eq *= toCall >= pot * 0.6 ? 0.82 : 0.9;
    const street = board.length === 3 ? 'flop' : board.length === 4 ? 'turn' : 'river';
    // if the board alone makes the same hand, everyone shares it: say so
    const boardOnly = made.cat >= 1 && (() => { const b = evaluate(board), k = { 2: 2, 6: 2 }[made.cat] || 1; return b.cat === made.cat && b.ranks.slice(0, k).join() === made.ranks.slice(0, k).join(); })();
    const yours = boardOnly ? `${handName(made).toLowerCase()}, but it's on the board, so everyone has it` : handName(made).toLowerCase();
    why.push(`You have ${yours}${dr.names.length ? ` plus a ${dr.names.join(' and a ')}` : ''}.`);
    why.push(`You win about ${pct(eq)} of the time against ${opp} player${opp === 1 ? '' : 's'}.`);
    const dangers = made.cat >= 1 ? boardDangers(hole, board) : [];
    if (dangers.length) why.push(`Careful: ${dangers[0]}${beginner && dangers.length > 1 ? ` ${dangers[1]}` : ''}`);
    if (dr.outs && street !== 'river') {
      const hit = street === 'flop' ? Math.min(0.6, dr.outs * 0.04) : dr.outs * 0.02;
      why.push(`${dr.outs} outs ≈ ${pct(hit)} to hit by the river${beginner ? ` (outs = cards that complete your hand; ×${street === 'flop' ? 4 : 2} for a rough %)` : ''}.`);
    }
    if (toCall === 0) {
      if (eq >= 0.62 && L.canRaise) {
        size = raiseTo(Math.max(bb, pot * 0.66)); move = 'raise'; concept = 'Value bet';
        why.push('You are likely ahead: bet so worse hands pay you.');
        tip = 'When you\'re ahead, bet. Checking good hands lets others see free cards to beat you.';
      } else if (eq >= 0.48 && opp <= 2 && L.canRaise) {
        size = raiseTo(Math.max(bb, pot * 0.5)); move = 'raise'; concept = 'Bet for value and protection';
        why.push('Probably ahead, but beatable. A half-pot bet charges their draws.');
        tip = 'Medium-strength hand? Smaller bets: get called by worse, don\'t blow up the pot.';
      } else if (dr.outs >= 8 && opp <= 2 && street !== 'river' && L.canRaise && (pos === 'BTN' || pos === 'CO' || opp === 1)) {
        size = raiseTo(Math.max(bb, pot * 0.5)); move = 'raise'; concept = 'Semi-bluff';
        why.push('A bet with a big draw wins two ways: they fold now, or you hit and win a bigger pot.');
        terms.push('Semi-bluff = betting a hand that isn\'t best yet but can become best.');
        tip = 'Big draws are great hands to bet: you have fold equity AND outs.';
      } else {
        move = 'check'; concept = 'Pot control';
        why.push(eq < 0.3 ? 'You are probably behind. Check and see what happens for free.' : 'Not strong enough to bet into this many players. Check.');
        tip = 'With a medium or weak hand, keep the pot small. You don\'t have to bet every street.';
      }
    } else {
      why.push(`To call: ${fmt(toCall)} into a pot of ${fmt(pot)}. You need to win ${pct(need)} of the time to break even.`);
      if (beginner) terms.push(`Pot odds: call ÷ (pot + call) = ${fmt(toCall)} ÷ ${fmt(pot + toCall)} = ${pct(need)}.`);
      const deep = L.chips > toCall * 6;
      if (eq >= 0.72 && L.canRaise) {
        size = raiseTo(L.currentBet * 3); move = L.chips <= size - L.bet ? 'allin' : 'raise'; concept = 'Raise for value';
        why.push(`${pct(eq)} is way more than you need. Raise: get more money in while you're ahead.`);
        tip = 'Big favorite? Don\'t just call. Raise.';
      } else if (eq >= need + 0.04) {
        move = 'call'; concept = 'Pot odds';
        why.push(`${pct(eq)} > ${pct(need)}: calling makes money over time.`);
        tip = 'Compare your chance to win against the price. If your chance is bigger, call.';
      } else if (dr.outs >= 8 && street !== 'river' && deep && eq >= need - 0.07) {
        move = 'call'; concept = 'Implied odds';
        why.push('Price is a little high, but if you hit your draw you can win their whole stack later.');
        terms.push('Implied odds = chips you expect to win on later streets when you hit.');
        tip = 'Draws can call a bit light when stacks are deep. Not on the river: nothing left to hit.';
      } else {
        move = 'fold'; concept = 'Pot odds';
        why.push(`${pct(eq)} < ${pct(need)}: calling loses chips over time. Fold.`);
        tip = street === 'river' ? 'On the river there are no more cards: if you\'re behind, calling only pays them.' : 'Folding is not losing. It saves chips for better spots.';
      }
    }
  }

  // a raise that uses most of your stack: just go all-in, you'd never fold the rest later
  if (move === 'raise' && L.chips > 0 && size - L.bet >= L.chips * 0.6) {
    move = 'allin'; size = 0; concept = 'Pot committed';
    why.push(`That bet would be most of your chips anyway. Go all-in: with this little left you'd never fold later.`);
    if (beginner) terms.push('Pot committed = so much of your stack is in that folding later makes no sense.');
    tip = 'If a bet would leave you less than half a pot behind, just move all-in.';
  }
  // your own leaks, from the Academy's record of your real decisions
  const leaks = opts.leaks;
  let personal = '';
  if (leaks) {
    const rate = k => (leaks[k] && leaks[k][0] >= 6 ? leaks[k][1] / leaks[k][0] : 0);
    if (move === 'fold' && (rate('loose') > 0.3 || rate('call') > 0.3)) personal = 'Your leak: you play too many hands / call too much. This fold is the fix.';
    else if ((move === 'raise' || move === 'allin') && (rate('tight') > 0.3 || rate('value') > 0.3)) personal = 'Your leak: you play good hands too passively. Bet them.';
    else if (move === 'call' && rate('fold') > 0.3) personal = 'Your leak: you fold too often when the price is right. Call here.';
  }
  // your play style (how loose/tight and passive/aggressive you play) shapes the advice too
  const style = opts.style && opts.style.hands >= 20 ? opts.style.label : '';
  if (!personal && style) {
    if (move === 'fold' && /Calling Station|Maniac|Loose-Passive/.test(style)) personal = `Your style reads as ${style}: folds like this are your fastest way to improve.`;
    else if ((move === 'raise' || move === 'allin') && /Passive|Rock/.test(style)) personal = `Your style reads as ${style}: you'd usually just call or check here. Bet it.`;
    else if (move === 'call' && style === 'Rock') personal = 'Your style reads as Rock: you fold too much. The price is right, so call.';
    else if (move === 'check' && /Maniac|LAG/.test(style)) personal = `Your style reads as ${style}: not every hand needs a bet. Checking is fine here.`;
  }
  if (!beginner) terms.length = 0;
  const action = move === 'raise' ? { type: 'raise', amount: size } : move === 'allin' ? { type: 'allin' } : { type: move };
  return { move, size, action, label: label(), concept, why, terms, tip, personal, level };
}

// One line comparing what you did with what the coach said, after you act
function verdict(advice, action) {
  if (!advice) return null;
  const t = action.type === 'allin' ? 'allin' : action.type;
  const agg = x => x === 'raise' || x === 'allin';
  const same = t === advice.move || (agg(t) && agg(advice.move)) || (t === 'check' && advice.move === 'call' && !advice.size);
  if (same) return { ok: true, text: `✓ Same as the coach (${advice.concept})` };
  const what = { fold: 'folded', check: 'checked', call: 'called', raise: 'raised', allin: 'went all-in' }[t] || t;
  return { ok: false, text: `You ${what}; coach said ${advice.label}. ${advice.tip || advice.why[advice.why.length - 1]}` };
}

module.exports = { advise, verdict, levelOf, LEVEL_NAME, draws, positionOf, boardDangers };
