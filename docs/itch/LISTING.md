# Mini Poker on itch.io

One free page that people can **play right in the browser**. That's what gets seen on itch.io:
the "Play in browser" filter and the HTML5 lists get far more visitors than downloads.
Payments come later through Stripe, so this page asks for no money.

Build the upload files: `node scripts/itch-pack.js` writes

- `dist/mini-poker-web.zip`: the browser version. It's the same player as
  mini-poker.up.railway.app/play, pointed at our server. Its script loads from our server, so
  every release reaches itch.io players without uploading again.
- `dist/mini-poker-free.zip`: the installers and a readme, for people who want it in their own terminal.

Remake the cover after a big visual change: `node scripts/itch-cover.js` (renders `cover.html` to `cover.png`).

## Create the page (about 10 minutes)

itch.io → your avatar → **Upload new project**.

| Field | Value |
|---|---|
| Title | Mini Poker |
| Project URL | `mini-poker` |
| Short description | Free Texas Hold'em that runs in your terminal. Play in your browser. |
| Classification | Games |
| Kind of project | **HTML** (you can still add downloads) |
| Release status | Released |
| Pricing | **No payments** |
| Uploads | 1. `dist/mini-poker-web.zip`: tick **This file will be played in the browser**. 2. `dist/mini-poker-free.zip`: tick Windows, macOS and Linux |
| Embed options | Viewport **1280 × 720**. Tick **Mobile friendly**, **Fullscreen button**, **Click to launch in fullscreen** off |
| Frame options | Leave "Automatically start on page load" off (the player clicks to start, which also turns on the sound) |
| Genre | Card Game |
| Tags (10 max) | poker, texas-holdem, card-game, casino, terminal, ascii, multiplayer, singleplayer, retro, free |
| Made with | Node.js |
| Cover image | `docs/itch/cover.png` |
| Screenshots | `docs/itch/shot-poker.png`, `shot-menu.png`, `shot-blackjack.png`, `shot-slots.png`, `shot-crash.png`, `shot-plinko.png` |
| Theme | Background `#090b14`, text `#f0f0eb`, links `#ffcc5c`, buttons `#282e50` |
| Comments | On |
| Visibility | **Public** (Draft first to check it, then Public) |

## Description (paste this)

> **Free Texas Hold'em that runs in your terminal.** Click *Run game* to play it right here.
>
> New to poker? Good. The built-in Academy teaches you from zero: what beats what, when to fold, and how pot odds work. A coach watches your real hands and tells you what to fix.
>
> **What you can play**
> - **Hold'em career:** start in The Basement and work up to the Billionaire's Yacht. The bots have real personalities: tight, loose, maniac, pro.
> - **Spin & Go:** a quick three-player tournament where a wheel sets the prize, sometimes 1000×.
> - **Sit & Go and freerolls:** six players, rising blinds (the forced bets), top three get paid.
> - **Play with friends:** open a private table and share a six-letter room code.
> - **18 casino games:** blackjack with a coach, roulette, baccarat, slots, Crash, Plinko, Mines and more.
> - A worldwide leaderboard, 106 achievements, and a player card you design yourself.
>
> **Want it in your own terminal?** One line:
> - macOS / Linux: `curl -fsSL https://mini-poker.up.railway.app/install | sh`
> - Windows (PowerShell): `irm https://mini-poker.up.railway.app/install.ps1 | iex`
>
> Then type `mini poker`. It updates itself.
>
> Play money only. Chips can't be bought, sold or cashed out.

## After it's public

1. Set `ITCH_URL` on Railway (service `poker-server`) to the page, e.g. `https://YOURNAME.itch.io/mini-poker`.
   The website footer and home page then link to it.
2. Post a **devlog** on the page the same day ("Mini Poker is out"). New devlogs show up in itch's feed.
3. Ask the first players for a rating and a comment. Ratings move it up the lists.

Note: the browser version on itch.io keeps its own login. A player who already plays on our website
or over SSH signs in with the same username and PIN to get the same account.

## Later: paid extras

The Store shows Coming soon. Neither `SUPPORT_URL` nor `ITCH_SUPPORT_URL` enables a purchase button.
Verify a separate cosmetic product and its fulfillment before adding checkout in a future release.
Existing codes still work. The itch.io receipt check uses `ITCH_API_KEY` and `ITCH_GAME_ID`. `node scripts/itch-pack.js` still builds `dist/mini-poker-supporter-pack.zip` for that.
Cosmetics only, never chips.
