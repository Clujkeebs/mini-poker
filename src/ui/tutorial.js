'use strict';
// Step-by-step tutorials for every game. Shown automatically the first time you open a game,
// and again any time with ? (or "How to play" in the pause menu). Arrows page, Esc closes.
const T = require('./theme');
const { mix, shade, addHot } = require('./screen');

// Each page: { title, body: [lines], tip? }. Lines starting with '›' are drawn as key/controls lines.
const TUTORIALS = {
  poker: { name: "Texas Hold'em", pages: [
    { title: 'The goal', body: ['Win chips by having the best 5-card hand at showdown, or by making everyone else fold.', 'You get 2 private cards. Up to 5 shared cards are dealt face up in the middle (the board).', 'Your hand is the best 5 cards out of your 2 + the board.'] },
    { title: 'Hand rankings (best to worst)', body: ['Royal Flush › Straight Flush › Four of a Kind › Full House › Flush › Straight › Three of a Kind › Two Pair › One Pair › High Card.', 'Ties are broken by the highest cards (kickers).'], tip: 'Press ? at the table any time to see the hand rankings.' },
    { title: 'How a hand plays', body: ['Two players post blinds (forced bets). Then 4 betting rounds:', '1. Preflop (just your 2 cards)  2. Flop (3 board cards)  3. Turn (4th card)  4. River (5th card).', 'On each round you can Fold, Check/Call, or Bet/Raise.'] },
    { title: 'Controls', body: ['› F fold · C or Space check/call · R bet/raise', '› while raising: ←→ ±1 BB · ↑↓ ±5 BB · 1 ½ pot · 2 ¾ pot · 3 pot · 4 max · Enter confirm', '› A all-in · O win-odds meter · G coach · H hand log · Esc pause'] },
    { title: 'Winning tips', body: ['Play fewer, stronger starting hands: big pairs, A-K, A-Q, suited broadways.', 'Position matters: acting last (on the button) is a big advantage.', 'Turn on the coach (G) and the odds meter (O) while you learn.'], tip: 'The coach suggests a move every time it is your turn.' },
  ] },
  blackjack: { name: 'Blackjack', pages: [
    { title: 'The goal', body: ['Beat the dealer by getting closer to 21 without going over (busting).', 'Cards 2-10 count face value, J/Q/K count 10, Ace counts 1 or 11.', 'An Ace + a 10-value card as your first two cards is Blackjack and pays 3:2.'] },
    { title: 'Your choices', body: ['› H Hit: take another card', '› S Stand: keep what you have', '› D Double: double your bet, take exactly one more card', '› P Split: split a pair into two hands (costs another bet)', '› R Surrender: give up half your bet before playing'] },
    { title: 'The dealer', body: ['The dealer plays last and must hit until 17, then stands.', 'If the dealer busts, every hand still standing wins.', 'If the dealer shows an Ace you may be offered insurance (Y / N). It is usually a bad bet.'] },
    { title: 'Betting & extras', body: ['› ←→ or ↑↓ change your bet · M max bet · Space deal', '› 1 Perfect Pairs side bet · 2 21+3 side bet', '› C coach shows the best basic-strategy move · K card-count trainer'], tip: 'Stand on 12-16 vs a dealer 2-6. Hit 12-16 vs 7 or higher. Always split Aces and 8s.' },
  ] },
  bjo: { name: 'Blackjack with friends', pages: [
    { title: 'Same table, same shoe', body: ['Up to 5 friends play at one table against one dealer.', 'Table chips: everyone starts with $5,000. Your career bankroll is never at risk.'] },
    { title: 'A round', body: ['Everyone places a bet during the countdown, then plays in turn.', '› ←→ bet size · Space place bet · X sit out a hand', '› H hit · S stand · D double · P split · T chat · B rebuy when out'], tip: 'Normal blackjack rules: dealer stands on 17, blackjack pays 3:2.' },
  ] },
  rou: { name: 'Roulette', pages: [
    { title: 'The goal', body: ['Bet on where the ball lands on a wheel numbered 0-36.', 'You can bet on single numbers or on groups of numbers.'] },
    { title: 'Payouts', body: ['Single number: 35 to 1 (huge, but 1 in 37).', 'Dozens and columns: 2 to 1.', 'Red/Black, Odd/Even, 1-18/19-36: 1 to 1. These lose when 0 hits.'] },
    { title: 'Controls', body: ['› Arrows move the cursor · Enter or click places a chip', '› [ ] change chip size · C clear · R repeat last bets', '› Space spin'], tip: 'Every bet has the same 2.7% house edge. Spread chips around to make it last longer.' },
  ] },
  bac: { name: 'Baccarat', pages: [
    { title: 'The goal', body: ['Bet on which hand finishes closer to 9: Player, Banker, or a Tie.', 'You do not play the hands. The dealer follows fixed drawing rules.'] },
    { title: 'Counting', body: ['2-9 count face value. 10, J, Q, K count 0. Ace counts 1.', 'Only the last digit counts: 7 + 8 = 15, which is 5.'] },
    { title: 'Bets & controls', body: ['Player pays 1:1 · Banker pays 1:1 minus 5% · Tie pays 8:1.', '› P / B / T place chips · ←→ chip size · C clear · Space deal'], tip: 'Banker is the best bet in the house. Tie looks juicy but has a huge edge.' },
  ] },
  tcp: { name: 'Three Card Poker', pages: [
    { title: 'The goal', body: ['You and the dealer each get 3 cards. Higher poker hand wins.', 'Ranks: Straight flush › Three of a kind › Straight › Flush › Pair › High card.', 'Note: with 3 cards a straight beats a flush.'] },
    { title: 'Play or fold', body: ['Place an Ante and deal. Look at your cards, then:', '› P Play: add a bet equal to your Ante', '› F Fold: give up the Ante', 'The dealer needs Queen-high to qualify. If not, your Ante pays and Play pushes.'] },
    { title: 'Bonuses', body: ['Ante bonus pays on a straight or better, even if you lose.', '› 2 toggles the Pair Plus side bet: pays on any pair or better, no matter what the dealer has.'], tip: 'Play Queen-6-4 or better. Fold anything worse.' },
  ] },
  war: { name: 'Casino War', pages: [
    { title: 'The goal', body: ['You and the dealer each get one card. Higher card wins 1:1. Aces are high.'] },
    { title: 'Ties', body: ['› W Go to war: add a bet equal to your first. You each get a new card. Win or tie it and your raise wins.', '› S Surrender: get half your bet back.'], tip: 'Always go to war. Surrendering costs more in the long run.' },
    { title: 'Controls', body: ['› ←→ bet · T tie side bet (pays 10:1 if the first cards tie) · Space deal'] },
  ] },
  vp: { name: 'Video Poker', pages: [
    { title: 'The goal', body: ['Jacks or Better: you get 5 cards, hold the ones you like, and redraw the rest once.', 'A pair of Jacks or better pays. Bigger hands pay more (see the paytable).'] },
    { title: 'Controls', body: ['› 1-5 or click a card to HOLD it', '› Space deal, then Space again to draw', '› ←→ credits per hand (1-5) · ↑↓ credit value · G hold coach'], tip: 'Always bet 5 credits: the Royal Flush pays 4,000 instead of 1,250.' },
    { title: 'Strategy basics', body: ['Never break up a paying hand unless you have 4 to a Royal.', 'Hold any pair over high cards. 4 to a flush beats a low pair; a low pair beats 4 to a straight.', 'With nothing, hold your Jacks-or-higher cards. Turn on G to learn.'] },
  ] },
  slot: { name: 'Lucky Sevens', pages: [
    { title: 'How it works', body: ['3 reels, 5 paylines (the 3 rows plus both diagonals).', 'Your bet is per line × 5 lines.', 'WILD substitutes for any symbol. Cherries on reels 1 and 2 pay too.'] },
    { title: 'Controls', body: ['› Space spin · ←→ bet per line · A autospin · ? paytable'], tip: 'Slots are pure luck. Set a budget and stop when it is gone.' },
  ] },
  videoslot: { name: 'Video slots', pages: [
    { title: 'How it works', body: ['5 reels. Line wins pay left to right on adjacent reels.', 'WILD substitutes for symbols. BONUS symbols anywhere trigger free spins.', 'A progressive jackpot grows with every spin: land 5 WILDs on a line to win it.'] },
    { title: 'Controls', body: ['› Space spin · ←→ line bet · A autospin (25) · T turbo reels · ? paytable'], tip: 'Free spins are where the big wins live. Each machine has its own bonus twist.' },
  ] },
  crash: { name: 'Crash', pages: [
    { title: 'The goal', body: ['A multiplier climbs from 1.00× and can CRASH at any moment.', 'Cash out before it crashes to win your bet × the multiplier.', 'If it crashes first, you lose your bet.'] },
    { title: 'Controls', body: ['› ←→ set your bet · Space launch', '› Space / C / click cash out while it climbs', '› Already cashed out? Space skips straight to the crash', '› ↑↓ auto cash-out · A autoplay (relaunches each round with that target)'], tip: 'Set an auto cash-out before you launch so you never freeze up.' },
    { title: 'The odds', body: ['About 6% of rounds crash instantly at 1.00×. Every flight tops out at 100×. Max bet $2,500.', 'Low targets win often but pay little. High targets rarely hit.', 'Pausing does not stop the flight: the round keeps running in real time.'] },
  ] },
  plinko: { name: 'Plinko', pages: [
    { title: 'The goal', body: ['Drop a ball through rows of pegs. It bounces left or right on every row and lands in a slot.', 'Your bet is multiplied by the slot it lands in.'] },
    { title: 'Risk', body: ['Edge slots pay the most but are rare. The middle is common and pays less.', 'Higher risk = bigger edges, smaller middle.', '› ←→ bet · R change risk · Space drop a ball (spam it to drop many!)'] },
  ] },
  dice: { name: 'Dice', pages: [
    { title: 'The goal', body: ['A number from 0.00 to 99.99 is rolled.', 'Pick a target and bet it rolls UNDER (or OVER) that number.'] },
    { title: 'Pick your odds', body: ['Lower win chance = bigger payout.', '50% pays 1.98×, 10% pays 9.9×, 2% pays 49.5×.'] },
    { title: 'Controls', body: ['› ←→ bet · ↑↓ target ±1 · [ ] ±10 · O flip over/under', '› Space roll · A auto-roll 10 times (any key stops)'] },
  ] },
  mines: { name: 'Mines', pages: [
    { title: 'The goal', body: ['A 5×5 grid hides gems and mines.', 'Every gem you reveal raises your multiplier. Hit a mine and you lose the bet.', 'Cash out any time to keep what you have.'] },
    { title: 'Controls', body: ['› Before starting: ←→ bet · ↑↓ number of mines · Space start', '› Arrows move · Enter or click reveals a tile · C cash out'], tip: 'More mines = bigger multipliers per gem, but much riskier.' },
  ] },
  hilo: { name: 'Hi-Lo', pages: [
    { title: 'The goal', body: ['Guess whether the next card is Higher (or same) or Lower (or same).', 'Aces are low, Kings are high. Each right guess multiplies your win.'] },
    { title: 'Controls', body: ['› Space start · H higher · L lower · S skip (3 free per round) · C cash out · ←→ bet'], tip: 'Unlikely guesses pay more. Skip the 7s, they are coin flips.' },
  ] },
  keno: { name: 'Keno', pages: [
    { title: 'The goal', body: ['Pick 1 to 10 numbers from 80. The machine draws 20 balls.', 'The more of your numbers get drawn, the more you win (paytable on the right).'] },
    { title: 'Controls', body: ['› Arrows move · Enter or click toggles a number · Q quick pick · X clear', '› Space play a round · [ ] or - = bet'] },
  ] },
  wheel: { name: 'Big Wheel', pages: [
    { title: 'The goal', body: ['A big wheel with 50 segments: 2×, 4×, 8×, 16×, one ★48× and a few blanks (✕).', 'Put chips on the symbols you think will land. The wheel spins and stops on one.'] },
    { title: 'Payouts', body: ['If it stops on your symbol you get your chips back times that number.', '$10 on 8× returns $80. The smaller the number, the more segments it has.', 'You can spread chips across several symbols each spin.'] },
    { title: 'Controls', body: ['› ←→ choose a symbol · Enter / click place a chip · 1-5 quick bet · [ ] chip size', '› C clear · Space spin (with no chips down it repeats your last bets)'], tip: '2× hits almost half the time. ★48× is 1 in 50.' },
  ] },
  tower: { name: 'Tower', pages: [
    { title: 'The goal', body: ['Climb a tower floor by floor. Each floor has doors: some safe, one or more traps.', 'Pick a safe door to climb and grow your multiplier. Pick a trap and you lose the bet.'] },
    { title: 'Difficulty', body: ['Easy: 4 doors, 1 trap · Medium: 3 doors, 1 trap', 'Hard: 2 doors, 1 trap · Expert: 5 doors, 3 traps', 'Harder towers grow the multiplier much faster.'] },
    { title: 'Controls', body: ['› Before starting: ←→ bet · ↑↓ difficulty · Space start', '› 1-5, ←→ + Enter, or click to open a door · C cash out'], tip: 'Reach the top (8 floors) for the full prize: up to 1,480× on Expert.' },
  ] },
  sicbo: { name: 'Sic Bo', pages: [
    { title: 'The goal', body: ['Three dice are shaken. Bet on what they will show.'] },
    { title: 'The bets', body: ['Small (total 4-10) / Big (11-17): 1 to 1. Both lose on any triple.', 'Single number: 1 to 1 if one die shows it, 2 to 1 for two, 12 to 1 for all three.', 'Any triple: 30 to 1 · Exact total 4-17: 6 to 1 up to 60 to 1.'] },
    { title: 'Controls', body: ['› Arrows move between bets · Enter / click place a chip · [ ] chip size', '› C clear · R repeat last bets · Space roll'], tip: 'Small, Big and single numbers have the best odds. Totals and triples pay big but cost more over time.' },
  ] },
  derby: { name: 'Derby', pages: [
    { title: 'The goal', body: ['Six horses race. Pick the winner.', 'Each horse has odds: favourites win often but pay less, longshots pay big.'] },
    { title: 'Controls', body: ['› ↑↓ or 1-6 pick a horse · ←→ bet · Space start the race', 'The number next to each horse is what $1 returns if it wins (3.5× = $3.50).', 'Odds change every race. The form line shows recent finishes (1 = won).'], tip: 'Favourites and longshots pay back the same over time. Longshots are just wilder.' },
  ] },
  cases: { name: 'Vault Cases', pages: [
    { title: 'How it works', body: ['Pick a case (←→ or 1-4) and press Space to open it.', 'A strip of prizes rolls past the marker and slows down. Whatever stops under the marker is yours.', 'Each prize pays a multiple of the case price.'] },
    { title: 'Rarities', body: ['Common 60% pays 0.25× · Uncommon 25% pays 0.7× · Rare 10% pays 1.8×', 'Epic 4% pays 4.5× · Legendary 1% pays 20×', 'Payback is about 88.5%: cases cost chips over time, so open them for fun.', 'A Legendary also unlocks the Vault Gold chip set.'], tip: 'Space while it rolls skips to the result.' },
  ] },
  limbo: { name: 'Limbo', pages: [
    { title: 'How it works', body: ['Pick a target multiplier with ↑↓, from 1.01× up to 1,000×.', 'A random multiplier is drawn. If it is at least your target, you win your bet times the target.', 'Higher targets win less often: 2× wins about 48.5% of the time, 100× about 1%.', 'Payback is 97% at every target.'], tip: 'A auto-plays 10 rounds; any key stops it.' },
  ] },
  dt: { name: 'Dragon Tiger', pages: [
    { title: 'How it works', body: ['One card goes to the Dragon, one to the Tiger. The higher card wins. Aces are low, kings high.', 'Bet on Dragon (D) or Tiger (T): it pays 1:1. If the cards tie you lose only half.', 'Tie bet (E): an extra bet the same size, pays 11:1 when the cards tie.'], tip: 'The row of dots shows recent winners.' },
  ] },
  reddog: { name: 'Red Dog', pages: [
    { title: 'How it works', body: ['Two cards are dealt face up. Aces are high.', 'If a third card lands between them, you win. The narrower the gap, the bigger the pay:', 'a gap of 1 rank pays 5:1 · 2 ranks 4:1 · 3 ranks 2:1 · 4 or more 1:1.', 'Cards next to each other push. A pair deals a third card: three of a kind pays 11:1.'] },
    { title: 'Raising', body: ['After the first two cards, R raises (doubles your bet) and Space stands.'], tip: 'Raise when the gap is 7 ranks or more.' },
  ] },
  scratch: { name: 'Scratchers', pages: [
    { title: 'The goal', body: ['Buy a ticket and scratch off 9 boxes.', 'Find 3 boxes with the same prize and you win that prize.', 'Prizes run from 1× (your money back) up to 500× the ticket price.'] },
    { title: 'Controls', body: ['› ←→ ticket price · Space buy a ticket', '› Arrows + Enter or click scratches a box · A scratches them all'], tip: 'Every ticket price has the same odds; pricier tickets just pay bigger.' },
  ] },
};

