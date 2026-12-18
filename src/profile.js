'use strict';
// Persistent career: bankroll, XP/levels, stats, achievements.
const { readJSON, writeJSON, PROFILE, DIR } = require('./config');
const GIFTS = require('path').join(DIR, 'gifts.json');
// Public half of the gift-signing key. It can only CHECK signatures; the private half that makes them
// never leaves the owner's computer (~/.mini-poker-gift-key) and is not in the code or the npm package.
const GIFT_PUBLIC_KEY = 'MCowBQYDK2VwAyEAVC1hz6/vIquC9UkTCTrFCMLgR4/ktv+6unrs0XL136s=';
// Spin gifts sign their spin counts too, so a signed chip gift can't be edited into spins (or back).
const giftMessage = g => `mini-poker-gift|${g.id}|${g.amount}|${g.to}` + (g.spins || g.superSpins || g.megaSpins ? `|${g.spins || 0}|${g.superSpins || 0}` : '') + (g.megaSpins ? `|${g.megaSpins}` : '');
function giftValid(g, owner) {
  if (!g.sig || !g.to || !owner || g.to !== owner) return false;
  try {
    const c = require('crypto');
    const key = c.createPublicKey({ key: Buffer.from(GIFT_PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });
    return c.verify(null, Buffer.from(giftMessage(g)), key, Buffer.from(g.sig, 'base64'));
  } catch (e) { return false; }
}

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
  { id: 'spin_million', name: 'High Stakes', desc: 'Buy into a Million Spin', xp: 150 },
  { id: 'spin_million_win', name: 'Millionaire Maker', desc: 'Win a Million Spin', xp: 500 },
  { id: 'bounty_3', name: 'Bounty Hunter', desc: 'Knock out 3 players in one Bounty Sit & Go', xp: 120 },
  { id: 'bank_50k', name: 'Moving Up', desc: 'Grow your bankroll to 50,000', xp: 50 },
  { id: 'bank_250k', name: 'High Roller', desc: 'Grow your bankroll to 250,000', xp: 150 },
  { id: 'bank_1m', name: 'Millionaire', desc: 'Grow your bankroll to 1,000,000', xp: 500 },
  { id: 'yacht', name: 'Yacht Party', desc: "Sit down on the Billionaire's Yacht", xp: 100 },
  { id: 'tour_aurora', name: 'Northern Lights', desc: 'Sit down in The Aurora Room ($1M buy-in)', xp: 120 },
  { id: 'tour_castle', name: 'Lord of the Castle', desc: 'Sit down in Highland Castle ($5M buy-in)', xp: 175 },
  { id: 'tour_zeppelin', name: 'Cloud Nine', desc: 'Sit down in The Sky Zeppelin ($20M buy-in)', xp: 225 },
  { id: 'tour_deepsea', name: 'Deep Pockets', desc: 'Sit down in Deep Sea Dome ($100M buy-in)', xp: 275 },
  { id: 'tour_mars', name: 'Red Planet Roller', desc: 'Sit down in Mars Colony Casino ($500M buy-in)', xp: 325 },
  { id: 'tour_dubai', name: 'Sky High', desc: 'Sit down in the Dubai Sky Lounge ($2M buy-in)', xp: 150 },
  { id: 'tour_island', name: 'Island Life', desc: 'Sit down on the Private Island ($10M buy-in)', xp: 200 },
  { id: 'tour_gala', name: 'Gala Night', desc: 'Sit down at the Royal Gala ($40M buy-in)', xp: 250 },
  { id: 'tour_lunar', name: 'Moonshot', desc: 'Sit down at the Lunar Grand Casino ($200M buy-in)', xp: 300 },
  { id: 'tour_billion', name: 'Billion Club', desc: 'Sit down at the Billion Club ($1B buy-in)', xp: 400 },
  { id: 'tour_crown', name: 'Galaxy Crown', desc: 'Sit down at the Galaxy Crown ($5B buy-in)', xp: 500 },
  { id: 'bank_1b', name: 'Billionaire', desc: 'Reach a $1,000,000,000 bankroll', xp: 400 },
  { id: 'bank_10b', name: 'Ten Billion', desc: 'Reach a $10,000,000,000 bankroll', xp: 800 },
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
  // casino & crash
  { id: 'crash_50', name: 'Escape Velocity', desc: 'Cash out of Crash at 50× or more', xp: 150 },
  { id: 'crash_streak', name: 'Frequent Flyer', desc: 'Cash out of 10 Crash rounds in a row', xp: 60 },
  { id: 'casino_tour', name: 'Grand Tour', desc: 'Play every game in the casino at least once', xp: 100 },
  { id: 'casino_500', name: 'Casino Regular', desc: 'Play 500 casino rounds', xp: 75 },
  { id: 'casino_5000', name: 'House Favorite', desc: 'Play 5,000 casino rounds', xp: 300 },
  { id: 'casino_25k', name: 'Big Score', desc: 'Win $25,000+ on a single casino round', xp: 75 },
  { id: 'casino_250k', name: 'House Breaker', desc: 'Win $250,000+ on a single casino round', xp: 300 },
  // progression
  { id: 'level_5', name: 'High Five', desc: 'Reach level 5', xp: 20 },
  { id: 'level_10', name: 'Double Digits', desc: 'Reach level 10', xp: 50 },
  { id: 'level_25', name: 'Veteran', desc: 'Reach level 25', xp: 200 },
  { id: 'level_45', name: 'Ace of the Table', desc: 'Reach level 45', xp: 750 },
  { id: 'level_60', name: 'Seasoned Pro', desc: 'Reach level 60', xp: 1000 },
  { id: 'level_80', name: 'Poker God', desc: 'Reach level 80', xp: 1500 },
  { id: 'level_100', name: 'Triple Digits', desc: 'Reach level 100', xp: 2500 },
  { id: 'level_250', name: 'Quarter Thousand', desc: 'Reach level 250', xp: 3000 },
  { id: 'level_500', name: 'Halfway to Mythic', desc: 'Reach level 500', xp: 4000 },
  { id: 'level_750', name: 'The Long Road', desc: 'Reach level 750', xp: 5000 },
  { id: 'level_1000', name: 'Level 1000', desc: 'Reach level 1,000, the top of the ladder', xp: 10000 },
  { id: 'rank_silver', name: 'Silver Lining', desc: 'Reach the Silver rank', xp: 100 },
  { id: 'rank_gold', name: 'Gold Standard', desc: 'Reach the Gold rank', xp: 400 },
  { id: 'rank_platinum', name: 'Platinum Player', desc: 'Reach the Platinum rank', xp: 800 },
  { id: 'rank_diamond', name: 'Diamond Hands', desc: 'Reach the Diamond rank', xp: 1500 },
  { id: 'rank_master', name: 'Master of the Felt', desc: 'Reach the Master rank', xp: 2000 },
  { id: 'rank_grandmaster', name: 'Grandmaster', desc: 'Reach the Grandmaster rank', xp: 2500 },
  { id: 'rank_champion', name: 'Crowned Champion', desc: 'Reach the Champion rank', xp: 3000 },
  { id: 'rank_legend', name: 'Living Legend', desc: 'Reach the Legend rank', xp: 4000 },
  { id: 'rank_mythic', name: 'Mythic', desc: 'Reach the Mythic rank at level 1,000', xp: 5000 },
  { id: 'hands_25', name: 'Warming Up', desc: 'Play 25 hands', xp: 15 },
  { id: 'hands_25000', name: 'Marathon', desc: 'Play 25,000 hands', xp: 1500 },
  { id: 'wins_100', name: 'Pot Collector', desc: 'Win 100 pots', xp: 75 },
  { id: 'wins_1000', name: 'Chip Magnet', desc: 'Win 1,000 pots', xp: 400 },
  { id: 'mega_spin', name: 'Mega Moment', desc: 'Spin the mega wheel', xp: 50 },
  { id: 'streak_14', name: 'Two Weeks Strong', desc: 'Log in 14 days in a row', xp: 150 },
  { id: 'dailies_100', name: 'Clockwork', desc: 'Complete 100 daily challenges', xp: 400 },
  { id: 'ach_90', name: 'Trophy Room', desc: 'Unlock 90 achievements', xp: 800 },
  { id: 'crew_join', name: 'Band Together', desc: 'Join or start a crew', xp: 50 },
  { id: 'crew_5', name: 'Squad Goals', desc: 'Be in a crew with 5 or more members', xp: 250 },
  { id: 'prestige_1', name: 'Born Again', desc: 'Prestige for the first time (level 100, then start over)', xp: 100 },
  { id: 'prestige_5', name: 'Five Star', desc: 'Reach prestige 5', xp: 500 },
  { id: 'prestige_10', name: 'Maxed Out', desc: 'Reach prestige 10, the highest there is', xp: 2000 },
  { id: 'hands_10000', name: 'Iron Man', desc: 'Play 10,000 hands', xp: 600 },
  { id: 'bank_10m', name: 'Ten Million Club', desc: 'Grow your bankroll to 10,000,000', xp: 1000 },
  { id: 'streak_7', name: 'Dedicated', desc: 'Log in 7 days in a row', xp: 75 },
  { id: 'streak_30', name: 'Devoted', desc: 'Log in 30 days in a row', xp: 300 },
  { id: 'daily_all', name: 'Overachiever', desc: 'Finish all 5 daily challenges in one day', xp: 50 },
  { id: 'dailies_25', name: 'Daily Grind', desc: 'Complete 25 daily challenges', xp: 150 },
  // academy
  { id: 'acad_first', name: 'Student', desc: 'Finish your first Academy lesson', xp: 15 },
  { id: 'acad_goal', name: 'Homework Done', desc: 'Hit your daily Academy goal', xp: 15 },
  { id: 'acad_streak7', name: 'On Fire', desc: 'Keep a 7-day Academy streak', xp: 75 },
  { id: 'acad_streak30', name: 'Unstoppable', desc: 'Keep a 30-day Academy streak', xp: 300 },
  { id: 'secret_all', name: 'Globetrotter', desc: 'Find all 10 hidden casinos', xp: 300 },
  { id: 'guest_1', name: 'Star Struck', desc: 'Knock out a special guest (★)', xp: 50 },
  { id: 'guest_10', name: 'Paparazzi', desc: 'Knock out 10 different special guests', xp: 200 },
  { id: 'guest_all', name: 'Hall of Fame', desc: 'Knock out all 20 special guests', xp: 500 },
  { id: 'acad_shark', name: 'Card Shark', desc: 'Reach a 1500 skill rating (Shark)', xp: 150 },
  { id: 'acad_grad', name: 'Graduate', desc: 'Finish every Academy lesson', xp: 250 },
  { id: 'ach_25', name: 'Collector', desc: 'Unlock 25 achievements', xp: 100 },
  { id: 'ach_60', name: 'Completionist', desc: 'Unlock 60 achievements', xp: 400 },
  { id: 'style', name: 'Fresh Look', desc: 'Equip an unlocked felt or card back', xp: 15 },
  { id: 'lucky_spin', name: 'Feeling Lucky', desc: 'Spin the daily lucky wheel', xp: 10 },
  // more hidden ones
  { id: 'h_crash_close', name: 'Threading the Needle', desc: 'Cash out of Crash within 3% of the crash point', xp: 100, hidden: true },
  { id: 'h_lucky7', name: 'Lucky Sevens', desc: 'Have a bankroll of exactly $77,777', xp: 77, hidden: true },
  { id: 'h_case_gold', name: 'Vault Breaker', desc: 'Pull a Legendary from a Vault Case', xp: 150, hidden: true },
  { id: 'h_limbo', name: 'Limbo Legend', desc: 'Win a Limbo round at 100× or more', xp: 120, hidden: true },
  { id: 'h_dt_tie', name: 'Mirror Match', desc: 'Win a tie bet in Dragon Tiger', xp: 60, hidden: true },
  { id: 'h_reddog', name: 'Thread the Needle', desc: 'Win Red Dog on a one-rank spread', xp: 60, hidden: true },
  { id: 'h_jackpot_spin', name: 'Wheel Winner', desc: 'Win the top prize on the daily lucky wheel', xp: 100, hidden: true },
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
  { id: 'casino10', desc: 'Win 10 rounds of any casino game', event: 'casinoWin', goal: 10, reward: 3500 },
  { id: 'crash10', desc: 'Fly 10 rounds of Crash', event: 'crashRound', goal: 10, reward: 1000 },
  { id: 'crash3x', desc: 'Cash out of Crash at 3× or more, 3 times', event: 'crash3x', goal: 3, reward: 2500 },
  { id: 'mines10', desc: 'Play 10 rounds of Mines', event: 'minesRound', goal: 10, reward: 1000 },
  { id: 'plinko25', desc: 'Drop 25 Plinko balls', event: 'plinkoRound', goal: 25, reward: 1000 },
  { id: 'dice20', desc: 'Roll the dice 20 times', event: 'diceRound', goal: 20, reward: 1000 },
  { id: 'keno10', desc: 'Play 10 keno draws', event: 'kenoRound', goal: 10, reward: 1000 },
  { id: 'hilo10', desc: 'Play 10 rounds of Hi-Lo', event: 'hiloRound', goal: 10, reward: 1000 },
  { id: 'tower10', desc: 'Climb the tower 10 times', event: 'towerRound', goal: 10, reward: 1000 },
  { id: 'derby5', desc: 'Bet on 5 Derby races', event: 'derbyRound', goal: 5, reward: 1000 },
  { id: 'scratch10', desc: 'Scratch 10 tickets', event: 'scratchRound', goal: 10, reward: 1000 },
  { id: 'wheel10', desc: 'Spin the Big Wheel 10 times', event: 'wheelRound', goal: 10, reward: 1000 },
  { id: 'sicbo10', desc: 'Play 10 Sic Bo rolls', event: 'sicboRound', goal: 10, reward: 1000 },
  { id: 'games4', desc: 'Play 4 different casino games', event: 'newGameToday', goal: 4, reward: 2500 },
  // bigger ones
  { id: 'pots25', desc: 'Win 25 poker pots', event: 'potWon', goal: 25, reward: 10000 },
  { id: 'hands60', desc: 'Play 60 poker hands', event: 'pokerHand', goal: 60, reward: 5000 },
  { id: 'sd8', desc: 'Win 8 showdowns', event: 'showdownWon', goal: 8, reward: 7500 },
  { id: 'bjwin12', desc: 'Win 12 blackjack hands', event: 'bjWin', goal: 12, reward: 6000 },
  { id: 'casino25', desc: 'Win 25 rounds of any casino game', event: 'casinoWin', goal: 25, reward: 9000 },
  { id: 'sng3', desc: 'Play 3 tournaments', event: 'sngPlayed', goal: 3, reward: 6000 },
  { id: 'itm2', desc: 'Finish in the money in 2 tournaments', event: 'sngCash', goal: 2, reward: 9000 },
  { id: 'games7', desc: 'Play 7 different casino games', event: 'newGameToday', goal: 7, reward: 7500 },
  // new kinds
  { id: 'wheel3', desc: 'Spin any prize wheel 3 times', event: 'wheelSpin', goal: 3, reward: 3000 },
  { id: 'guest1', desc: 'Knock out a special guest (★)', event: 'guestKO', goal: 1, reward: 15000 },
  { id: 'bounty3', desc: 'Knock out 3 players in Bounty Sit & Gos', event: 'bountyKO', goal: 3, reward: 8000 },
  { id: 'crash3x6', desc: 'Cash out of Crash at 3× or more, 6 times', event: 'crash3x', goal: 6, reward: 6000 },
];
const DAILY_COUNT = 5;

