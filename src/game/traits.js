'use strict';
// House rules for the 15 hidden casinos. Each one changes how the game plays, not just how it looks.
//   setup(o)        tweak the table before it opens (players, blinds)
//   before(e, n)    runs before hand n is dealt (antes, straddles, special hands)
//   after(e, hero)  runs when a hand ends; may pay the player a house bonus
const { CATEGORY, evaluate } = require('./cards');

const fmt = n => Number(n).toLocaleString('en-US');
const heroSeat = t => { const p = t.opts.heroId && t.players.get(t.opts.heroId); return p ? p.seat : -1; };
// the house pays a bonus straight onto your stack
function bonus(e, seat, amt, why) {
  const s = e.seats[seat];
  if (!s || amt <= 0) return;
  s.chips += amt;
  e._say(`★ ${why}: the house pays you ${fmt(amt)}!`, 'win');
}
// your own cards have to make the hand: a full house or quads lying on the board doesn't count
const ownHand = (e, ev) => ev && (e.board.length < 5 || ev.cat > evaluate(e.board).cat);
const potSize = r => r.pots.reduce((a, p) => a + (p.uncalled ? 0 : p.amount), 0);
const wonAtShowdown = (e, seat) => e.result && e.result.showdown && e.result.winnerSeats.map(Number).includes(seat);

