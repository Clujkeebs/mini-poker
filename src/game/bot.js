'use strict';
const { equity } = require('./cards');

const PERSONALITIES = {
  rock:    { label: 'Tight',      vpip: 0.62, aggro: 0.35, bluff: 0.03 },
  shark:   { label: 'TAG',        vpip: 0.55, aggro: 0.65, bluff: 0.10 },
  maniac:  { label: 'Maniac',     vpip: 0.38, aggro: 0.85, bluff: 0.25 },
  station: { label: 'Loose',      vpip: 0.42, aggro: 0.20, bluff: 0.05 },
  pro:     { label: 'Pro',        vpip: 0.52, aggro: 0.55, bluff: 0.12 },
};

const BOT_NAMES = [
  ['Vinnie', 'maniac'], ['Rosa', 'shark'], ['Dmitri', 'rock'], ['Lucky Lou', 'station'], ['Kenji', 'pro'],
  ['Marla', 'shark'], ['Big Tex', 'maniac'], ['Ivy', 'pro'], ['Grandpa Joe', 'rock'], ['Sasha', 'station'],
  ['The Professor', 'pro'], ['Nikki', 'maniac'], ['Hank', 'rock'], ['Zara', 'shark'], ['Monty', 'station'],
];

function pickBots(n, exclude = []) {
  const pool = BOT_NAMES.filter(([nm]) => !exclude.includes(nm));
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out.map(([name, style]) => ({ name, style }));
}

// Decide an action from a view (bot only sees what a player would see).
function decide(view, style = 'pro') {
  const P = PERSONALITIES[style] || PERSONALITIES.pro;
  const me = view.seats[view.you];
  const L = view.legal;
  const opponents = view.seats.filter((s, i) => s && i !== view.you && s.inHand && !s.folded).length;
  const eq = equity([me.hole, ...new Array(opponents).fill(null)], view.board, 350)[0];
  const pot = view.pot;
  const toCall = L.toCall;
  const potOdds = toCall / (pot + toCall || 1);
  const fairShare = 1 / (opponents + 1);
  const raises = view.seats.filter((s, i) => s && i !== view.you && s.last && /RAISE|BET|ALL IN/.test(s.last.type)).length;
  const stack = me.chips + me.bet;
  const bbStack = stack / view.bb;
  // Opponents who put in lots of chips have stronger ranges: discount our equity.
  const pressure = Math.min(1, toCall / Math.max(1, pot - toCall));
  const adjEq = eq * (1 - 0.25 * pressure - 0.08 * raises);
  const rel = adjEq / fairShare;
  const r = Math.random();
  const preflop = view.board.length === 0;

  const raiseTo = mult => {
    const target = view.currentBet + Math.max(L.minRaiseTo - view.currentBet, Math.round((pot + toCall) * mult));
    let amt = Math.round(target / view.bb) * view.bb;
    amt = Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, amt));
    if (amt >= L.maxRaiseTo * 0.85) return { type: 'allin' };
    return { type: 'raise', amount: amt };
  };
  const passive = () => (L.canCheck ? { type: 'check' } : adjEq > potOdds ? { type: 'call' } : { type: 'fold' });

  const raiseBar = 1.45 + 0.45 * raises;   // re-raising needs more
  const monsterBar = 2.0 + 0.35 * raises;

  if (rel > monsterBar || adjEq > 0.78) {
    if (L.canRaise && r < 0.55 + P.aggro * 0.4) {
      if (bbStack < 15 || (raises >= 2 && adjEq > 0.7)) return { type: 'allin' };
      return raiseTo(0.55 + Math.random() * 0.45);
    }
    return L.canCheck ? { type: 'check' } : { type: 'call' };
  }
  if (rel > raiseBar) {
    if (L.canRaise && r < P.aggro * (raises ? 0.5 : 1)) return raiseTo(0.45 + Math.random() * 0.35);
    return passive();
  }
  if (L.canCheck) {
    if (L.canRaise && r < P.bluff + (rel > 1.1 ? P.aggro * 0.2 : 0)) return raiseTo(0.4 + Math.random() * 0.3);
    return { type: 'check' };
  }
  if (preflop) {
    const cheap = toCall <= view.bb * 3;
    if (rel >= P.vpip * 1.7 && (cheap || rel > 1.25)) return { type: 'call' };
    if (L.canRaise && raises === 0 && r < P.bluff * 0.4) return raiseTo(0.8);
    return { type: 'fold' };
  }
  const margin = 0.04 + (1 - P.vpip) * 0.06;
  if (adjEq > potOdds + margin) return { type: 'call' };
  if (L.canRaise && raises === 0 && r < P.bluff * 0.5 && toCall < pot * 0.4) return raiseTo(0.7);
  return { type: 'fold' };
}

function thinkTime(view) {
  const base = 700 + Math.random() * 1300;
  return view.legal && view.legal.toCall > view.pot * 0.5 ? base + 900 : base;
}

module.exports = { decide, pickBots, thinkTime, PERSONALITIES };
