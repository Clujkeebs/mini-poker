# Mini Poker on itch.io

Two itch.io pages:

1. **Mini Poker** (free): the game page, for traction (search, tags, jams, the "new & popular" lists).
2. **Mini Poker: Supporter Pack** ($4.99, set as a paid project): itch.io handles the payment, and the game server checks the purchase through itch's API.

Build the upload files with `node scripts/itch-pack.js`. It writes `dist/mini-poker-free.zip` and `dist/mini-poker-supporter-pack.zip`.

---

## 1. Free game page

| Field | Value |
|---|---|
| Title | Mini Poker |
| Short description | The casino that lives in your terminal. Hold'em, Spin & Go jackpots and 18 casino games. |
| Kind of project | Downloadable |
| Classification | Games |
| Release status | Released |
| Pricing | No payments, or "Donate" with a suggested $2 |
| Upload | `dist/mini-poker-free.zip`. Tick Windows, macOS and Linux |
| Genre | Card Game |
| Tags | poker, texas-holdem, terminal, ascii, casino, card-game, multiplayer, retro, singleplayer, tui |
| Cover image | `docs/itch/cover.png` (630×500) |
| Screenshots | `docs/itch/shot-poker.png`, `shot-slots.png`, `shot-crash.png`, `shot-blackjack.png`, `shot-plinko.png`, `shot-menu.png` |
| Theme colors | Background `#090b14`, text `#f0f0eb`, links `#ffcc5c`, buttons `#188052` |

**Description** (paste this):

> **The casino that lives in your terminal.**
>
> No-Limit Texas Hold'em against bots with real personalities. Spin & Go jackpots up to 1000×. Blackjack with a coach, roulette, slots, Crash, Plinko, Mines, Derby horse racing and more: 18 casino games in one terminal window.
>
> **Install in one line**
> - macOS / Linux: `curl -fsSL https://mini-poker.up.railway.app/install | sh`
> - Windows: `irm https://mini-poker.up.railway.app/install.ps1 | iex`
> - Or play without installing: `ssh -t -p 53121 play@iriguchi.proxy.rlwy.net`
>
> Then type **`mini poker`**. It updates itself.
>
> **What's inside**
> - Career mode: The Basement → the Billionaire's Yacht
> - Sit & Go tournaments, Freerolls and Spin & Go
> - Private tables with friends via a 6-letter room code
> - Global leaderboard. Design your own player card at mini-poker.up.railway.app/studio
> - 88 achievements, levels, daily challenges and a lucky wheel
> - An original synthesized soundtrack and stereo sound effects
>
> Play money only. Chips can't be bought or cashed out.
>
> ★ Love it? The **Supporter Pack** (cosmetic only) keeps the tables open.

## 2. Supporter Pack page

| Field | Value |
|---|---|
| Title | Mini Poker: Supporter Pack |
| Kind of project | Downloadable |
| Classification | Game assets (or "Other") |
| Pricing | $4.99 minimum. Let people pay more |
| Upload | `dist/mini-poker-supporter-pack.zip` (soundtrack WAVs + HOW TO UNLOCK.txt) |
| Visibility | Public, and linked from the free page |

**Description:**

> Support Mini Poker and get cosmetic perks (never chips):
> 4 exclusive felts · 4 exclusive card backs · premium Card Studio frames and emblems · a 5-letter tag · a gold ★ on every leaderboard · the original soundtrack as WAV files.
>
> **How to unlock:** in the game open *Profile → Card Studio*, log in at mini-poker.up.railway.app/store with the code it shows, and paste your itch.io download link.

## 3. Turn on purchase checks (Railway variables)

1. itch.io → Settings → **API keys** → generate a key.
2. Open the Supporter Pack's edit page. The number in its address (`itch.io/game/edit/1234567`) is the game id.
3. Set these on Railway (service `poker-server`):

| Variable | Value |
|---|---|
| `ITCH_API_KEY` | the API key (keep it secret) |
| `ITCH_GAME_ID` | the Supporter Pack's id, e.g. `1234567` |
| `ITCH_URL` | the free page, e.g. `https://YOURNAME.itch.io/mini-poker` |
| `ITCH_SUPPORT_URL` | the Supporter Pack page |
| `SUPPORT_PRICE` | `$4.99` (shown on the Store page) |

Railway restarts the service by itself. The Store's "Buy on itch.io" button then goes live, and pasting a download link unlocks the buyer.

**How the check works:** the buyer's download link contains their download key. The server asks `api.itch.io/games/ITCH_GAME_ID/download_keys?download_key=…` and accepts the key only if it belongs to the Supporter Pack. Each key unlocks one player, and tries are rate-limited per IP.
