# ♠♥ Mini Poker ♦♣

**No-Limit Texas Hold'em in your terminal.** Play solo against bots with distinct personalities, or play online with friends using a room code.

```
npx github:Clujkeebs/mini-poker
```

That's it. You only need [Node.js](https://nodejs.org) 18 or newer. There's nothing else to install or clone.

---

## Features

- **Full No-Limit Hold'em rules**: blinds, min-raises, side pots, split pots, all-in runouts, and the correct heads-up button order
- **Truecolor table**: a felt with a radial gradient, a padded rail, playing cards with drop shadows, colored chip stacks by denomination, and card flip and deal animations
- **Bots with personalities**: Tight, TAG, Maniac, Loose, and Pro. They decide using Monte-Carlo equity, pot odds, and some bluffing
- **TV-style all-in equity**: when players are all in, their cards flip face up and each player's live win % updates street by street
- **Win-odds meter** (press `O`): your real-time chance of winning against the remaining players
- **Online play**: private tables with 4-letter room codes, chat, auto-reconnect, a turn timer, and bots to fill empty seats
- **LAN mode**: host on your own Wi-Fi with no server needed
- Adapts to your terminal: a compact layout at 80×24, and a full layout at 96×32 and above

## Playing with friends

| You want to… | Command |
|---|---|
| Open the menu | `npx github:Clujkeebs/mini-poker` |
| Play solo right now | `npx github:Clujkeebs/mini-poker solo` |
| Create an online table | `npx github:Clujkeebs/mini-poker host` |
| Join a friend's table | `npx github:Clujkeebs/mini-poker join K7QX` |
| Host on your Wi-Fi | `npx github:Clujkeebs/mini-poker lan` |
| Join a Wi-Fi game | `npx github:Clujkeebs/mini-poker lan 192.168.1.20` |

The host sees a **room code** on the table. Friends join with it. The host presses `B` to add bots and `S` to start.

## Controls

| Key | Action |
|---|---|
| `F` | Fold |
| `C` / `Space` | Check / Call |
| `R` | Bet / Raise: `←→` ±1 BB, `↑↓` ±5 BB, `1` ½ pot, `2` ¾ pot, `3` pot, `4` max, `Enter` to confirm |
| `A` | All-in (confirm with `Enter`) |
| `O` | Toggle the win-odds meter |
| `T` | Chat (online) |
| `B` | Rebuy when busted |
| `Q` | Leave the table |

## Running your own server

```
npx github:Clujkeebs/mini-poker server            # listens on PORT or 7777
npx github:Clujkeebs/mini-poker --server ws://your-host:7777
```

The server is a single small Node process with a WebSocket and a `/health` endpoint. It deploys as-is to Railway, Render, Fly.io, or any VPS (`npm start -- server`, or `node bin/mini-poker.js server`).

## Development

```
git clone https://github.com/Clujkeebs/mini-poker && cd mini-poker
npm install
npm start        # menu
npm test         # engine + evaluator tests
```

Settings and your name are saved in `~/.mini-poker.json`.

MIT licensed.
