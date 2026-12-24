# ♠♥ Mini Poker ♦♣

**[Play Mini Poker in your browser](https://clutch-assets.itch.io/mini-poker)** · [How to play your first hand](https://clutch-assets.itch.io/mini-poker/devlog/1883725/how-to-play-your-first-mini-poker-hand-for-free)

New to Texas Hold’em? Start in **Academy** to learn which hands win. Mini Poker uses play chips only.

**The ultimate Texas Hold'em in your terminal.** Build a career from The Basement to the Billionaire's Yacht, grind Sit & Go tournaments, unlock achievements, or play your friends online with a room code.

**Install once** (Mac / Linux). No admin password needed, and it installs Node.js for you if it's missing:

```
curl -fsSL https://mini-poker.up.railway.app/install | sh
```

Windows (PowerShell):

```
irm https://mini-poker.up.railway.app/install.ps1 | iex
```

**Then, any time, in a new terminal:**

```
mini poker
```

It updates itself automatically, and solo modes work offline.

**Or play instantly with no install at all** (over SSH, built into Mac, Linux, and Windows 10+):

```
ssh -t -p 53121 play@iriguchi.proxy.rlwy.net
```

---

## Game modes

| Mode | What it is |
|---|---|
| **Career** | Cash games at 5 venues with rising stakes. Your bankroll, stats and level are saved between sessions. |
| **Sit & Go** | 6-player tournaments where blinds rise every few hands and the top 3 get paid. Includes a free Turbo Freeroll. |
| **Casino** | 22 games in two sections. **Table games**: Dragon Tiger, Red Dog, Blackjack (coach, side bets), Roulette, Baccarat, Three Card Poker, Casino War, Video Poker, Sic Bo, Big Wheel, Derby (horse racing). **Instant games**: Slots (6 machines), Crash (skip-ahead after cashing out, autoplay), Plinko, Dice, Limbo, Vault Cases, Mines, Hi-Lo, Keno, Tower, Scratchers. All use your career bankroll. |
| **Practice table** | Free chips with your own table settings (bots, stack, blinds). Nothing at stake. |
| **Online** | Private tables with 6-character room codes, chat, reconnect, and bots to fill seats. |
| **LAN** | Host on your Wi-Fi with no internet server needed. |

## Features

- **Full No-Limit Hold'em rules**: side pots, split pots, min-raises, all-in runouts, and the correct heads-up order
- **Detailed cards**: rounded corners, pip layouts like real cards, illustrated face cards, extra-large cards for your own hand on big terminals, and 6 card-back designs with an animated sheen
- **Animated table**: cards deal from the deck, the flop flips, and chips slide into the pot and over to the winner
- **6 felt colors** and an optional **4-color deck**
- **Original soundtrack**: a lounge-jazz loop at the tables and a casino-floor groove, composed in code (Settings → Audio → Music)
- **Stereo synthesized sound effects**: chip clicks, card flicks, a shuffle, knocks, a win fanfare, and an all-in rumble, plus a sound for every casino game: spinning reels, a roulette ball, rattling dice, a rocket launch and explosion in Crash, gems that climb in pitch in Mines and Tower, Plinko pegs, a bugle and hooves at the Derby, and a ka-ching when you cash out. Common sounds have several takes, so they don't repeat robotically. Volume is adjustable
- **Bots with personalities**: Tight, TAG, Maniac, Loose, and Pro, using Monte-Carlo equity and pot odds. Bots get tougher at higher stakes
- **Game speed**: Relaxed, Normal, Fast, or Turbo. After you fold, you can watch the rest of the hand, fast-forward, or skip to the next hand. You can also choose to press Space to deal each hand
- **Tutorials for every game**: a step-by-step guide opens the first time you play anything; press `?` (or *How to play* in the pause menu) to see it again
- **Progress**: XP, **1,000 levels** with titles (Fish to The One) and **ten ranks** from Bronze to Mythic (each with divisions III, II, I; rank-ups pay super and mega spins). From level 100 you can **Prestige** up to 10 times for a ✦ star, more XP and mega spins, detailed stats, and **129 achievements** (30 hidden) with progress bars, so you can see how close you are. You get an "Almost there" alert at 90%
- **House limits**: $10,000 max per round in every casino game and blackjack ($2,500 in Crash)
- **Unlockables**: 30 felts, 35 card backs and **25 chip sets** (the chip stays a plain ●, only its colours change; one exclusive set per prestige star) earned by levelling up, prestige, the wheels and achievements, each revealed with a full-screen animation. Equip them in *Profile → Unlockables* and they follow you to every table
- **Daily lucky wheel**: a free spin every day for up to $10,000, with a 2% shot at the ★$50,000★ jackpot
- **27 daily challenges** across poker, blackjack and every casino game, 3 new ones a day
- **See what they had**: in solo games, once you fold you can see every hand still in play
- **Poker Academy**: daily lessons, endless drills, streaks and a chess-style skill rating. The coach grades your real decisions at the table, finds your leaks and adapts your course (*main menu → Academy*)
- **Player cards**: design your leaderboard card (clan tag, colors, emblem, and the felts and backs you've unlocked) in the [Card Studio](https://mini-poker.up.railway.app/studio). Log in with the code from *Profile → Card Studio*
- **Crews**: pick a 2-4 letter tag in *Profile → Crew*. Everyone with the same tag is one crew, ranked by their chips together. Every crew needs its **invite code** to join. In **public** crews every member can see and share the code; in **private** crews only the captain can. **Crew perks**: +5% XP (+1% per extra member, up to +10%), a free lucky spin and super spin every day for crews of 2 or more, two crew achievements and the Crew Colors chip set on the [Crews board](https://mini-poker.up.railway.app/leaderboard/crews)
- **Supporter Pack**: optional, cosmetic-only (4 felts, 4 card backs, premium card frames, a ★ on the leaderboards). Sold on itch.io and redeemed on the [Store](https://mini-poker.up.railway.app/store) page. Chips are never for sale
- **Poker coach** (`G`) suggests a move on your turn, and a **pot-odds helper** shows the price of every call
- **Global leaderboards**: everyone who plays (installed or over SSH) on one board, with your own world rank even outside the top 50. Boards: Richest, Level, Biggest pot, Tourney wins, Casino win, Crews
- **Accounts** on the shared server: everyone logs in with their own username and PIN
- **Mouse support**: click buttons and menus
- **TV-style all-in equity**, plus a live **win-odds meter** (`O`)
- **Daily reset**: finish the day under $10,000 and you're topped back up to $10,000 after midnight, plus a +$1,000 login bonus each day
- **Autosave** after every hand and every 20 seconds. Saves are crash-safe: if the game quits mid-session, chips you had on the table go back to your bankroll
- Works at 80×24 and scales up for bigger terminals

## Playing with friends

| You want to… | Command |
|---|---|
| Open the menu | `npx mini-poker` |
| Create an online table | `npx mini-poker host` |
| Join a friend's table | `npx mini-poker join K7QX` |
| Host on your Wi-Fi | `npx mini-poker lan` |
| Join a Wi-Fi game | `npx mini-poker lan 192.168.1.20` |

## Controls

| Key | Action |
|---|---|
| `F` | Fold |
| `C` / `Space` | Check / Call |
| `R` | Bet / Raise: `←→` ±1 BB, `↑↓` ±5 BB, `1` ½ pot, `2` ¾ pot, `3` pot, `4` max, `Enter` to confirm |
| `A` | All-in (confirm with `Enter`) |
| `Esc` | Pause menu: speed, sound, settings, leave the table |
| `H` | Hand log |
| `O` | Win-odds meter |
| `T` | Chat (online) |
| `B` | Rebuy |

## Offline play

After `npm install -g mini-poker`, the `mini-poker` command needs no internet for cash games, Sit & Go, the casino, or the practice table. To play friends with no internet, put everyone on the same Wi-Fi or phone hotspot. One person picks **Host on my Wi-Fi** and the others pick **Join a LAN game**.

## Support mini poker

Mini Poker is free and made by one person. If you enjoy it, you can [buy me a coffee on Ko-fi](https://ko-fi.com/clujkeebs). Support is optional and never unlocks chips or gameplay (see the Supporter Pack above for the cosmetic extras).

## Running your own server

```
npx mini-poker server          # WebSocket on $PORT (7777) + SSH on $SSH_PORT (2222)
npx mini-poker --server ws://your-host:7777
```

Saves live in `~/.mini-poker/`. MIT licensed.