let state = null; // { id, page, cfg, onClose }
let cfgRef = null, saveRef = null;

function init(cfg, save) { cfgRef = cfg; saveRef = save; }
function has(id) { return !!TUTORIALS[id]; }
function seen(id) { return !!(cfgRef && cfgRef.tutSeen && cfgRef.tutSeen[id]); }
function markSeen(id) {
  if (!cfgRef) return;
  cfgRef.tutSeen = cfgRef.tutSeen || {};
  if (!cfgRef.tutSeen[id]) { cfgRef.tutSeen[id] = Date.now(); if (saveRef) saveRef(cfgRef); }
}
function open(id, onClose) { if (!TUTORIALS[id]) return false; state = { id, page: 0, onClose }; return true; }
function openFirstTime(id, onClose) { if (!cfgRef || cfgRef.tutorials === false || seen(id)) return false; return open(id, onClose); }
function active() { return !!state; }
function close() {
  if (!state) return;
  const s = state; state = null;
  markSeen(s.id);
  if (s.onClose) s.onClose();
}
function key(k) {
  if (!state) return false;
  const n = TUTORIALS[state.id].pages.length;
  if (k === 'escape' || k === 'q' || k === 'Q') close();
  else if (k === 'left' || k === 'up' || k === 'backspace') state.page = Math.max(0, state.page - 1);
  else if (k === 'right' || k === 'down' || k === 'space' || k === 'enter' || k === 'tab') { if (state.page >= n - 1) close(); else state.page++; }
  return true;
}

