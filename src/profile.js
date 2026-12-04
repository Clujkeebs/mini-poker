'use strict';
// Persistent career: bankroll, XP/levels, stats, achievements.
const { readJSON, writeJSON, PROFILE, DIR } = require('./config');
const GIFTS = require('path').join(DIR, 'gifts.json');

const START_BANKROLL = 10000;

const ACHIEVEMENTS = [
  // hands & milestones
  { id: 'first_pot', name: 'First Blood', desc: 'Win your first pot', xp: 10 },
  { id: 'hands_100', name: 'Regular', desc: 'Play 100 hands', xp: 25 },
  { id: 'hands_1000', name: 'Grinder', desc: 'Play 1,000 hands', xp: 100 },
  { id: 'hands_5000', name: 'Lifer', desc: 'Play 5,000 hands', xp: 300 },
  // hands made
  { id: 'aces', name: 'Pocket Rockets', desc: 'Get dealt pocket Aces', xp: 10 },
  { id: 'win_aces', name: 'Liftoff', desc: 'Win a pot holding pocket Aces', xp: 15 },
  { id: 'seven_deuce', name: 'The Hammer', desc: 'Win a pot with 7-2 offsuit', xp: 40 },
  { id: 'straight', name: 'Straight Shooter', desc: 'Win with a straight', xp: 15 },
  { id: 'wheel', name: 'Wheel of Fortune', desc: 'Win with an A-2-3-4-5 straight', xp: 30 },
  { id: 'flush', name: 'Flush Rush', desc: 'Win with a flush', xp: 15 },
  { id: 'full_house', name: 'House Party', desc: 'Win with a full house', xp: 20 },
  { id: 'quads', name: 'Four of a Kind', desc: 'Make quads at showdown', xp: 50 },
  { id: 'straight_flush', name: 'Straight Flush', desc: 'Make a straight flush', xp: 150 },
  { id: 'royal', name: 'Royalty', desc: 'Make a Royal Flush', xp: 500 },
  // play style
  { id: 'bluff', name: 'Stone Cold Bluff', desc: 'Bet with nothing, everyone folds', xp: 25 },
  { id: 'allin_win', name: 'Fearless', desc: 'Win an all-in showdown', xp: 20 },
  { id: 'big_pot', name: 'Whale Hunter', desc: 'Win a pot worth 50+ big blinds', xp: 25 },
  { id: 'monster_pot', name: 'Monster Pot', desc: 'Win a pot worth 150+ big blinds', xp: 75 },
  { id: 'comeback', name: 'Comeback Kid', desc: 'Rebuild to 50 BB after dropping under 10', xp: 40 },
  { id: 'knockout', name: 'Executioner', desc: 'Knock a player out of the game', xp: 15 },
  { id: 'split', name: 'Chop Chop', desc: 'Split a pot', xp: 10 },
  { id: 'bad_beat', name: 'Bad Beat', desc: 'Lose with a full house or better', xp: 30 },
  // tournaments & career
  { id: 'sng_itm', name: 'In the Money', desc: 'Finish top 3 in a Sit & Go', xp: 30 },
  { id: 'sng_win', name: 'Champion', desc: 'Win a Sit & Go', xp: 75 },
  { id: 'sng_5', name: 'Dynasty', desc: 'Win 5 Sit & Go tournaments', xp: 200 },
  { id: 'bank_50k', name: 'Moving Up', desc: 'Grow your bankroll to 50,000', xp: 50 },
  { id: 'bank_250k', name: 'High Roller', desc: 'Grow your bankroll to 250,000', xp: 150 },
  { id: 'bank_1m', name: 'Millionaire', desc: 'Grow your bankroll to 1,000,000', xp: 500 },
  { id: 'yacht', name: 'Yacht Party', desc: "Sit down on the Billionaire's Yacht", xp: 100 },
  // blackjack
  { id: 'bj_natural', name: 'Natural', desc: 'Get dealt a blackjack', xp: 10 },
  { id: 'bj_double', name: 'Double Down', desc: 'Win a doubled blackjack hand', xp: 15 },
  { id: 'bj_split', name: 'Double Trouble', desc: 'Win every hand after a split', xp: 25 },
  { id: 'bj_charlie', name: 'Five Card Charlie', desc: 'Make 21 with five or more cards', xp: 40 },
  { id: 'bj_streak', name: 'Hot Shoe', desc: 'Win 7 blackjack hands in a row', xp: 50 },
  { id: 'bj_whale', name: 'Whale', desc: 'Win $10,000+ on one blackjack hand', xp: 50 },
  // hidden: secret until unlocked
  { id: 'h_deadman', name: "Dead Man's Hand", desc: 'Win with two pair, Aces and Eights', xp: 60, hidden: true },
  { id: 'h_bubble', name: 'Bubble Boy', desc: 'Finish 4th in a Sit & Go, one spot from the money', xp: 30, hidden: true },
  { id: 'h_quadsbeat', name: 'Cooler', desc: 'Lose a hand while holding four of a kind', xp: 80, hidden: true },
  { id: 'h_brick', name: 'Paper Thin', desc: 'Win a showdown with just a high card', xp: 40, hidden: true },
  { id: 'h_insurance', name: 'Insurance Fraud', desc: 'Win an insurance bet at blackjack', xp: 30, hidden: true },
  { id: 'h_dealerbust3', name: 'Dealer Meltdown', desc: 'See the dealer bust 3 hands in a row', xp: 40, hidden: true },
  { id: 'h_zero', name: 'Green Zero', desc: 'Hit the zero at roulette', xp: 50, hidden: true },
  { id: 'h_royalvp', name: 'Royal Treatment', desc: 'Hit a royal flush in video poker', xp: 300, hidden: true },
  { id: 'h_tie', name: 'Tied Up', desc: 'Win a Tie bet at baccarat', xp: 40, hidden: true },
  { id: 'h_broke', name: 'Rock Bottom', desc: 'Drop to under $100', xp: 20, hidden: true },
  { id: 'h_comeback_sng', name: 'Phoenix', desc: 'Win a Sit & Go after falling under 300 chips', xp: 120, hidden: true },
  { id: 'h_sidebet', name: 'Side Hustle', desc: 'Hit a 25:1 or better blackjack side bet', xp: 60, hidden: true },
  { id: 'h_freespins', name: 'Free Ride', desc: 'Trigger free spins on a video slot', xp: 30, hidden: true },
  { id: 'h_mines', name: 'Minesweeper', desc: 'Cash out at ×50 or more in Mines', xp: 80, hidden: true },
  { id: 'h_hilo', name: 'Fortune Teller', desc: 'Guess 8 Hi-Lo cards in a row', xp: 80, hidden: true },
  { id: 'h_crash', name: 'To the Moon', desc: 'Cash out of Crash at 20× or more', xp: 80, hidden: true },
  { id: 'h_dice', name: 'Long Shot', desc: 'Win a Dice roll with a 2% chance', xp: 80, hidden: true },
  { id: 'h_wheel', name: 'Big Spender', desc: 'Hit ★48× on the Big Wheel', xp: 80, hidden: true },
  { id: 'h_tower', name: 'Top of the World', desc: 'Reach the top of an Expert tower', xp: 100, hidden: true },
  { id: 'h_sicbo', name: 'Triple Threat', desc: 'Win an Any Triple bet in Sic Bo', xp: 80, hidden: true },
  { id: 'h_derby', name: 'Longshot Larry', desc: 'Win on a horse paying 15× or more', xp: 80, hidden: true },
  { id: 'h_scratch', name: 'Scratch That', desc: 'Win 50× or more on a scratch ticket', xp: 80, hidden: true },
  { id: 'h_plinko', name: 'Edge Lord', desc: 'Land a 100×+ slot in Plinko', xp: 120, hidden: true },
  { id: 'h_war', name: 'Warlord', desc: 'Win 10 hands of Casino War in a row', xp: 100, hidden: true },
  { id: 'h_keno', name: 'Keno King', desc: 'Catch all of 7+ keno numbers', xp: 150, hidden: true },
  { id: 'h_jackpot', name: 'Jackpot!', desc: 'Hit 7-7-7 or WILD-WILD-WILD on the slots', xp: 100, hidden: true },
  { id: 'h_7deuce_ai', name: 'Hammer Time', desc: 'Win an all-in showdown holding 7-2', xp: 150, hidden: true },
  // social & misc
  { id: 'online', name: 'Social Butterfly', desc: 'Play a hand online', xp: 15 },
  { id: 'chat', name: 'Table Talk', desc: 'Send a chat message', xp: 5 },
  { id: 'night_owl', name: 'Night Owl', desc: 'Play a hand between 2am and 5am', xp: 15 },
];

