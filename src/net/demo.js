'use strict';
// Real gameplay for the website: plays hands with the actual engine and bots and
// captures each moment with the game's own renderer (src/ui/table.js), so the
// preview on the site is literally what the game draws, cell for cell.
//
// Output (JSON): { w, h, palette: ["#rrggbb", ...], frames: [{ k: kind, rows: [[[text, fg, bg, bold], ...], ...] }] }
// Generation takes a few seconds, so the server runs it in a child process and caches it.
const fs = require('fs');
const path = require('path');

const W = 104, H = 30;

function encode(cv, pal, palIdx) {
  const col = c => {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    let i = palIdx.get(k);
    if (i == null) { i = pal.length; pal.push('#' + k.toString(16).padStart(6, '0')); palIdx.set(k, i); }
    return i;
  };
  const rows = [];
  for (let y = 0; y < cv.h; y++) {
    const runs = []; let cur = null;
    for (let x = 0; x < cv.w; x++) {
      const i = y * cv.w + x, ch = cv.ch[i];
      const f = ch === ' ' ? 0 : col(cv.fg[i].map(Math.round)), b = col(cv.bg[i].map(Math.round)), bd = cv.bold[i];
      if (cur && cur[1] === f && cur[2] === b && cur[3] === bd) cur[0] += ch;
      else { cur = [ch, f, b, bd]; runs.push(cur); }
    }
    rows.push(runs);
  }
  return rows;
}

// One hand from deal to payout, seen from seat 0 ("You"). Returns null if it wasn't
// an interesting hand (we want a showdown where the hero is involved).
function playHand(seed, venue) {
  const { Engine } = require('../game/engine');
  const bot = require('../game/bot');
  const T = require('../ui/theme');
  const { render } = require('../ui/table');
  T.animations = false;
  T.useVenue(venue.id, {});
  let s = seed >>> 0;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const e = new Engine({ smallBlind: venue.sb, bigBlind: venue.sb * 2 });
  e.addPlayer({ id: 'you', name: 'You', chips: venue.stack });
  const names = bot.pickBots(5);
  const styles = {};
  names.forEach((b, k) => { e.addPlayer({ id: 'b' + k, name: b.name, chips: Math.round(venue.stack * (0.6 + rand() * 0.9)), isBot: true }); styles[k + 1] = b.style; });
  styles[0] = 'pro';
  e.dealer = Math.floor(rand() * 6) - 1;
  e.startHand(rand);
  const ui = { clockSkew: 0, showOdds: true, boardReveal: [], dealStart: 0, tableName: venue.name, handHints: true, help: 'Esc menu · O odds · G coach · ? hands · H log' };
  const snaps = [];
  const snap = kind => snaps.push({ kind, cv: render(e.viewFor(0), ui, W, H) });
  snap('deal');
  let guard = 0;
  while (e.status !== 'hand_done' && guard++ < 200) {
    if (e.status === 'betting') {
      const seat = e.toAct;
      if (seat === 0) snap('think'); // the hero's turn, with the action buttons showing
      const a = bot.decide(e.viewFor(seat), styles[seat] || 'pro');
      e.act(seat, a);
      snap(seat === 0 ? 'you' : 'act');
    } else if (e.status === 'street_done') { e.advance(); snap('street'); }
    else break;
  }
  if (e.status !== 'hand_done' || !e.result) return null;
  const r = e.result, me = e.seats[0];
  const interesting = r.showdown && me.inHand && !me.folded && e.board.length === 5 && e.pot() >= venue.sb * 2 * 25;
  snap('result');
  return { interesting, won: r.winnerSeats.map(Number).includes(0), snaps };
}

const VENUES = [
  { id: 'montecarlo', name: 'Monte Carlo', sb: 500, stack: 100000 },
  { id: 'yacht', name: "Billionaire's Yacht", sb: 2500, stack: 500000 },
  { id: 'goldcoast', name: 'Gold Coast Club', sb: 100, stack: 20000 },
  { id: 'riverside', name: 'Riverside Casino', sb: 25, stack: 5000 },
  { id: 'basement', name: 'The Basement', sb: 5, stack: 1000 },
];

function generate({ hands = 3, budgetMs = 20000 } = {}) {
  const t0 = Date.now();
  const pal = [], palIdx = new Map();
  const out = { w: W, h: H, palette: pal, hands: [] };
  let seed = (Date.now() & 0xffff) * 7919, best = [];
  const venues = VENUES.slice(0, 3);
  while (best.length < hands && Date.now() - t0 < budgetMs) {
    const venue = venues[best.length % venues.length];
    const h = playHand(seed++, venue);
    if (h && h.interesting && h.won) best.push({ venue: venue.name, h });
  }
  for (const { venue, h } of best) out.hands.push({ venue, frames: h.snaps.map(sn => ({ k: sn.kind, rows: encode(sn.cv, pal, palIdx) })) });
  return out;
}

// Static single frames of different venues for the Games page.
function venueShots() {
  const pal = [], palIdx = new Map(), shots = [];
  let seed = 4242;
  for (const v of VENUES) {
    for (let k = 0; k < 60; k++) {
      const h = playHand(seed++, v);
      if (!h) continue;
      const pick = h.snaps.find(s => s.kind === 'think' && s.cv) || h.snaps[1];
      shots.push({ venue: v.name, rows: encode(pick.cv, pal, palIdx) });
      break;
    }
  }
  return { w: W, h: H, palette: pal, shots };
}

function cacheFile(name) {
  const base = process.env.DATA_DIR || path.join(require('os').homedir(), '.mini-poker-server');
  return path.join(base, name);
}

if (require.main === module && process.argv[2] === '--gen') {
  const f = cacheFile('demo.json');
  const data = { demo: generate(), shots: venueShots(), at: Date.now() };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  data.version = require('../../package.json').version; // a new release re-records
    fs.writeFileSync(f + '.tmp', JSON.stringify(data));
  fs.renameSync(f + '.tmp', f);
}

module.exports = { generate, venueShots, cacheFile, encode, W, H };