// Cosmetics: felts and card backs earned by levelling up or by achievements.
// Equip them in Profile → Unlockables; they then replace each venue's own look.
const UNLOCKS = [
  { kind: 'felt', key: 'emerald', level: 1 }, { kind: 'felt', key: 'royal', level: 2 }, { kind: 'felt', key: 'forest', level: 3 },
  { kind: 'felt', key: 'teal', level: 5 }, { kind: 'felt', key: 'crimson', level: 7 }, { kind: 'felt', key: 'violet', level: 9 },
  { kind: 'felt', key: 'midnight', level: 12 }, { kind: 'felt', key: 'sand', level: 15 }, { kind: 'felt', key: 'charcoal', level: 18 },
  { kind: 'felt', key: 'burgundy', level: 22 }, { kind: 'felt', key: 'rose', level: 26 }, { kind: 'felt', key: 'arctic', ach: 'crash_50' },
  { kind: 'felt', key: 'gilded', ach: 'royal' }, { kind: 'felt', key: 'obsidian', ach: 'bank_1m' }, { kind: 'felt', key: 'nebula', ach: 'ach_60' },
  { kind: 'back', key: 'crimson', level: 1 }, { kind: 'back', key: 'royal', level: 2 }, { kind: 'back', key: 'emerald', level: 4 },
  { kind: 'back', key: 'carbon', level: 6 }, { kind: 'back', key: 'sunset', level: 8 }, { kind: 'back', key: 'ocean', level: 11 },
  { kind: 'back', key: 'ruby', level: 14 }, { kind: 'back', key: 'gold', level: 17 }, { kind: 'back', key: 'onyx', level: 20 },
  { kind: 'back', key: 'neon', level: 24 }, { kind: 'back', key: 'inferno', ach: 'h_crash' }, { kind: 'back', key: 'jade', ach: 'sng_5' },
  { kind: 'felt', key: 'diamond', supporter: true }, { kind: 'felt', key: 'aurora', supporter: true }, { kind: 'felt', key: 'noir', supporter: true }, { kind: 'felt', key: 'royale', supporter: true },
  { kind: 'back', key: 'vip', supporter: true }, { kind: 'back', key: 'holo', supporter: true }, { kind: 'back', key: 'midnightstar', supporter: true }, { kind: 'back', key: 'emberdeck', supporter: true },
  { kind: 'back', key: 'tide', level: 28 }, { kind: 'back', key: 'koi', level: 32 }, { kind: 'back', key: 'sunburst', level: 36 }, { kind: 'back', key: 'mint', level: 40 },
  { kind: 'back', key: 'cobalt', level: 45 }, { kind: 'back', key: 'circuit', ach: 'bank_1m' }, { kind: 'back', key: 'starlight', ach: 'tour_lunar' }, { kind: 'back', key: 'baroque', ach: 'tour_gala' },
  { kind: 'back', key: 'billionaire', ach: 'bank_1b' }, { kind: 'back', key: 'shark', ach: 'acad_shark' },
  { kind: 'felt', key: 'mint', level: 30 }, { kind: 'felt', key: 'plum', level: 34 }, { kind: 'felt', key: 'copper', level: 38 }, { kind: 'felt', key: 'slate', level: 42 },
  { kind: 'felt', key: 'emeraldvip', ach: 'bank_10b' }, { kind: 'felt', key: 'ocean2', ach: 'tour_island' },
  { kind: 'back', key: 'luckystar', wheel: 'lucky' }, { kind: 'felt', key: 'jackpot', wheel: 'super' }, // only from the wheels
  // levels 50 to 100, prestige and the newer achievements
  { kind: 'felt', key: 'sapphire', level: 50 }, { kind: 'back', key: 'phoenix', level: 52 }, { kind: 'felt', key: 'tangerine', level: 55 }, { kind: 'back', key: 'tiger', level: 58 },
  { kind: 'felt', key: 'orchid', level: 60 }, { kind: 'back', key: 'frost', level: 65 }, { kind: 'felt', key: 'graphite', level: 70 }, { kind: 'back', key: 'velvet', level: 75 },
  { kind: 'felt', key: 'solarflare', level: 80 }, { kind: 'back', key: 'matrix', level: 90 }, { kind: 'felt', key: 'immortal', level: 100 },
  { kind: 'felt', key: 'starforged', ach: 'prestige_1' }, { kind: 'back', key: 'prism', ach: 'prestige_5' }, { kind: 'back', key: 'crownjewel', ach: 'prestige_10' },
  { kind: 'back', key: 'megastar', ach: 'mega_spin' }, { kind: 'felt', key: 'chipstack', ach: 'wins_1000' }, { kind: 'back', key: 'marathon', ach: 'hands_25000' },
  { kind: 'back', key: 'platinum', ach: 'hands_1000' }, { kind: 'back', key: 'galaxy', ach: 'ach_25' }, { kind: 'back', key: 'royalgold', ach: 'royal' },
];
const LUCKY_PRIZES = [500, 1000, 1500, 2500, 1000, 5000, 750, 2000, 10000, 1000, 3000, 50000];
// The super wheel: ten times the daily wheel, same layout (last slot is the 2% jackpot).
const SUPER_PRIZES = LUCKY_PRIZES.map(x => x * 10);
// Every 10th level also gives a super spin.
const SUPER_EVERY = 10;
// Mega wheel: three reels spin like a slot machine and each pays at least $50,000.
// Three of a kind doubles the total. One mega spin every MEGA_EVERY levels.
const MEGA_EVERY = 25;
const MEGA_REEL = [50000, 75000, 100000, 150000, 250000, 500000];
const MEGA_WEIGHTS = [30, 25, 20, 13, 9, 3];
function megaReel(rand = Math.random) {
  let r = rand() * MEGA_WEIGHTS.reduce((a, b) => a + b, 0);
  for (let i = 0; i < MEGA_REEL.length; i++) { r -= MEGA_WEIGHTS[i]; if (r < 0) return i; }
  return 0;
}
// Some slots give something other than chips. A cosmetic you already own pays DUPE_CHIPS instead.
const WHEEL_ITEMS = {
  lucky: { 2: { spins: 1, label: '+1 SPIN' }, 6: { xp: 250, label: '+250 XP' }, 9: { unlock: 'back:luckystar', label: '★ BACK' } },
  super: { 2: { superSpins: 1, label: '+1 SUPER' }, 6: { xp: 2500, label: '+2.5K XP' }, 9: { unlock: 'felt:jackpot', label: '★ FELT' } },
};
const DUPE_CHIPS = { lucky: 5000, super: 50000 };
// Spin shop: buy wheel spins with chips (never real money). Priced about ten times what a spin pays
// on average (lucky ~$5K, super ~$50K, mega ~$345K), so buying spins always costs chips over time.
// Each one bought doubles the price for the rest of the day, and you can buy 5 of each per day.
const SPIN_SHOP = { lucky: 50000, super: 500000, mega: 5000000 };
const SPIN_SHOP_DAILY = 5;

