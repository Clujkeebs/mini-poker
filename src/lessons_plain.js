'use strict';
// The Academy lessons written for complete beginners: one idea per page, everyday words,
// every poker word explained the first time it shows up, examples instead of formulas.
// Each page is a list of lines (first line is the heading). Keep lines under ~60 characters.
module.exports = {
  l_words: [
    ['Welcome! Poker in one minute', '', 'Everyone gets 2 secret cards. Then 5 shared cards', 'are dealt in the middle for everyone to use.', '', 'Your hand = the best 5 cards you can make', 'from your 2 + the 5 shared ones.', '', 'Bet when you think you have the best hand.', 'Give up (fold) when you don\'t. That\'s it!'],
    ['The seats have names', '', 'The DEALER BUTTON is a white D that moves one seat', 'each hand. That seat acts last, which is the best seat.', '', 'The two seats after it pay small forced bets', 'before any cards, so there is always something to win:', '  SMALL BLIND (SB): half a bet', '  BIG BLIND (BB): one full bet'],
    ['Four rounds of betting', '', '1. PREFLOP: you only have your 2 cards.', '2. FLOP: 3 shared cards appear.', '3. TURN: a 4th shared card.', '4. RIVER: the 5th and last shared card.', '', 'People call these rounds "streets".'],
    ['What you can do on your turn', '', 'FOLD: throw your cards away and stop.', 'CHECK: pass, if nobody has bet yet.', 'CALL: put in the same amount as the last bet.', 'RAISE: bet more than the last bet.', '', 'Stuck on a word? Press W any time.'],
  ],
  l_rank: [
    ['Which hands win', '', 'Strongest to weakest:', ' 1. Royal flush    10 J Q K A, all one suit', ' 2. Straight flush five in a row, all one suit', ' 3. Four of a kind four cards the same (8 8 8 8)', ' 4. Full house     three + two (K K K 4 4)', ' 5. Flush          any five of one suit', ' 6. Straight       five in a row (5 6 7 8 9)', ' 7. Three of a kind  8. Two pair  9. Pair  10. High card'],
    ['Always your best FIVE cards', '', 'You have 7 cards to pick from: your 2 + the 5', 'shared ones. You use the best 5 and ignore the rest.', '', 'You can use both of your cards, one of them,', 'or even none, if the shared cards are best.'],
    ['When two players have the same thing', '', 'If both have a pair of Aces, the next highest card', 'decides. That extra card is called the KICKER.', '', 'Example: you have A K, they have A Q, and the board', 'is A 7 4 3 2. Both have a pair of Aces, but your', 'King beats their Queen, so you win.', '', 'If the best 5 cards are exactly the same: split the pot.'],
  ],
  l_show: [
    ['The showdown', '', 'If two or more players are still in after the last', 'bet, they show their cards. Best 5 cards wins.', '', 'This is called the SHOWDOWN.'],
    ['Three tricky showdowns', '', '1. The board is the best hand (like a straight on', '   the board): everyone ties and splits the pot.', '2. Same pair? The kicker (next card) decides.', '3. A-2-3-4-5 counts as a straight. The Ace can be', '   low. It\'s the lowest straight, called the WHEEL.'],
  ],
  l_pre1: [
    ['Most hands are not worth playing', '', 'Good players fold most of the hands they are dealt,', 'often 3 out of every 4. That is normal!', '', 'Playing bad hands is the #1 way beginners lose chips.'],
    ['Hands worth playing', '', '• Pairs, especially big ones (A A, K K, Q Q, J J)', '• An Ace with a big card: A K, A Q, A J', '• Two big cards of the same suit: K Q, Q J', '', 'From the later seats you can add small pairs (5 5)', 'and same-suit cards next to each other (8 7, 6 5).'],
    ['Hands that look nice but cause trouble', '', 'A 4 or K 7 with different suits.', '', 'When you pair your Ace, someone with A K or A Q', 'beats you with a better kicker (the second card).', 'You win small pots and lose big ones. Fold these.'],
  ],
  l_pre2: [
    ['Be the first to raise', '', 'If nobody has bet yet and you like your hand,', 'RAISE, about 2½ to 3 times the big blind.', 'If you don\'t like it, FOLD.', '', 'Just calling the big blind is called LIMPING,', 'and it is usually a mistake.'],
    ['Why raising works', '', '• Sometimes everyone folds and you win right away.', '• Fewer players stay in, so your good hand holds up.', '• You look strong, so later bets are more believable.'],
  ],
  l_pos1: [
    ['Acting last is a superpower', '', 'If you act last, you see what everyone else did', 'before you decide. They bet? They checked?', 'You get information for free.', '', 'The seat with the dealer button acts last after', 'the flop. That is why it is the best seat.'],
    ['Seat names you\'ll see (6 players)', '', 'In the order they act before the flop:', '  UTG  "under the gun": first to act, the worst seat', '  HJ   hijack, then CO cutoff', '  BTN  the button: acts last after the flop, the best seat', '  SB, BB  the blinds', '', 'You don\'t need to memorise these. The table labels them.'],
  ],
  l_pos2: [
    ['Early seat: only great hands', '', 'When you act first, five players still act behind', 'you. One of them probably has something good.', '', 'From the first seats play only about 1 hand in 7:', 'pairs of 7s or better, A J or better, K Q same suit.'],
    ['Late seat: play a lot more', '', 'On the button only two players (the blinds) are left.', 'They often have nothing.', '', 'Here you can play almost half your hands:', 'most same-suit hands and most two-big-card hands.', '', 'Simple rule: the later your seat, the more you play.'],
  ],
  l_odds1: [
    ['Is the call worth the price?', '', 'Think of it like a bet with a friend.', 'If you risk $1 to win $3, you only need to win', 'about 1 time in 4 to break even.', '', 'Poker works the same. Comparing the price to the', 'prize is called POT ODDS.'],
    ['Working it out', '', 'Pot is $100. Someone bets $50. You must call $50.', 'If you call, the pot will be $200 in total.', '', 'You pay $50 of that $200 = 1/4 = 25%.', 'So you need to win at least 25% of the time.', '', 'Shortcut: a bet the size of the pot → you need 33%.', 'A bet of half the pot → you need 25%.'],
  ],
  l_odds2: [
    ['Call or fold: the simple test', '', 'Step 1: how often will you win? (we learn this next)', 'Step 2: how often do you NEED to win? (pot odds)', '', 'Win more often than you need → CALL', 'Win less often than you need → FOLD'],
    ['A little extra: money later', '', 'If you hit your card, you may win even more chips', 'on later bets. That can make a close call OK.', 'This is called IMPLIED ODDS.', '', 'But if your opponent is all-in, there are no later', 'bets, so stick to the simple test.'],
  ],
  l_outs1: [
    ['Outs: the cards that help you', '', 'An OUT is a card still in the deck that would', 'probably make you the winner.', '', 'Example: you have 4 hearts and need one more for', 'a flush. There are 13 hearts and you can see 4,', 'so 9 hearts are left. You have 9 outs.'],
    ['Outs to remember', '', 'Flush draw (need 1 more of a suit) ........ 9 outs', 'Straight draw open at both ends (5 6 7 8) ... 8 outs', 'Straight draw needing a middle card ........ 4 outs', '  (like 5 6 _ 8 9, called a GUTSHOT)', 'Flush draw AND straight draw ............ 15 outs'],
  ],
  l_outs2: [
    ['Turn outs into a chance', '', 'Quick trick to estimate your chance to hit:', '', '  After the flop (2 cards to come): outs × 4', '  After the turn (1 card to come):   outs × 2', '', 'Flush draw = 9 outs. After the flop: 9 × 4 = about 36%.', 'After the turn: 9 × 2 = about 18%.'],
    ['Put it together with pot odds', '', 'You have a flush draw on the turn: about 18%.', 'They bet the size of the pot: you need 33%.', '', '18% is less than 33%, so FOLD.', '', 'Your chance of winning is called your EQUITY.'],
  ],
  l_read1: [
    ['Safe boards and scary boards', '', 'Look at the shared cards. Can they make lots of', 'straights and flushes?', '', 'SAFE ("dry"): K♠ 7♦ 2♣ — all different suits,', 'far apart. Hard to make anything big.', '', 'SCARY ("wet"): J♥ 10♥ 8♣ — two hearts, close', 'together. Many straights and flushes possible.'],
    ['What to do on each', '', 'Safe board: small bets are enough.', '', 'Scary board: bet bigger, so players hoping to hit', 'a straight or flush have to pay a lot to see', 'the next card. And be careful with just one pair.'],
  ],
  l_read2: [
    ['The best possible hand', '', 'The NUTS means the best hand anyone could have', 'right now with these shared cards.', '', 'Knowing it helps you see what you\'re up against.'],
    ['How to find it', '', 'Check the shared cards in this order:', '1. Three of one suit in a row? Straight flush possible.', '2. Two cards the same (a pair)? Four of a kind', '   or a full house possible.', '3. Three of one suit? A flush is possible.', '4. Three cards close together? A straight is possible.', 'If none of these: three of a kind is the best.'],
  ],
  l_bet1: [
    ['How much to bet', '', 'Small bet: about 1/3 of the pot.', '  Use it on safe boards, or when you want a call.', '', 'Big bet: 2/3 of the pot up to the whole pot.', '  Use it on scary boards, so people with draws', '  pay a lot to try to hit.'],
    ['Bluffing has a price too', '', 'A bluff only has to work often enough.', '', 'Betting the size of the pot as a bluff needs', 'them to fold 1 time in 2 to break even.', 'A half-pot bluff needs them to fold 1 time in 3.'],
  ],
  l_bet2: [
    ['Two reasons to bet', '', 'VALUE: you have a good hand and want a worse', 'hand to call you and pay you.', '', 'BLUFF: you have a weak hand and want a better', 'hand to fold.', '', 'If neither will happen, just check.'],
    ['Why betting beats calling', '', 'When you bet, you can win two ways:', 'they fold, or you have the best hand.', 'When you call, you can only win one way.', '', 'Betting with a draw is great: they might fold now,', 'and if they call you can still hit. That is a SEMI-BLUFF.'],
  ],
  l_mtt1: [
    ['Low on chips? All-in or fold', '', 'In a tournament your stack is counted in big blinds.', 'If you have fewer than about 12, small raises', 'don\'t work any more.', '', 'Instead: go ALL-IN with a decent hand, or FOLD.', 'Often everyone folds and you win the blinds.'],
    ['Which hands to go all-in with', '', 'The fewer chips you have, the more hands you shove.', 'The later your seat, the more hands you shove.', '', 'Waiting too long is worse: the blinds keep', 'taking chips until you can\'t scare anyone.'],
  ],
  l_mtt2: [
    ['Tournament chips aren\'t money', '', 'In a tournament, if you lose all your chips you\'re out.', 'Only the top places win prizes.', '', 'So staying alive is worth something by itself.', 'Pros call this idea ICM, but you only need the idea.'],
    ['The bubble', '', 'The BUBBLE is when one more player busting means', 'everyone left wins a prize.', '', 'Middle stacks get scared and fold a lot.', 'Big stacks should bet at them.', 'Small stacks must pick a good hand before the blinds win.'],
  ],
  l_mind1: [
    ['Don\'t play with all your chips', '', 'Even great players lose for a while sometimes.', 'Keep enough chips that a bad night isn\'t the end.', '', 'Good rule: have 20 to 40 times the buy-in', 'of the table you play. A $1,000 table → $20,000+.', 'Lost a lot? Move to a smaller table for a while.'],
  ],
  l_mind2: [
    ['Good decisions, bad luck', '', 'You can make the right play and still lose the hand.', 'If you had the best hand and lost to a lucky card,', 'you still played well.', '', 'Judge your DECISIONS, not whether you won.'],
    ['Tilt', '', 'TILT is playing badly because you\'re upset', 'after losing a big hand.', '', 'Feel angry or want to "win it back"? Take a break.', 'Tilt loses more chips than any bad luck.'],
  ],
  l_bj: [
    ['Blackjack: get closer to 21 than the dealer', '', 'Face cards = 10. Aces = 1 or 11. Over 21 = you lose.', '', 'There is a "perfect" move for every hand, called', 'BASIC STRATEGY. You don\'t have to guess.'],
    ['The big rules', '', '• 17 or more: stand (stop). 8 or less: hit (take a card).', '• 12 to 16: stand if the dealer shows 2-6,', '  hit if the dealer shows 7 or higher.', '• 11: double your bet and take one card.', '• Two Aces or two 8s: split them into two hands.', '• Never split 10s or 5s.', '', 'Every move at the blackjack table is graded.'],
  ],
  l_count: [
    ['Card counting, simply', '', 'Lots of 10s and Aces left in the deck is good for you.', 'Counting tracks whether many are left.', '', 'Each card you see:', '  2, 3, 4, 5, 6  → add 1', '  7, 8, 9        → nothing', '  10, J, Q, K, A → take away 1'],
    ['The running count', '', 'Keep adding as cards come out. That total is the', 'RUNNING COUNT.', '', 'Example: 5, K, 3, 9 → +1 −1 +1 +0 = +1.', 'Bigger than zero = good for you.', '', 'Counting in your head is legal, but real casinos', 'may ask counters to leave.'],
  ],
  l_true: [
    ['The true count', '', 'A count of +6 means less in a big shoe of cards.', 'So divide by how many decks are left:', '', '  TRUE COUNT = running count ÷ decks left', '', '+6 with 6 decks left = +1. +6 with 1 deck left = +6!'],
    ['Bet more when it\'s high', '', 'Bet the minimum when the true count is low.', 'Raise your bet as it goes up:', 'about one extra unit for each point.'],
  ],
  l_combos: [
    ['How many ways to get a hand', '', 'Pros think about every hand an opponent could have.', 'This list of hands is called their RANGE.', '', 'Ways to be dealt (called COMBOS):', '  a pair like A A: 6 ways', '  two cards of the same suit, like K♥ Q♥: 4 ways', '  two cards of different suits, like K♥ Q♠: 12 ways'],
    ['Cards you can see change it', '', 'If an Ace is on the board, there are only 3 Aces left,', 'so only 3 ways for someone to have A A.', '', 'Cards that make a hand less likely are called BLOCKERS.'],
  ],
  l_ev: [
    ['What a play wins on average', '', 'EV (expected value) = what a play wins or loses', 'on average if you made it many times.', '', 'Example: a coin flip where you win $3 or lose $1.', 'Half the time +3, half the time −1 → +$1 on average.', 'That play is "+EV": it makes money over time.'],
    ['Why pros talk about it', '', 'A +EV play can lose tonight and still be right.', 'Over many hands, good plays add up.', '', 'So pros judge plays by EV, not by one result.'],
  ],
};