const CHALLENGES = [
  { id: 'pots5', desc: 'Win 5 poker pots', event: 'potWon', goal: 5, reward: 1500 },
  { id: 'pots12', desc: 'Win 12 poker pots', event: 'potWon', goal: 12, reward: 4000 },
  { id: 'hands25', desc: 'Play 25 poker hands', event: 'pokerHand', goal: 25, reward: 1500 },
  { id: 'sd3', desc: 'Win 3 showdowns', event: 'showdownWon', goal: 3, reward: 2000 },
  { id: 'bj10', desc: 'Play 10 blackjack hands', event: 'bjHand', goal: 10, reward: 1000 },
  { id: 'bjwin5', desc: 'Win 5 blackjack hands', event: 'bjWin', goal: 5, reward: 2000 },
  { id: 'slot20', desc: 'Spin the slots 20 times', event: 'slotRound', goal: 20, reward: 1000 },
  { id: 'rou10', desc: 'Play 10 roulette spins', event: 'rouRound', goal: 10, reward: 1000 },
  { id: 'bac10', desc: 'Play 10 baccarat coups', event: 'bacRound', goal: 10, reward: 1000 },
  { id: 'vp15', desc: 'Play 15 video poker hands', event: 'vpRound', goal: 15, reward: 1000 },
  { id: 'sng1', desc: 'Play a Sit & Go or Spin & Go', event: 'sngPlayed', goal: 1, reward: 1500 },
  { id: 'itm1', desc: 'Finish in the money in a tournament', event: 'sngCash', goal: 1, reward: 3000 },
  { id: 'casino3', desc: 'Win 3 rounds of any casino game', event: 'casinoWin', goal: 3, reward: 1500 },
];