function wrap(str, w) {
  const out = [];
  for (const para of String(str).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      if (line && (line + ' ' + word).length > w) { out.push(line); line = word; }
      else line = line ? line + ' ' + word : word;
    }
    out.push(line);
  }
  return out;
}

function draw(cv) {
  if (!state) return;
  const tut = TUTORIALS[state.id], pages = tut.pages, pg = pages[state.page];
  for (let j = 0; j < cv.h; j++) for (let i = 0; i < cv.w; i++) cv.set(i, j, null, null, shade(cv.getBg(i, j), 0.4));
  const w = Math.min(cv.w - 4, 74), inner = w - 6;
  const lines = [];
  for (const b of pg.body) {
    const isKey = b.startsWith('›');
    wrap(isKey ? b.slice(1).trim() : b, inner - (isKey ? 2 : 0)).forEach((l, i) => lines.push({ text: (isKey ? (i ? '  ' : '▸ ') : '') + l, key: isKey }));
    lines.push(null);
  }
  const tipLines = pg.tip ? wrap('TIP  ' + pg.tip, inner - 2) : [];
  const h = Math.min(cv.h - 2, 6 + lines.length + (tipLines.length ? tipLines.length + 1 : 0));
  const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(cv.h / 2 - h / 2));
  const bg = [16, 18, 32];
  cv.box(x, y, w, h, T.gold, bg, 'round');
  cv.center(y, ` HOW TO PLAY · ${tut.name.toUpperCase()} `, [10, 10, 10], T.gold, true, x + w / 2);
  cv.text(x + 3, y + 2, pg.title, T.gold, bg, true);
  const pageStr = `${state.page + 1}/${pages.length}`;
  cv.text(x + w - 3 - pageStr.length, y + 2, pageStr, T.dim, bg);
  let ly = y + 4;
  for (const l of lines) {
    if (ly >= y + h - 2 - (tipLines.length ? tipLines.length + 1 : 0)) break;
    if (l) cv.text(x + 3, ly, l.text, l.key ? T.cyan : [205, 210, 222], bg, l.key);
    ly++;
  }
  if (tipLines.length) {
    const ty = y + h - 2 - tipLines.length;
    const tbg = mix(bg, T.green, 0.12);
    tipLines.forEach((l, i) => { cv.fill(x + 2, ty + i, w - 4, 1, tbg); cv.text(x + 3, ty + i, l, i === 0 ? T.green : [190, 230, 200], tbg, i === 0); });
  }
  // page dots + controls
  const dots = pages.map((_, i) => (i === state.page ? '●' : '○')).join(' ');
  cv.text(x + 3, y + h - 1, ` ${dots} `, T.gold, bg);
  const last = state.page === pages.length - 1;
  const hint = last ? ' Space: let\'s play · ← back ' : ' → / Space next · ← back · Esc skip ';
  cv.text(x + w - 2 - hint.length, y + h - 1, hint, T.white, bg, true);
  // clicks anywhere advance; the whole screen is covered so game buttons underneath can't be hit
  for (let j = 0; j < cv.h; j++) addHot(0, j, cv.w, null, () => key('right'));
}

function list() { return Object.entries(TUTORIALS).map(([id, t]) => ({ id, name: t.name })); }

module.exports = { TUTORIALS, init, has, seen, open, openFirstTime, active, close, key, draw, list };