const TRAITS = {
  neonalley: {
    name: 'Straddle Night', icon: '⇈',
    short: 'Next player after the big blind always bets double it. Wild pots',
    desc: 'The player after the big blind always puts in double the big blind before the cards. Bigger pots, wilder play.',
    before(e) { e.straddle = true; },
  },
  riverboat: {
    name: 'Antes', icon: '◔',
    short: 'Everyone antes a little every hand. Always something to win',
    desc: 'Everyone puts a small ante (1/5 of the big blind) in every hand, so there is always something to fight for.',
    before(e) { e.ante = Math.max(1, Math.round(e.bb / 5)); },
  },
  oasis: {
    name: 'Bad Beat Bonus', icon: '☂',
    short: 'Lose with a full house or better? The house pays 25 big blinds',
    desc: 'Lose at showdown holding a full house or better and the house pays you 25 big blinds.',
    after(e, seat) {
      const r = e.result, ev = r && r.evals && r.evals[seat];
      if (r && r.showdown && ownHand(e, ev) && ev.cat >= 6 && !r.winnerSeats.map(Number).includes(seat)) bonus(e, seat, e.bb * 25, `Bad beat with ${CATEGORY[ev.cat].toLowerCase()}`);
    },
  },
  tokyo: {
    name: 'Short-handed', icon: '◑',
    short: 'Only 4 players. You play more hands, blinds come round faster',
    desc: 'Only 4 players at the table. You play more hands, and the blinds come round faster.',
    setup(o) { o.bots = 3; },
  },
  alpine: {
    name: 'Deep Stacks', icon: '▲',
    short: 'Half-size blinds: 200 big blinds deep, lots of room to play',
    desc: 'Half-size blinds: everyone has 200 big blinds, so there is lots of room to play after the flop.',
    setup(o) { o.smallBlind = Math.max(1, Math.round(o.smallBlind / 2)); },
  },
  palace: {
    name: "Dragon's Hand", icon: '♛',
    short: 'Every 8th hand is a Dragon hand with double blinds',
    desc: 'Every 8th hand is a Dragon hand: the blinds are doubled for that one hand.',
    before(e, n, t) {
      if (t._baseSb == null) t._baseSb = e.sb;
      const dragon = n % 8 === 0;
      e.sb = t._baseSb * (dragon ? 2 : 1); e.bb = e.sb * 2;
      if (dragon) e._say("♛ Dragon's hand! Blinds are doubled this hand", 'info');
    },
  },
  highlimit: {
    name: 'Heads-up Duel', icon: '⚔',
    short: 'Just you and one shark, one on one',
    desc: 'Just you and one shark, one on one. You are in the blinds every hand.',
    setup(o) { o.bots = 1; o.botStyles = ['shark']; },
  },
  thevault: {
    name: 'Vault Jackpot', icon: '◉',
    short: 'Win with four of a kind or better: the vault pays 50 big blinds',
    desc: 'Win a pot with four of a kind or better and the vault pays you 50 big blinds.',
    after(e, seat) {
      const ev = e.result && e.result.evals && e.result.evals[seat];
      if (ownHand(e, ev) && ev.cat >= 7 && wonAtShowdown(e, seat)) bonus(e, seat, e.bb * 50, `Vault jackpot with ${CATEGORY[ev.cat].toLowerCase()}`);
    },
  },
  orbital: {
    name: 'Big Antes', icon: '✦',
    short: 'Everyone antes half a big blind. Pots start huge',
    desc: 'Everyone antes half a big blind every hand. Pots start huge, so waiting around costs a lot.',
    before(e) { e.ante = Math.max(1, Math.round(e.bb / 2)); },
  },
  speakeasy: {
    name: 'Quiet Money', icon: '☾',
    short: 'Win a pot without a showdown and the house slips you 2 big blinds',
    desc: 'Win a pot without a showdown (everyone else folds) and the house slips you 2 big blinds.',
    after(e, seat) {
      const r = e.result;
      if (r && !r.showdown && r.winnerSeats.map(Number).includes(seat) && potSize(r) > e.bb * 3) bonus(e, seat, e.bb * 2, 'Quiet money');
    },
  },
  luckysevens: {
    name: 'Lucky Sevens', icon: '7',
    short: 'Win a pot holding a 7 and the house pays 7 big blinds',
    desc: 'Win a pot with a 7 in your two cards and the house pays you 7 big blinds.',
    after(e, seat) {
      const s = e.seats[seat], r = e.result;
      if (s && r && r.winnerSeats.map(Number).includes(seat) && s.hole.some(c => c.r === 7)) bonus(e, seat, e.bb * 7, 'Lucky seven');
    },
  },
  piratecove: {
    name: 'Buried Treasure', icon: '⚓',
    short: 'Every 6th hand is a treasure hand: win it for a 15 big blind chest',
    desc: 'Every 6th hand is a treasure hand. Win it and you dig up a chest worth 15 big blinds.',
    before(e, n) { e._treasure = n % 6 === 0; if (e._treasure) e._say('⚓ Treasure hand! Win this pot to dig up the chest', 'info'); },
    after(e, seat) { if (e._treasure && e.result && e.result.winnerSeats.map(Number).includes(seat)) bonus(e, seat, e.bb * 15, 'Buried treasure'); },
  },
  moongarden: {
    name: 'Full Moon', icon: '◐',
    short: 'Win at showdown with a flush or better: the house pays 20 big blinds',
    desc: 'Win at showdown with a flush or better (your own cards have to help) and the house pays 20 big blinds.',
    after(e, seat) {
      const ev = e.result && e.result.evals && e.result.evals[seat];
      if (ownHand(e, ev) && ev.cat >= 5 && wonAtShowdown(e, seat)) bonus(e, seat, e.bb * 20, `Full moon ${CATEGORY[ev.cat].toLowerCase()}`);
    },
  },
  volcano: {
    name: 'Eruption', icon: '▲',
    short: 'Every 5th hand erupts: everyone antes a full big blind',
    desc: 'Every 5th hand the volcano erupts: everyone puts in a full big blind ante, so the pot starts huge.',
    before(e, n) { e.ante = n % 5 === 0 ? e.bb : 0; if (n % 5 === 0) e._say('▲ Eruption! Everyone antes a big blind', 'info'); },
  },
  legends: {
    name: 'Showdown Glory', icon: '★',
    short: 'Every pot you win at showdown pays a 10% house bonus',
    desc: 'Every pot you win at showdown pays a 10% bonus from the house.',
    after(e, seat) {
      if (wonAtShowdown(e, seat)) bonus(e, seat, Math.floor(potSize(e.result) * 0.1), 'Showdown glory');
    },
  },
};

// turn a trait into the options a solo table takes
function applyTrait(id, opts) {
  const T = TRAITS[id];
  if (!T) return opts;
  if (T.setup) T.setup(opts);
  opts.beforeHand = (e, table, n) => {
    if (n === 1) e._say(`House rule · ${T.name}: ${T.desc}`, 'info');
    if (T.before) T.before(e, n, table);
  };
  if (T.after) opts.afterHand = (e, table) => { const s = heroSeat(table); if (s >= 0) T.after(e, s, table); };
  return opts;
}

module.exports = { TRAITS, applyTrait };