const TITLES = [[1, 'Fish'], [3, 'Rookie'], [6, 'Regular'], [10, 'Grinder'], [15, 'Card Sharp'], [21, 'Shark'], [28, 'High Roller'], [36, 'Legend'], [45, 'Ace'], [55, 'Whale'], [65, 'Hall of Famer'], [80, 'Poker God'], [100, 'Immortal'], [150, 'Titan'], [250, 'Demigod'], [400, 'Celestial'], [550, 'Eternal'], [700, 'Cosmic'], [850, 'Transcendent'], [1000, 'The One']];

// XP per round by game: quick-fire games earn much less than slow table games
const CASINO_XP_RATE = { cases: 0.06, limbo: 0.12, dt: 0.4, reddog: 0.6, plinko: 0.06, dice: 0.12, hilo: 0.15, keno: 0.2, mines: 0.2, crash: 0.25, tower: 0.25, scratch: 0.25, slot: 0.2, wheel: 0.3, rou: 0.5, sicbo: 0.4, war: 0.4, bac: 0.6, tcp: 0.7, vp: 0.5, derby: 0.6, bjo: 0.8, blackjack: 0.8 };
const CASINO_XP_DAY = 120;
const LEVEL_MILESTONES = [5, 10, 25, 45, 60, 80, 100, 250, 500, 750, 1000];
// Ranks: ten tiers across the 1,000 levels, each split into divisions III, II and I
// (Mythic, at level 1,000, is one rank on its own). A new division pays a super spin,
// a new tier a mega spin.
const MAX_LEVEL = 1000;
const RANK_TIERS = [
  { id: 'bronze', name: 'Bronze', from: 1, color: [205, 127, 50] }, { id: 'silver', name: 'Silver', from: 25, color: [200, 205, 215] },
  { id: 'gold', name: 'Gold', from: 75, color: [255, 204, 92] }, { id: 'platinum', name: 'Platinum', from: 150, color: [120, 230, 220] },
  { id: 'diamond', name: 'Diamond', from: 250, color: [110, 180, 255] }, { id: 'master', name: 'Master', from: 400, color: [190, 120, 255] },
  { id: 'grandmaster', name: 'Grandmaster', from: 550, color: [255, 90, 120] }, { id: 'champion', name: 'Champion', from: 700, color: [255, 150, 60] },
  { id: 'legend', name: 'Legend', from: 850, color: [255, 230, 120] }, { id: 'mythic', name: 'Mythic', from: 1000, color: [255, 120, 220] },
];
function rankFor(level) {
  level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level) || 1));
  let t = 0;
  while (t + 1 < RANK_TIERS.length && level >= RANK_TIERS[t + 1].from) t++;
  const tier = RANK_TIERS[t];
  if (tier.id === 'mythic') return { tier: t, div: 0, id: tier.id, name: tier.name, color: tier.color, index: t * 3, nextAt: null };
  const end = RANK_TIERS[t + 1].from, span = end - tier.from, d = Math.min(2, Math.floor((level - tier.from) * 3 / span)); // 0 = III … 2 = I
  const nextAt = d < 2 ? tier.from + Math.ceil(span * (d + 1) / 3) : end;
  return { tier: t, div: d, id: tier.id, name: `${tier.name} ${['III', 'II', 'I'][d]}`, color: tier.color, index: t * 3 + d, nextAt };
}
// Prestige: at level 100 you can start the climb again from level 1. You keep your chips,
// achievements and unlocks, earn PRESTIGE_XP more XP per prestige, and every level pays
// its chips and spins again. Up to PRESTIGE_MAX times.
const PRESTIGE_LEVEL = 100, PRESTIGE_MAX = 10, PRESTIGE_XP = 0.1;
// Crew perks: +5% XP in any crew, +1% per extra member up to +10%; crews of 2+ get a daily
// lucky spin and super spin. No chips are paid directly, so a crew can't be farmed for money.
const crewXpBonus = members => (members >= 1 ? Math.min(0.10, 0.05 + 0.01 * (members - 1)) : 0);
const CREW_DAILY = { spins: 1, superSpins: 1, minMembers: 2 };
// each star: MEGA spins (one more per star), 10 super spins a star, and its own chip set
const prestigeReward = p => ({ megaSpins: 1 + p, superSpins: 10 * p, chipSet: 'star' + p });
// Collectible chip sets (colours in ui/theme.js CHIPSETS). Earned by level, prestige star or achievement.
const CHIP_SETS = [
  { key: 'ruby', level: 20 }, { key: 'jade', level: 40 }, { key: 'midnight', level: 120 }, { key: 'aurora', level: 200 }, { key: 'neon', level: 300 },
  { key: 'lava', level: 450 }, { key: 'glacier', level: 600 }, { key: 'bullion', level: 800 }, { key: 'cosmic', level: 1000 },
  ...Array.from({ length: 10 }, (_, i) => ({ key: 'star' + (i + 1), prestige: i + 1 })),
  { key: 'goldrank', ach: 'rank_gold' }, { key: 'diamondrank', ach: 'rank_diamond' }, { key: 'mythicrank', ach: 'rank_mythic' }, { key: 'royalflush', ach: 'royal' }, { key: 'crewcolors', ach: 'crew_join' }, { key: 'vault', ach: 'h_case_gold' },
];
// Level curve: reaching level L takes 10·n² + 40·n XP (n = L − 1). Early levels come every
// few dozen hands; level 45 takes under half the XP the old 25·n² curve needed.
// After level 100 every level costs the same LATE_STEP XP, up to MAX_LEVEL.
const LATE_STEP = 2010, XP_100 = 10 * 99 * 99 + 40 * 99;
function xpForLevel(l) { if (l > 100) return XP_100 + (Math.min(l, MAX_LEVEL) - 100) * LATE_STEP; const n = Math.max(0, l - 1); return 10 * n * n + 40 * n; }
function levelFor(xp) {
  xp = Math.max(0, xp || 0);
  if (xp >= XP_100) return Math.min(MAX_LEVEL, 100 + Math.floor((xp - XP_100) / LATE_STEP));
  let n = Math.max(0, Math.floor((Math.sqrt(1600 + 40 * Math.max(0, xp || 0)) - 40) / 20));
  while (xpForLevel(n + 2) <= xp) n++;          // guard against float rounding either way
  while (n > 0 && xpForLevel(n + 1) > xp) n--;
  return n + 1;
}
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
    this.lastSpin = d.lastSpin || null;
    this.lastCrewDay = d.lastCrewDay || null;
    this.crew = null; // { tag, members } from the server, not saved
    this.supporter = !!d.supporter;
    this.spins = d.spins || 0;           // banked lucky-wheel spins (from levels and gifts)
    this.superSpins = d.superSpins || 0; // banked super-wheel spins
    this.spinBackfill = !!d.spinBackfill;
    this.megaSpins = d.megaSpins || 0; // banked mega-wheel spins
    this.megaBackfill = !!d.megaBackfill;
    this.wheelItems = Array.isArray(d.wheelItems) ? d.wheelItems : []; // cosmetics won on the wheels
    this.spinShop = d.spinShop && typeof d.spinShop === 'object' ? d.spinShop : null; // spins bought today
    this.prestige = Math.max(0, Math.min(PRESTIGE_MAX, Math.floor(Number(d.prestige) || 0)));
    this.peakLevel = Math.max(0, Math.floor(Number(d.peakLevel) || 0)); // highest level before a prestige
    this.xpFrac = Number(d.xpFrac) || 0;
    this.savedTourney = d.savedTourney || null; // one saved Sit & Go, used up when resumed
    // Level-up spins are new: players who already had levels get one spin per level they've reached
    // (and a super spin per 10 levels), once.
    if (!this.spinBackfill) {
      this.spinBackfill = true;
      this.spins += this.level; this.superSpins += Math.floor(this.level / SUPER_EVERY);
      if (d.savedAt || d.xp) this._write();
    }
    // Mega spins are newer still: one per 25 levels already reached, once.
    if (!this.megaBackfill) {
      this.megaBackfill = true;
      this.megaSpins += Math.floor(this.level / MEGA_EVERY);
      if (d.savedAt || d.xp) this._write();
    }
    // The level curve got easier (v2): levels jumped because of that still pay their wheel
    // spins, once. Chips for those levels are not paid, so the change can't print money.
    this.curve2 = !!d.curve2;
    if (!this.curve2) {
      this.curve2 = true;
      const old = Math.floor(Math.sqrt(Math.max(0, this.xp) / 25)) + 1, now = this.level;
      if (now > old) {
        // the backfills above already counted the new level when they ran just now
        if (d.spinBackfill) { this.spins += now - old; this.superSpins += Math.floor(now / SUPER_EVERY) - Math.floor(old / SUPER_EVERY); }
        if (d.megaBackfill) this.megaSpins += Math.floor(now / MEGA_EVERY) - Math.floor(old / MEGA_EVERY);
        this.curveJump = { from: old, to: now }; // the menu can say why the level went up
      }
      this.checkLevels();
      if (d.savedAt || d.xp) this._write();
    }
  }
  get bestLevel() { return Math.max(this.level, this.peakLevel || 0); }
  canPrestige() { return this.level >= PRESTIGE_LEVEL && this.prestige < PRESTIGE_MAX; }
  // Start the climb again: level 1, one more prestige star. Chips, achievements and unlocks stay.
  doPrestige() {
    if (!this.canPrestige()) return null;
    this.peakLevel = Math.max(this.peakLevel || 0, this.level);
    this.prestige++; this.xp = 0; this.xpFrac = 0;
    const r = prestigeReward(this.prestige);
    this.megaSpins += r.megaSpins; this.superSpins += r.superSpins;
    for (const fn of this.listeners) fn({ type: 'prestige', prestige: this.prestige, reward: r });
    this.unlock('prestige_1');
    if (this.prestige >= 5) this.unlock('prestige_5');
    if (this.prestige >= 10) this.unlock('prestige_10');
    this.save();
    return r;
  }
  // ── unlockables ──
  hasUnlock(u) { return u.wheel ? this.wheelItems.includes(u.kind + ':' + u.key) : u.supporter ? !!this.supporter : u.ach ? !!this.achievements[u.ach] : this.bestLevel >= u.level; }
  unlockReq(u) { if (u.wheel) return u.wheel === 'super' ? 'Win it on the Super Wheel' : 'Win it on the Lucky Wheel'; if (u.supporter) return 'Supporter Pack: mini-poker.up.railway.app'; if (!u.ach) return `Reach level ${u.level}`; const a = ACHIEVEMENTS.find(x => x.id === u.ach); return a ? (a.hidden && !this.achievements[a.id] ? 'A hidden achievement' : `Achievement: ${a.name}`) : '?'; }
  crewXp() { return this.crew && this.crew.tag ? crewXpBonus(this.crew.members || 1) : 0; }
  // the server told us which crew we're in (tag '' = none)
  setCrew(tag, members) {
    this.crew = tag ? { tag, members: Math.max(1, members | 0) } : null;
    if (!this.crew) return;
    this.unlock('crew_join');
    if (this.crew.members >= 5) this.unlock('crew_5');
  }
  crewDailyReady() { return !!(this.crew && this.crew.members >= CREW_DAILY.minMembers) && this.lastCrewDay !== new Date().toLocaleDateString('en-CA'); }
  claimCrewDaily() {
    if (!this.crewDailyReady()) return null;
    this.lastCrewDay = new Date().toLocaleDateString('en-CA');
    this.spins += CREW_DAILY.spins; this.superSpins += CREW_DAILY.superSpins;
    this.save();
    return { spins: CREW_DAILY.spins, superSpins: CREW_DAILY.superSpins };
  }
  ownedUnlocks() { return UNLOCKS.filter(u => this.hasUnlock(u)).map(u => u.kind + ':' + u.key); }
  hasChipSet(c) { if (typeof c === 'string') c = CHIP_SETS.find(x => x.key === c); if (!c) return false; return c.prestige ? (this.prestige || 0) >= c.prestige : c.ach ? !!this.achievements[c.ach] : this.bestLevel >= c.level; }
  chipSetReq(c) { if (c.prestige) return `Reach prestige ${c.prestige} (✦${c.prestige})`; if (c.ach) { const a = ACHIEVEMENTS.find(x => x.id === c.ach); return a ? (a.hidden && !this.achievements[a.id] ? 'A hidden achievement' : `Achievement: ${a.name}`) : '?'; } return `Reach level ${c.level}`; }
  ownedChipSets() { return CHIP_SETS.filter(c => this.hasChipSet(c)).map(c => c.key); }
  // ── spin shop ──
  boughtToday(kind) { const s = this.spinShop; return s && s.date === new Date().toLocaleDateString('en-CA') ? s[kind] || 0 : 0; }
  spinPrice(kind) { return SPIN_SHOP[kind] * Math.pow(2, this.boughtToday(kind)); }
  buySpin(kind) {
    if (!SPIN_SHOP[kind]) return { ok: false, error: 'No such wheel' };
    const n = this.boughtToday(kind), price = this.spinPrice(kind);
    if (n >= SPIN_SHOP_DAILY) return { ok: false, error: `Sold out: ${SPIN_SHOP_DAILY} a day` };
    if (this.bankroll < price) return { ok: false, error: 'Not enough chips', price };
    const today = new Date().toLocaleDateString('en-CA');
    if (!this.spinShop || this.spinShop.date !== today) this.spinShop = { date: today };
    this.spinShop[kind] = n + 1;
    this.bankroll -= price; this.earned(-price);
    if (kind === 'mega') this.megaSpins++; else if (kind === 'super') this.superSpins++; else this.spins++;
    this.save();
    return { ok: true, price, next: this.spinPrice(kind), left: SPIN_SHOP_DAILY - n - 1 };
  }
  // ── daily lucky wheel ──
  dailyReady() { return this.lastSpin !== new Date().toLocaleDateString('en-CA'); }
  spinReady(kind) { return kind === 'mega' ? this.megaSpins > 0 : kind === 'super' ? this.superSpins > 0 : this.dailyReady() || this.spins > 0; }
  // Spins you can take right now on that wheel (the daily one counts as one)
  spinsLeft(kind) { return kind === 'mega' ? this.megaSpins : kind === 'super' ? this.superSpins : this.spins + (this.dailyReady() ? 1 : 0); }
  // Money won outside cash-game hands (tournaments, bounties, wheels, rewards) counts toward Net won.
  // The leaderboard adds up every stat ending in 'Net', so it lands in stats.otherNet. Gifts don't count.
  earned(amount) { amount = Math.round(Number(amount) || 0); if (amount) this.stats.otherNet = (this.stats.otherNet || 0) + amount; }
  // Spin all: use every spin on every wheel at once (prizes that give spins get used too)
  spinAll() {
    const r = { lucky: 0, super: 0, mega: 0, chips: 0, xp: 0, triples: 0, items: [] };
    for (let guard = 0; guard < 20000; guard++) {
      let kind = this.spinReady('lucky') ? 'lucky' : this.superSpins > 0 ? 'super' : this.megaSpins > 0 ? 'mega' : null;
      if (!kind) break;
      if (kind === 'mega') { const p = this.awardMega(this.takeMega()); r.mega++; r.chips += p.chips; if (p.triple) r.triples++; continue; }
      const i = this.takeSpin(kind), p = this.awardSpin(i, kind); r[kind]++;
      r.chips += p.chips || 0; r.xp += p.xp || 0; if (p.unlock) r.items.push(p.unlock);
    }
    return r;
  }
  // Mega wheel: spends a mega spin and returns the three reel stops (indexes into MEGA_REEL)
  takeMega() {
    if (this.megaSpins <= 0) return null;
    this.megaSpins--; this.save();
    return [megaReel(), megaReel(), megaReel()];
  }
  megaPrize(reels) {
    const sum = reels.reduce((a, i) => a + MEGA_REEL[i], 0), triple = reels[0] === reels[1] && reels[1] === reels[2];
    return { chips: triple ? sum * 2 : sum, triple };
  }
  awardMega(reels) {
    const p = this.megaPrize(reels);
    this.bankroll += p.chips; this.earned(p.chips); this.unlock('lucky_spin'); this.unlock('mega_spin');
    this.event('wheelSpin');
    this.checkBankroll(); this.save();
    return p;
  }
  takeSpin(kind) {
    if (!this.spinReady(kind)) return null;
    if (kind === 'super') this.superSpins--;
    else if (this.dailyReady()) this.lastSpin = new Date().toLocaleDateString('en-CA'); // the free daily spin goes first
    else this.spins--;
    const N = LUCKY_PRIZES.length, i = Math.random() < 0.02 ? N - 1 : Math.floor(Math.random() * (N - 1));
    this.save();
    return i;
  }
  // What landing on slot i of that wheel gives: { chips, spins, superSpins, xp, unlock, label }
  spinPrize(i, kind) {
    const k = kind === 'super' ? 'super' : 'lucky', item = WHEEL_ITEMS[k][i];
    if (!item) return { chips: (k === 'super' ? SUPER_PRIZES : LUCKY_PRIZES)[i] };
    if (item.unlock && this.wheelItems.includes(item.unlock)) return { chips: DUPE_CHIPS[k], dupe: item.unlock };
    return Object.assign({}, item);
  }
  awardSpin(i, kind) {
    const p = this.spinPrize(i, kind);
    if (p.chips) { this.bankroll += p.chips; this.earned(p.chips); }
    if (p.spins) this.spins += p.spins;
    if (p.superSpins) this.superSpins += p.superSpins;
    if (p.unlock) this.wheelItems.push(p.unlock);
    this.unlock('lucky_spin');
    if (i === LUCKY_PRIZES.length - 1) this.unlock('h_jackpot_spin');
    if (p.xp) this.addXp(p.xp);
    this.event('wheelSpin');
    this.checkBankroll(); this.save();
    return p;
  }
  // Chips granted from outside the game, applied once each, by id.
  // Gifts in gifts.json must be signed with the owner's private key (kept only on the owner's computer)
  // and addressed to this install, so nobody can write themselves free chips. Gifts fetched from the
  // official server are trusted (only the admin can create those).
  claimGifts(list = readJSON(GIFTS), { trusted = false } = {}) {
    if (!Array.isArray(list)) return 0;
    let total = 0, any = false;
    for (const g of list) {
      const spins = Math.max(0, Math.floor(Number(g && g.spins) || 0)), superSpins = Math.max(0, Math.floor(Number(g && g.superSpins) || 0)), megaSpins = Math.max(0, Math.floor(Number(g && g.megaSpins) || 0));
      if (!g || !g.id || this.gifts.includes(g.id) || !(g.amount > 0 || spins > 0 || superSpins > 0 || megaSpins > 0)) continue;
      // SSH players' gifts.json is written by the server and they can't edit it, so it's trusted
      if (!trusted && !process.env.HOLDEM_REMOTE && !giftValid(g, this.giftOwner)) continue;
      this.gifts.push(g.id);
      const amount = g.amount > 0 ? Math.floor(g.amount) : 0;
      this.bankroll += amount; total += amount; this.spins += spins; this.superSpins += superSpins; this.megaSpins += megaSpins; any = true;
      for (const fn of this.listeners) fn({ type: 'gift', amount, spins, superSpins, megaSpins, big: !!g.big, scratch: !!g.scratch, note: g.note || 'From the house' });
    }
    if (any) this._write();
    return total;
  }
  onUnlock(fn) { this.listeners.push(fn); }
  save() {
    // If the save was reset elsewhere (another window, or a reset), adopt it
    // instead of writing stale progress back over it.
    const disk = readJSON(PROFILE);
    if (disk && disk.resetId && disk.resetId !== this.resetId) { this._load(disk); return; }
    this.checkAll();
    this._write();
    this.claimGifts();
    this.checkNear();
  }
  // one heads-up per achievement when you're 90% of the way there
  checkNear() {
    const c = this.closestAchievement();
    if (!c || c.f < 0.9 || c.f >= 1) return;
    const seen = this.stats.nearSeen = this.stats.nearSeen || [];
    if (seen.includes(c.a.id)) return;
    seen.push(c.a.id);
    for (const fn of this.listeners) fn({ type: 'near', ach: c.a, cur: c.p[0], goal: c.p[1] });
  }
  _write() {
    writeJSON(PROFILE, { resetId: this.resetId, bankroll: this.bankroll, inPlay: this.inPlay, xp: this.xp, stats: this.stats, achievements: this.achievements, history: this.history.slice(-30), lastRefill: this.lastRefill, lastBonus: this.lastBonus, gifts: this.gifts.slice(-200), streak: this.streak, challenges: this.challenges, lastSpin: this.lastSpin, lastCrewDay: this.lastCrewDay, supporter: this.supporter, spins: this.spins, superSpins: this.superSpins, spinBackfill: this.spinBackfill, megaSpins: this.megaSpins, megaBackfill: this.megaBackfill, curve2: this.curve2, prestige: this.prestige, peakLevel: this.peakLevel, xpFrac: this.xpFrac, wheelItems: this.wheelItems, spinShop: this.spinShop, savedTourney: this.savedTourney, savedAt: Date.now() });
  }
  get level() { return levelFor(this.xp); }
  get title() { return titleFor(this.level); }
  get rank() { return rankFor(this.level); }
  get bestRank() { return rankFor(this.bestLevel); }
  levelProgress() { const l = this.level; if (l >= MAX_LEVEL) return { level: l, frac: 1, toNext: 0, max: true }; const a = xpForLevel(l), b = xpForLevel(l + 1); return { level: l, frac: (this.xp - a) / (b - a), toNext: b - this.xp }; }
  addXp(n) {
    const before = this.level;
    const boost = PRESTIGE_XP * (this.prestige || 0) + this.crewXp();
    if (n > 0 && boost > 0) { // prestige stars and crews earn more XP (fractions carry over)
      const g = n * (1 + boost) + (this.xpFrac || 0);
      n = Math.floor(g); this.xpFrac = g - n;
    }
    this.xp += n;
    if (this.level > before) {
      const reward = Math.min(this.level, 100) * 500; // $500 a level, at most $50,000 (no chip farming at level 900)
      this.bankroll += reward; this.earned(reward);
      // one lucky-wheel spin per level gained, and a super spin for every 10th level
      const gained = this.level - before, supers = Math.floor(this.level / SUPER_EVERY) - Math.floor(before / SUPER_EVERY);
      const megas = Math.floor(this.level / MEGA_EVERY) - Math.floor(before / MEGA_EVERY);
      this.spins += gained; this.superSpins += supers; this.megaSpins += megas;
      for (const fn of this.listeners) fn({ type: 'level', level: this.level, title: this.title, reward, spins: gained, superSpins: supers, megaSpins: megas });
      const r0 = rankFor(before), r1 = this.rank;
      if (r1.index > r0.index) {
        const tiers = r1.tier - r0.tier, divs = r1.index - r0.index - tiers;
        this.superSpins += divs; this.megaSpins += tiers;
        for (const fn of this.listeners) fn({ type: 'rank', rank: r1, superSpins: divs, megaSpins: tiers });
      }
      this.checkLevels();
    }
  }
  // Level milestones (also run on load, so players already past a new milestone get it)
  checkLevels() {
    for (const l of LEVEL_MILESTONES) if (this.level >= l) this.unlock('level_' + l);
    const best = rankFor(this.bestLevel || this.level);
    for (const t of RANK_TIERS.slice(1)) if (best.tier >= RANK_TIERS.indexOf(t)) this.unlock('rank_' + t.id);
  }
  // Casino XP. Rapid-fire games (Plinko drops a ball every half second) earn a small
  // fraction of a point per round, tiny bets earn nothing, and casino games together
  // give at most CASINO_XP_DAY a day, so levels come from poker, lessons and achievements.
  casinoXp(game, staked, net, base = 1) {
    const s = this.stats, today = new Date().toLocaleDateString('en-CA');
    if (s.cxDay !== today) { s.cxDay = today; s.cxToday = 0; }
    if (staked != null && staked < Math.max(10, (this.bankroll + staked) * 0.002)) return 0;
    let x = (CASINO_XP_RATE[game] != null ? CASINO_XP_RATE[game] : 0.6) * base * (net > 0 ? 1.5 : 1);
    if (staked != null && net >= staked * 20) x += 3; // a real hit still feels rewarding
    x = Math.min(x, CASINO_XP_DAY - s.cxToday);
    if (x <= 0) return 0;
    s.cxToday += x;
    s.cxFrac = (s.cxFrac || 0) + x;
    const whole = Math.floor(s.cxFrac);
    s.cxFrac -= whole;
    if (whole) this.addXp(whole);
    return x;
  }
  casinoXpLeft() { const s = this.stats; return s.cxDay === new Date().toLocaleDateString('en-CA') ? Math.max(0, CASINO_XP_DAY - (s.cxToday || 0)) : CASINO_XP_DAY; }
  // ── daily challenges: DAILY_COUNT per day, picked from the date ──
  ensureChallenges() {
    const today = new Date().toLocaleDateString('en-CA');
    if (this.challenges && this.challenges.date === today) {
      // saves from before there were 5 a day: top today's list up, keeping progress
      const ch = this.challenges;
      if (ch.list.length < DAILY_COUNT) {
        let h = ch.list.length * 7919; for (const c of today) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        const pool = CHALLENGES.filter(c => !ch.list.some(x => x.id === c.id));
        while (ch.list.length < DAILY_COUNT && pool.length) { h = (h * 1103515245 + 12345) >>> 0; const c = pool.splice(h % pool.length, 1)[0]; ch.list.push({ id: c.id, desc: c.desc, event: c.event, goal: c.goal, reward: c.reward, progress: 0, done: false }); }
      }
      return ch;
    }
    let h = 0; for (const c of today) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pool = CHALLENGES.slice();
    const list = [];
    while (list.length < DAILY_COUNT && pool.length) { h = (h * 1103515245 + 12345) >>> 0; list.push(pool.splice(h % pool.length, 1)[0]); }
    this.challenges = { date: today, list: list.map(c => ({ id: c.id, desc: c.desc, event: c.event, goal: c.goal, reward: c.reward, progress: 0, done: false })) };
    return this.challenges;
  }
  event(name, n = 1) {
    const ch = this.ensureChallenges();
    for (const c of ch.list) {
      if (c.done || c.event !== name) continue;
      c.progress = Math.min(c.goal, c.progress + n);
      if (c.progress >= c.goal) {
        c.done = true; this.bankroll += c.reward; this.earned(c.reward); this.addXp(15);
        this.stats.dailiesDone = (this.stats.dailiesDone || 0) + 1;
        for (const fn of this.listeners) fn({ type: 'challenge', c });
        if (ch.list.every(x => x.done)) this.unlock('daily_all');
        if (this.stats.dailiesDone >= 25) this.unlock('dailies_25');
        if (this.stats.dailiesDone >= 100) this.unlock('dailies_100');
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
    const n = this.unlockedCount();
    if (n >= 25) this.unlock('ach_25');
    if (n >= 60) this.unlock('ach_60');
    if (n >= 90) this.unlock('ach_90');
    return true;
  }
  checkBankroll() {
    const b = this.bankroll + this.inPlay;
    if (b < 100) this.unlock('h_broke');
    this.stats.maxBankroll = Math.max(this.stats.maxBankroll, b);
    if (b >= 1e9) this.unlock('bank_1b');
    if (b >= 1e10) this.unlock('bank_10b');
    if (b >= 50000) this.unlock('bank_50k');
    if (b >= 250000) this.unlock('bank_250k');
    if (b >= 1000000) this.unlock('bank_1m');
    if (b >= 10000000) this.unlock('bank_10m');
    if (this.bankroll === 77777) this.unlock('h_lucky7');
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
        this.bankroll += bonus; this.earned(bonus);
        if (this.streak >= 7) this.unlock('streak_7');
        if (this.streak >= 14) this.unlock('streak_14');
        if (this.streak >= 30) this.unlock('streak_30');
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
  // How far along a countable achievement is: [current, goal], or null for one-off feats.
  progressMap() {
    const s = this.stats, bank = Math.max(this.bankroll + this.inPlay, s.maxBankroll || 0); // reached once counts
    return {
      hands_25: [s.hands, 25], hands_100: [s.hands, 100], hands_1000: [s.hands, 1000], hands_5000: [s.hands, 5000], hands_10000: [s.hands, 10000], hands_25000: [s.hands, 25000],
      wins_100: [s.handsWon, 100], wins_1000: [s.handsWon, 1000],
      sng_5: [s.sngWins, 5],
      bank_50k: [bank, 5e4], bank_250k: [bank, 2.5e5], bank_1m: [bank, 1e6], bank_10m: [bank, 1e7],
      casino_500: [s.casinoRounds, 500], casino_5000: [s.casinoRounds, 5000],
      casino_25k: [s.casinoBiggest, 25000], casino_250k: [s.casinoBiggest, 250000],
      casino_tour: [require('./casino/base').TOUR.filter(g => (s.gamesPlayed || {})[g]).length, require('./casino/base').TOUR.length],
      bj_whale: [s.bjBiggestWin, 10000],
      crash_50: [Math.floor(s.crashBest || 0), 50], crash_streak: [s.crashStreak, 10],
      ...Object.fromEntries(LEVEL_MILESTONES.map(l => ['level_' + l, [this.level, l]])),
      ...Object.fromEntries(RANK_TIERS.slice(1).map(t => ['rank_' + t.id, [Math.min(this.bestLevel || this.level, t.from), t.from]])),
      streak_7: [this.streak, 7], streak_14: [this.streak, 14], streak_30: [this.streak, 30],
      dailies_25: [s.dailiesDone, 25], dailies_100: [s.dailiesDone, 100],
      ach_25: [this.unlockedCount(), 25], ach_60: [this.unlockedCount(), 60], ach_90: [this.unlockedCount(), 90], prestige_5: [this.prestige, 5], prestige_10: [this.prestige, 10],
    };
  }
  progressOf(id) {
    const P = this.progressMap()[id];
    if (!P) return null;
    return [Math.max(0, Math.min(P[1], Math.floor(Number(P[0]) || 0))), P[1]];
  }
  // Catch-up: unlock (and pay) every achievement whose goal is already met. Achievements are
  // normally unlocked the moment a number goes up, so without this a player already past a
  // goal when that achievement was added, or whose stats arrived from a synced or restored
  // save, would sit at 100% and never get it. Runs on every save.
  checkAll() {
    let n = 0;
    for (let pass = 0; pass < 3; pass++) { // unlocking pays XP, which can finish level and count goals too
      const M = this.progressMap(); let got = 0;
      for (const a of ACHIEVEMENTS) {
        const P = !this.achievements[a.id] && M[a.id];
        if (P && (Number(P[0]) || 0) >= P[1] && this.unlock(a.id)) got++;
      }
      this.checkLevels();
      n += got; if (!got) break;
    }
    return n;
  }
  // the locked (non-hidden) achievement you're closest to finishing
  closestAchievement() {
    let best = null;
    for (const a of ACHIEVEMENTS) {
      if (a.hidden || this.achievements[a.id]) continue;
      const p = this.progressOf(a.id);
      if (!p || !p[0]) continue;
      const f = p[0] / p[1];
      if (!best || f > best.f) best = { a, p, f };
    }
    return best;
  }
  reset() {
    this.resetId = require('crypto').randomBytes(6).toString('hex');
    this.bankroll = START_BANKROLL; this.inPlay = 0; this.xp = 0; this.stats = freshStats(); this.achievements = {}; this.history = []; this.savedTourney = null; this.prestige = 0; this.peakLevel = 0; this.xpFrac = 0; // wheel cosmetics are kept, like spins
    // lastRefill/lastSpin survive a reset: no fresh wheel spin per reset
    this._write();
  }
}

module.exports = { SPIN_SHOP, SPIN_SHOP_DAILY, giftValid, giftMessage, GIFT_PUBLIC_KEY, CASINO_XP_RATE, CASINO_XP_DAY, Profile, ACHIEVEMENTS, START_BANKROLL, titleFor, levelFor, CHALLENGES, UNLOCKS, LUCKY_PRIZES, SUPER_PRIZES, SUPER_EVERY, WHEEL_ITEMS, DUPE_CHIPS, MEGA_EVERY, MEGA_REEL, MEGA_WEIGHTS, DAILY_COUNT, TITLES, xpForLevel, LEVEL_MILESTONES, PRESTIGE_LEVEL, PRESTIGE_MAX, PRESTIGE_XP, prestigeReward, MAX_LEVEL, RANK_TIERS, rankFor, LATE_STEP, CHIP_SETS, crewXpBonus, CREW_DAILY };
