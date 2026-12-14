# itch.io launch day

Order: make the page (LISTING.md) → set it Public → post the devlog → share the link → set ITCH_URL.
Paste each post as is. Change nothing that would make a number bigger than it is.

## 1. Devlog (post it on the itch page the same day)

Title: **Mini Poker is out on itch.io**

> Mini Poker is a free Texas Hold'em game that runs in your terminal, and now it runs right here in your browser too. Click *Run game* to play.
>
> **What's in it**
> - Poker against bots with real personalities: some play tight, some bluff everything.
> - Private tables with friends: share a six-letter room code, bots fill the empty seats.
> - Spin & Go and Sit & Go tournaments.
> - 18 casino games on the side: blackjack with a coach, roulette, slots, Crash, Plinko, Mines and more.
> - A Poker Academy for beginners. It starts from "what beats what" and a coach reviews your real hands.
>
> It's all play money. Chips can't be bought, sold or cashed out.
>
> Prefer your own terminal? One line installs it (it's in the description). Your account works in both places: sign in with the same name and PIN.
>
> If you play a few hands, a rating or a comment helps a lot. Tell me what's confusing and I'll fix it.

## 2. X post

> Mini Poker is now on itch.io ♠
>
> Texas Hold'em that runs in your terminal, and now right in your browser. Bots with personalities, room codes for friends, 18 casino games. Free, play money only.
>
> ITCH_LINK

Attach `cover.png` or a short screen recording of one hand.

Reply to your own post with:

> No install needed on itch. If you want it in your real terminal:
> curl -fsSL https://mini-poker.up.railway.app/install | sh

## 3. Reddit

Read each subreddit's rules first. Most allow a self-post about your own free game if you say you made it
and stay to answer comments. Post to one or two a day, not all at once.

**r/WebGames** (browser version)

Title: `Mini Poker - Texas Hold'em with bots that have personalities, plus 18 casino games (free, play money)`

> I made this. It started as a terminal game and now runs in the browser. You can play bots, open a private table with a room code for friends, or try blackjack, Crash, Plinko and the rest. There's a beginner Academy if you've never played poker. Play money only. Feedback welcome. ITCH_LINK

**r/commandline** (terminal version)

Title: `I made a Texas Hold'em game that runs in the terminal (Node, works over SSH too)`

> One-line install on macOS/Linux/Windows, or play over SSH without installing anything. Bots with different play styles, multiplayer rooms, a beginner Academy, 18 casino games. Truecolor UI, works in most terminals. Free and play money only. Happy to answer questions about how it's built.
> Install: `curl -fsSL https://mini-poker.up.railway.app/install | sh`
> Browser version: ITCH_LINK

**r/SideProject**

Title: `Mini Poker: a free poker game for the terminal, now on itch.io`

> Solo project. Free, no ads, play money only. What I'd love feedback on: is the beginner Academy clear if you've never played? ITCH_LINK

## 4. After posting

- Answer every comment on itch and Reddit the first day. Replies keep posts visible.
- Send me the itch link. I'll set `ITCH_URL` on Railway so the website links to the page.
- In a week, check the numbers before saying anything about growth: itch.io dashboard (views,
  plays) and the leaderboard player count. Ignore npm's download count (bots inflate it).