const TITLES = [[1, 'Fish'], [3, 'Rookie'], [6, 'Regular'], [10, 'Grinder'], [15, 'Card Sharp'], [21, 'Shark'], [28, 'High Roller'], [36, 'Legend'], [45, 'Poker God']];

function levelFor(xp) { return Math.floor(Math.sqrt(xp / 25)) + 1; }
function xpForLevel(l) { return 25 * (l - 1) * (l - 1); }
function titleFor(level) { let t = TITLES[0][1]; for (const [l, n] of TITLES) if (level >= l) t = n; return t; }

const freshStats = () => ({
  hands: 0, handsWon: 0, showdowns: 0, showdownsWon: 0, biggestPot: 0, bestHand: null, bestHandCat: -1,
  netWon: 0, sngPlayed: 0, sngWins: 0, sngCashes: 0, sessions: 0, playMs: 0, onlineHands: 0, maxBankroll: START_BANKROLL,
  allIns: 0, allInsWon: 0, folds: 0, knockouts: 0,
});

class Profile {
  constructor() {
    this.listeners = [];
    this._load(readJSON(PROFILE) || {});
    this.restored = 0;
    // crash-safe: chips left on a table last session go back to the bankroll
    if (this.inPlay > 0) { this.restored = this.inPlay; this.bankroll += this.inPlay; this.inPlay = 0; this.save(); }
  }
  _load(d) {
    this.resetId = d.resetId || null;
    this.bankroll = d.bankroll != null ? d.bankroll : START_BANKROLL;
    this.inPlay = d.inPlay || 0;
    this.xp = d.xp || 0;
    this.stats = Object.assign(freshStats(), d.stats || {});
    this.achievements = d.achievements || {};
    this.history = d.history || [];
    this.lastRefill = d.lastRefill || null;
    this.lastBonus = d.lastBonus || null;
    this.gifts = d.gifts || [];
    this.streak = d.streak || 0;
    this.challenges = d.challenges || null;
  }
  // Chips granted from outside the game (gifts.json): applied once each, by id.
  claimGifts() {
    const list = readJSON(GIFTS);
    if (!Array.isArray(list)) return 0;
    let total = 0;
    for (const g of list) {
      if (!g || !g.id || this.gifts.includes(g.id) || !(g.amount > 0)) continue;
      this.gifts.push(g.id);
      this.bankroll += g.amount; total += g.amount;
      for (const fn of this.listeners) fn({ type: 'gift', amount: g.amount, note: g.note || 'From the house' });
    }
    if (total) this._write();
    return total;
  }
  onUnlock(fn) { this.listeners.push(fn); }
  save() {
    // If the save was reset elsewhere (another window, or a reset), adopt it
    // instead of writing stale progress back over it.
    const disk = readJSON(PROFILE);
    if (disk && disk.resetId && disk.resetId !== this.resetId) { this._load(disk); return; }
    this._write();
    this.claimGifts();
  }
  _write() {
    writeJSON(PROFILE, { resetId: this.resetId, bankroll: this.bankroll, inPlay: this.inPlay, xp: this.xp, stats: this.stats, achievements: this.achievements, history: this.history.slice(-30), lastRefill: this.lastRefill, lastBonus: this.lastBonus, gifts: this.gifts.slice(-200), streak: this.streak, challenges: this.challenges, savedAt: Date.now() });
  }
  get level() { return levelFor(this.xp); }
  get title() { return titleFor(this.level); }
  levelProgress() { const l = this.level, a = xpForLevel(l), b = xpForLevel(l + 1); return { level: l, frac: (this.xp - a) / (b - a), toNext: b - this.xp }; }
  addXp(n) {
    const before = this.level;
    this.xp += n;
    if (this.level > before) {
      const reward = this.level * 500;
      this.bankroll += reward;
      for (const fn of this.listeners) fn({ type: 'level', level: this.level, title: this.title, reward });
    }
  }
  // ── daily challenges: 3 per day, picked from the date ──
  ensureChallenges() {
    const today = new Date().toLocaleDateString('en-CA');
    if (this.challenges && this.challenges.date === today) return this.challenges;
    let h = 0; for (const c of today) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pool = CHALLENGES.slice();
    const list = [];
    while (list.length < 3 && pool.length) { h = (h * 1103515245 + 12345) >>> 0; list.push(pool.splice(h % pool.length, 1)[0]); }
    this.challenges = { date: today, list: list.map(c => ({ id: c.id, desc: c.desc, event: c.event, goal: c.goal, reward: c.reward, progress: 0, done: false })) };
    return this.challenges;
  }
  event(name, n = 1) {
    const ch = this.ensureChallenges();
    for (const c of ch.list) {
      if (c.done || c.event !== name) continue;
      c.progress = Math.min(c.goal, c.progress + n);
      if (c.progress >= c.goal) {
        c.done = true; this.bankroll += c.reward; this.addXp(15);
        for (const fn of this.listeners) fn({ type: 'challenge', c });
      }
    }
  }
  unlock(id) {
    if (this.achievements[id]) return false;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return false;
    this.achievements[id] = Date.now();
    for (const fn of this.listeners) fn({ type: 'achievement', ach: a });
    this.addXp(a.xp);
    return true;
  }
  checkBankroll() {
    const b = this.bankroll + this.inPlay;
    if (b < 100) this.unlock('h_broke');
    this.stats.maxBankroll = Math.max(this.stats.maxBankroll, b);
    if (b >= 50000) this.unlock('bank_50k');
    if (b >= 250000) this.unlock('bank_250k');
    if (b >= 1000000) this.unlock('bank_1m');
  }
  // Once per calendar day (after midnight): if you ended the day under $10,000 you're
  // topped back up to $10,000, plus a small login bonus.
  dailyCheck() {
    const today = new Date().toLocaleDateString('en-CA');
    const out = [];
    if (this.lastRefill !== today) {
      const firstEver = this.lastRefill === null && this.lastBonus === null;
      this.lastRefill = today;
      if (!firstEver && this.bankroll + this.inPlay < START_BANKROLL) {
        const was = this.bankroll + this.inPlay;
        this.bankroll = START_BANKROLL - this.inPlay;
        out.push(['New day, fresh stack', `You ended yesterday with $${was.toLocaleString('en-US')}: back up to $${START_BANKROLL.toLocaleString('en-US')}`]);
      }
    }
    if (this.lastBonus !== today) {
      const first = this.lastBonus === null;
      const yesterday = new Date(Date.now() - 86400000).toLocaleDateString('en-CA');
      this.streak = this.lastBonus === yesterday ? Math.min(30, (this.streak || 1) + 1) : 1;
      this.lastBonus = today;
      if (!first) {
        const bonus = 1000 * Math.min(7, this.streak);
        this.bankroll += bonus;
        out.push([this.streak > 1 ? `${this.streak}-day streak!` : 'Daily bonus', `+$${bonus.toLocaleString('en-US')} for showing up${this.streak < 7 ? ' · come back tomorrow for more' : ' · max streak bonus!'}`]);
      }
    }
    this.ensureChallenges();
    if (out.length) this.save();
    return out;
  }
  isBroke() { return this.bankroll + this.inPlay < 1000; }
  refillReady() { return this.lastRefill !== new Date().toLocaleDateString('en-CA'); }
  msToMidnight() { const n = new Date(); const m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return m - n; }
  unlockedCount() { return Object.keys(this.achievements).length; }
  reset() {
    this.resetId = require('crypto').randomBytes(6).toString('hex');
    this.bankroll = START_BANKROLL; this.inPlay = 0; this.xp = 0; this.stats = freshStats(); this.achievements = {}; this.history = []; this.lastRefill = null;
    this._write();
  }
}

module.exports = { Profile, ACHIEVEMENTS, START_BANKROLL, titleFor, levelFor, CHALLENGES };
