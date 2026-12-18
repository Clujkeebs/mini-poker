'use strict';
const os = require('os');
const path = require('path');
const HH = require('./handhistory');
const sessionHands = []; // this session's finished hands, newest last
const screen = require('./ui/screen');
const { Canvas, mix, shade, clamp } = screen;
const T = require('./ui/theme');
const { parseKeys } = require('./ui/input');
const { render, button, fmt } = require('./ui/table');
const { drawCard, drawBack } = require('./ui/cards');
const config = require('./config');
const tutorial = require('./ui/tutorial');
const sound = require('./sound');
const { Profile, ACHIEVEMENTS, START_BANKROLL, UNLOCKS, LUCKY_PRIZES, SUPER_PRIZES, SUPER_EVERY, WHEEL_ITEMS, MEGA_EVERY, MEGA_REEL, titleFor, PRESTIGE_LEVEL, PRESTIGE_MAX, PRESTIGE_XP, MAX_LEVEL, RANK_TIERS, rankFor, prestigeReward, CHIP_SETS, CREW_DAILY } = require('./profile');
// what a wheel prize was, in words
const prizeText = p => p.unlock ? `the ${p.unlock.startsWith('felt') ? 'Jackpot felt' : 'Lucky Star card back'}! Equip it in Profile → Unlockables` : p.spins ? `+${p.spins} lucky-wheel spin` : p.superSpins ? `+${p.superSpins} super spin` : p.xp ? `+${fmt(p.xp)} XP` : `$${fmt(p.chips || 0)}${p.dupe ? ' (you already own that cosmetic)' : ''}`;
const { Tracker } = require('./tracker');
const { TRAITS, applyTrait } = require('./game/traits');
const { OnlineConnection, SoloConnection } = require('./net/client');
const { ordinal } = require('./game/table');
const { BlackjackScreen } = require('./blackjack_screen');
const { BaccaratScreen } = require('./casino/baccarat');
const { RouletteScreen } = require('./casino/roulette');
const { VideoPokerScreen } = require('./casino/videopoker');
const { BJOnlineScreen } = require('./casino/bj_online');
const { SlotsScreen } = require('./casino/slots');
const { VideoSlotScreen, SlotLobby } = require('./casino/videoslots');
const { MinesScreen } = require('./casino/mines');
const { HiLoScreen } = require('./casino/hilo');
const { KenoScreen } = require('./casino/keno');
const { ThreeCardScreen } = require('./casino/threecard');
const { CrashScreen } = require('./casino/crash');
const { DiceScreen } = require('./casino/dice');
const { LimboScreen } = require('./casino/limbo');
const { CaseScreen } = require('./casino/cases');
const { DragonTigerScreen } = require('./casino/dragontiger');
const { RedDogScreen } = require('./casino/reddog');
const { PlinkoScreen } = require('./casino/plinko');
const { WarScreen } = require('./casino/war');
const { WheelScreen } = require('./casino/wheel');
const { TowerScreen } = require('./casino/tower');
const { SicBoScreen } = require('./casino/sicbo');
const { DerbyScreen } = require('./casino/derby');
const { ScratchScreen } = require('./casino/scratch');
const pkg = require('../package.json');

const SHARE_CMD = process.env.HOLDEM_SHARE || 'npx mini-poker';
const BOX_BG = [16, 18, 32];

let current = null;
let cfg = config.load();
tutorial.init(cfg, c => config.save(c));
let profile = null;
let cliServer = null;
const toasts = [];

const SPEEDS = { relaxed: 1.6, normal: 1, fast: 0.55, turbo: 0.25 };
const SPEED_LABEL = { relaxed: 'Relaxed', normal: 'Normal', fast: 'Fast', turbo: 'Turbo' };
const FOLD_LABEL = { watch: 'Watch the hand', fast: 'Fast-forward', skip: 'Skip to next hand' };

const CAREER_TABLES = [
  { id: 'basement', name: 'The Basement', sb: 5, buyIn: 1000, need: 0, styles: ['station', 'station', 'maniac', 'whale', 'nit', 'bluffer'], blurb: 'Sticky floors, loose players' },
  { id: 'truckstop', name: 'Truck Stop Poker', sb: 10, buyIn: 2500, need: 2500, styles: ['station', 'maniac', 'whale', 'station', 'nit', 'bluffer'], blurb: 'Coffee, diesel and a card table in the back' },
  { id: 'riverside', name: 'Riverside Casino', sb: 25, buyIn: 5000, need: 5000, styles: ['station', 'rock', 'maniac', 'pro', 'whale', 'bluffer'], blurb: 'Weekend warriors and tourists' },
  { id: 'boardwalk', name: 'Boardwalk Pier', sb: 50, buyIn: 10000, need: 10000, styles: ['station', 'whale', 'bluffer', 'rock', 'maniac', 'pro'], blurb: 'Salt air, arcade bells and summer money' },
  { id: 'goldcoast', name: 'Gold Coast Club', sb: 100, buyIn: 20000, need: 20000, styles: ['rock', 'pro', 'shark', 'maniac', 'nit', 'bluffer'], blurb: 'Regulars who know the game' },
  { id: 'cityclub', name: 'Downtown Card Club', sb: 200, buyIn: 40000, need: 40000, styles: ['pro', 'rock', 'bluffer', 'station', 'shark', 'nit'], blurb: 'A members-only room above the city lights' },
  { id: 'montecarlo', name: 'Monte Carlo', sb: 500, buyIn: 100000, need: 100000, styles: ['pro', 'shark', 'shark', 'rock', 'nit', 'whale'], blurb: 'Tuxedos, sharks, silence' },
  { id: 'grandhotel', name: 'The Grand Hotel', sb: 1000, buyIn: 200000, need: 200000, styles: ['whale', 'pro', 'rock', 'shark', 'bluffer', 'whale'], blurb: 'Chandeliers, room service and high stakes' },
  { id: 'safari', name: 'Safari Lodge', sb: 1500, buyIn: 300000, need: 300000, styles: ['maniac', 'shark', 'whale', 'pro', 'station', 'rock'], blurb: 'A tent casino on the savanna at sunset' },
  { id: 'yacht', name: "Billionaire's Yacht", sb: 2500, buyIn: 500000, need: 500000, styles: ['shark', 'pro', 'maniac', 'whale', 'whale', 'bluffer'], blurb: 'The biggest game on the water' },
  // the high-roller tour: where the yacht crowd goes next
  { id: 'aurora', tour: true, name: 'The Aurora Room', sb: 5000, buyIn: 1000000, need: 1000000, styles: ['shark', 'whale', 'pro', 'rock', 'maniac', 'whale'], blurb: 'A glass casino under the northern lights' },
  { id: 'dubai', tour: true, name: 'Dubai Sky Lounge', sb: 10000, buyIn: 2000000, need: 2000000, styles: ['shark', 'whale', 'pro', 'maniac', 'whale', 'rock'], blurb: '120 floors up, glass floor, glass nerves' },
  { id: 'castle', tour: true, name: 'Highland Castle', sb: 25000, buyIn: 5000000, need: 5000000, styles: ['shark', 'whale', 'pro', 'rock', 'shark', 'maniac'], blurb: 'Stone walls, bagpipes and a very old fortune' },
  { id: 'island', tour: true, name: 'Private Island', sb: 50000, buyIn: 10000000, need: 10000000, styles: ['whale', 'shark', 'pro', 'bluffer', 'whale', 'maniac'], blurb: 'Fly in by seaplane. Nobody leaves early' },
  { id: 'zeppelin', tour: true, name: 'The Sky Zeppelin', sb: 100000, buyIn: 20000000, need: 20000000, styles: ['shark', 'whale', 'pro', 'shark', 'maniac', 'whale'], blurb: 'A card room in an airship above the clouds' },
  { id: 'gala', tour: true, name: 'The Royal Gala', sb: 200000, buyIn: 40000000, need: 40000000, styles: ['pro', 'shark', 'rock', 'whale', 'shark', 'nit'], blurb: 'Ballroom, chandeliers, crowns at the table' },
  { id: 'deepsea', tour: true, name: 'Deep Sea Dome', sb: 500000, buyIn: 100000000, need: 100000000, styles: ['shark', 'shark', 'whale', 'pro', 'maniac', 'whale'], blurb: 'Under the ocean in a glass dome. Watch for sharks' },
  { id: 'lunar', tour: true, name: 'Lunar Grand Casino', sb: 1000000, buyIn: 200000000, need: 200000000, styles: ['shark', 'maniac', 'whale', 'pro', 'shark', 'bluffer'], blurb: 'The first casino on the Moon. Earthrise view' },
  { id: 'mars', tour: true, name: 'Mars Colony Casino', sb: 2500000, buyIn: 500000000, need: 500000000, styles: ['shark', 'shark', 'whale', 'pro', 'shark', 'maniac'], blurb: 'Red dust outside, red-hot stakes inside' },
  { id: 'billion', tour: true, name: 'The Billion Club', sb: 5000000, buyIn: 1000000000, need: 1000000000, styles: ['shark', 'shark', 'pro', 'whale', 'rock', 'maniac'], blurb: 'Members only. The buy-in is a billion' },
  { id: 'crown', tour: true, name: 'The Galaxy Crown', sb: 25000000, buyIn: 5000000000, need: 5000000000, styles: ['shark', 'shark', 'shark', 'pro', 'whale', 'maniac'], blurb: 'The richest game in the universe. 10B club' },
  // Hidden casinos: they stay secret until you get better (skill rating from the Academy, or level)
  { id: 'neonalley', secret: { rating: 700 }, name: 'Neon Alley', sb: 10, buyIn: 2000, need: 2000, styles: ['maniac', 'station', 'bluffer', 'maniac', 'whale', 'nit'], blurb: 'An underground game behind a noodle bar' },
  { id: 'riverboat', secret: { level: 8 }, name: 'The Riverboat Queen', sb: 50, buyIn: 10000, need: 10000, styles: ['station', 'whale', 'rock', 'bluffer', 'pro', 'station'], blurb: 'Paddle wheels, brass and old money' },
  { id: 'oasis', secret: { rating: 900 }, name: 'Desert Oasis', sb: 75, buyIn: 15000, need: 15000, styles: ['rock', 'station', 'maniac', 'pro', 'whale', 'nit'], blurb: 'A palm-lined card room in the middle of nowhere' },
  { id: 'tokyo', secret: { rating: 1100 }, name: 'Tokyo Midnight', sb: 200, buyIn: 40000, need: 40000, styles: ['pro', 'rock', 'shark', 'nit', 'maniac', 'pro'], blurb: 'Rooftop game under the neon skyline' },
  { id: 'alpine', secret: { level: 18 }, name: 'Alpine Lodge', sb: 300, buyIn: 60000, need: 60000, styles: ['whale', 'pro', 'rock', 'station', 'shark', 'bluffer'], blurb: 'Fireplace, fondue and big ski-trip stacks' },
  { id: 'palace', secret: { rating: 1300 }, name: 'The Jade Palace', sb: 1000, buyIn: 200000, need: 200000, styles: ['shark', 'whale', 'pro', 'maniac', 'rock', 'whale'], blurb: 'Gold leaf, private rooms, no limits' },
  { id: 'highlimit', secret: { rating: 1500 }, name: 'The High Limit Room', sb: 1500, buyIn: 300000, need: 300000, styles: ['shark', 'shark', 'pro', 'nit', 'whale', 'maniac'], blurb: 'Behind the velvet rope. Sharks only' },
  { id: 'thevault', secret: { rating: 1700 }, name: 'The Vault', sb: 5000, buyIn: 1000000, need: 1000000, styles: ['shark', 'pro', 'shark', 'whale', 'rock', 'maniac'], blurb: 'A game inside an old bank vault' },
  { id: 'orbital', secret: { rating: 1900 }, name: 'Orbital Station', sb: 10000, buyIn: 2000000, need: 2000000, styles: ['shark', 'shark', 'pro', 'whale', 'maniac', 'shark'], blurb: 'Zero gravity, infinite stakes' },
  { id: 'speakeasy', secret: { rating: 1000 }, name: 'The Speakeasy', sb: 150, buyIn: 30000, need: 30000, styles: ['bluffer', 'nit', 'station', 'maniac', 'pro', 'whale'], blurb: 'Knock twice. Password: "fold"' },
  { id: 'luckysevens', secret: { level: 30 }, name: 'Lucky Sevens Lounge', sb: 2000, buyIn: 400000, need: 400000, styles: ['station', 'whale', 'maniac', 'pro', 'bluffer', 'rock'], blurb: 'Red velvet, gold sevens on every wall' },
  { id: 'piratecove', secret: { level: 40 }, name: "Pirate's Cove", sb: 3000, buyIn: 600000, need: 600000, styles: ['maniac', 'bluffer', 'whale', 'shark', 'station', 'maniac'], blurb: 'A card game in a sea cave, lanterns and treasure chests' },
  { id: 'moongarden', secret: { level: 55 }, name: 'Moonlight Garden', sb: 7500, buyIn: 1500000, need: 1500000, styles: ['pro', 'rock', 'shark', 'whale', 'nit', 'pro'], blurb: 'A glass pavilion that only opens on a full moon' },
  { id: 'volcano', secret: { level: 70 }, name: 'Volcano Lair', sb: 20000, buyIn: 4000000, need: 4000000, styles: ['shark', 'maniac', 'whale', 'shark', 'pro', 'maniac'], blurb: 'Built into a live volcano by someone with too much money' },
  { id: 'legends', secret: { rating: 2200 }, name: 'The Legends Room', sb: 25000, buyIn: 5000000, need: 5000000, styles: ['shark', 'shark', 'shark', 'pro', 'pro', 'whale'], blurb: 'Only Grandmasters get the address' },
];
// a hidden casino opens when you are good enough
function secretOpen(t) {
  if (!t.secret) return true;
  if (t.secret.level) return profile.bestLevel >= t.secret.level;
  return !!academy && !academy.provisional && academy.rating >= t.secret.rating;
}
function secretNeed(t) { return t.secret.level ? `Reach level ${t.secret.level}` : `Reach a ${t.secret.rating} skill rating (${ACAD.ratingTitle(t.secret.rating)}) in the Academy`; }
// toast the first time a hidden casino opens up
function checkSecretCasinos() {
  if (!profile || !academy) return;
  const found = profile.stats.secretFound || (profile.stats.secretFound = []);
  for (const t of CAREER_TABLES) if (t.secret && secretOpen(t) && !found.includes(t.id)) {
    found.push(t.id); profile.save();
    toast('Hidden casino found!', `${t.name} is open in Cash games`, T.gold);
    if (found.length >= 10) profile.unlock('secret_all');
  }
}
const SNG_LEVELS = [[10, 20], [15, 30], [25, 50], [40, 80], [60, 120], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [750, 1500], [1000, 2000], [1500, 3000], [2500, 5000]];
const SNG_TIERS = [
  { name: 'Micro Sit & Go', buyIn: 500 }, { name: 'Bronze Sit & Go', buyIn: 2500 },
  { name: 'Silver Sit & Go', buyIn: 10000 }, { name: 'Gold Sit & Go', buyIn: 50000 }, { name: 'Diamond Sit & Go', buyIn: 250000 },
];
const SNG_PAYOUT = [3, 1.8, 1.2];

function setScreen(s) {
  current = s; screen.invalidate();
  if (tutorial.active()) tutorial.close();
  if (s && s.tutorialId) tutorial.openFirstTime(s.tutorialId);
}
const SONGS = Object.assign({ shuffle: '⇄ Shuffle all' }, sound.PLAYLIST);
const GENRE = { lounge: 'jazz lounge', floor: 'casino house', lofi: 'lo-fi beats', neon: 'synthwave', sunny: 'feel-good pop', cruise: 'yacht rock', pixel: '8-bit chiptune',
  funk: 'funk', island: 'tropical house', disco: 'nu-disco', drive: 'chill synth', bossa: 'bossa nova', stakes: 'trap', bigband: 'big band swing', moonlit: 'ambient', anthem: 'festival anthem' };
// new players get the whole playlist on shuffle; anyone who picked a song keeps it
const menuSong = () => (SONGS[cfg.song] ? cfg.song : 'shuffle');

// Skill report: how your rating is earned, and where you win and leak.
const LABEL_COL = { 'Great decision': [110, 200, 255], Good: [100, 220, 140], Inaccuracy: [240, 200, 90], Mistake: [255, 150, 70], Blunder: [255, 80, 90], 'Mega blunder': [255, 40, 200] };
const LABEL_ICON = { 'Great decision': '★', Good: '✓', Inaccuracy: '?!', Mistake: '?', Blunder: '??', 'Mega blunder': '!!!' };
class SkillReport {
  constructor(back) { this.back = back; this.page = 0; }
  draw(cv) {
    backdrop(cv);
    const a = academy, R = a.report(), W = cv.w, H = cv.h, dv = a.division(), acc = a.accuracy();
    const w = Math.min(96, W - 4), x = Math.round(W / 2 - w / 2);
    cv.center(1, '♟  S K I L L   R E P O R T', T.gold, null, true);
    cv.center(2, 'Only decisions you make while playing change your rating. Luck, chips won or lost, gifts and quizzes never do.', T.gray);
    // rank card
    let y = 4;
    cv.fill(x, y, w, 4, [22, 24, 40]);
    cv.text(x + 2, y, `Rating ${a.rating}${a.provisional ? '?' : ''}`, T.white, [22, 24, 40], true);
    cv.text(x + 2, y + 1, a.provisional ? 'Provisional: keep playing to get placed' : dv.name, a.provisional ? T.gray : T.gold, [22, 24, 40], true);
    if (!a.provisional) { const bw = Math.min(30, Math.floor(w / 2) - 6); bar(cv, x + 2, y + 2, bw, dv.frac, T.goldDim, T.gold); cv.text(x + 3 + bw, y + 2, `${dv.next - a.rating} to ${dv.nextName}`, T.dim, [22, 24, 40]); }
    cv.text(x + 2, y + 3, `Peak ${Math.round(a.s.peak)} · ${a.s.decisions.good + a.s.decisions.bad} graded decisions`, T.dim, [22, 24, 40]);
    const hx = x + Math.floor(w / 2) + 2;
    cv.text(hx, y, 'Accuracy (last 50)', T.gray, [22, 24, 40]);
    cv.text(hx, y + 1, acc == null ? '—' : `${acc}%`, acc == null ? T.dim : acc >= 85 ? AC.ok : acc >= 65 ? T.gold : AC.bad, [22, 24, 40], true);
    if (acc != null) bar(cv, hx, y + 2, Math.min(30, w - (hx - x) - 3), acc / 100, AC.bad, AC.ok);
    cv.text(hx, y + 3, a.s.run >= 3 ? `On fire: ${a.s.run} good decisions in a row` : 'Good decisions in a row build a streak', a.s.run >= 3 ? AC.fire : T.dim, [22, 24, 40]);
    y += 5;
    // grade counts
    const total = ACAD.LABELS.reduce((t, l) => t + (R.labels[l] || 0), 0) || 1;
    const colW = Math.floor(w / 2) - 2;
    cv.text(x, y, 'Your decisions', T.gold, null, true);
    ACAD.LABELS.forEach((l, i) => {
      const n = R.labels[l] || 0, yy = y + 1 + i;
      cv.text(x, yy, `${(LABEL_ICON[l] || '').padEnd(3)} ${l}`, LABEL_COL[l]);
      const bw = Math.max(4, colW - 24);
      bar(cv, x + 19, yy, bw, n / total, shade(LABEL_COL[l], 0.5), LABEL_COL[l]);
      cv.text(x + 20 + bw, yy, String(n), T.white);
    });
    // categories
    const cx = x + colW + 4;
    cv.text(cx, y, 'Where you win and leak', T.gold, null, true);
    Object.entries(ACAD.CATS).forEach(([k, name], i) => {
      const c = R.cats[k], yy = y + 1 + i; if (yy >= H - 3) return;
      const pc = c && c[1] ? c[0] / c[1] : null;
      cv.text(cx, yy, name.padEnd(20), c ? [210, 215, 230] : T.dim);
      cv.text(cx + 21, yy, pc == null ? '—' : `${Math.round(pc * 100)}%`.padStart(4), pc == null ? T.dim : pc >= 0.8 ? AC.ok : pc >= 0.6 ? T.gold : AC.bad, null, true);
      if (c) cv.text(cx + 26, yy, `of ${c[1]}`, T.dim);
    });
    y += Math.max(ACAD.LABELS.length, Object.keys(ACAD.CATS).length) + 2;
    // recent
    cv.text(x, y, 'Recent graded decisions', T.gold, null, true); y++;
    const rec = R.recent.slice().reverse();
    if (!rec.length) cv.text(x, y, 'Play some hands: every decision the coach can judge shows up here.', T.dim);
    for (const r of rec) {
      if (y >= H - 2) break;
      const d = r.delta >= 0 ? `+${r.delta}` : String(r.delta);
      cv.text(x, y, `${(LABEL_ICON[r.label] || '').padEnd(3)} ${r.label.padEnd(14)}`, LABEL_COL[r.label] || T.white, null, r.label === 'Mega blunder');
      cv.text(x + 19, y, d.padStart(6), r.delta >= 0 ? AC.ok : AC.bad);
      cv.text(x + 27, y, String(r.why || '').slice(0, w - 28), [190, 195, 210]);
      y++;
    }
    cv.center(H - 1, 'Esc back', T.dim);
  }
  key(k) { if (k === 'escape' || k === 'q' || k === 'enter' || k === 'backspace') this.back(); }
}

// The jukebox: every song in the game. Enter plays it; it keeps playing in all the menus.
class JukeboxScreen {
  constructor(back) { this.back = back; const ids = Object.keys(SONGS); this.ids = ids; this.sel = Math.max(0, ids.indexOf(menuSong())); }
  pick(id) { cfg.song = id; config.save(cfg); if (!cfg.music) { cfg.music = true; if (!cfg.musicVolume) cfg.musicVolume = 30; sound.init(cfg); } sound.setTrack(id, true); }
  draw(cv) {
    backdrop(cv);
    const W = cv.w, H = cv.h, now = Date.now(), playing = sound.nowPlaying(), mine = menuSong();
    cv.center(1, '♫  J U K E B O X  ♫', mix(T.gold, [255, 255, 255], 0.3 + 0.3 * Math.sin(now / 280)), null, true);
    cv.center(2, `${this.ids.length - 1} original songs · made for Mini Poker`, T.gray);
    const w = Math.min(64, W - 4), x0 = Math.round(W / 2 - w / 2), y0 = 4;
    const rows = Math.max(3, H - y0 - 4), top = Math.max(0, Math.min(this.ids.length - rows, this.sel - Math.floor(rows / 2)));
    this.ids.slice(top, top + rows).forEach((id, k) => {
      const i = top + k, y = y0 + k, on = i === this.sel, isPlaying = id === playing || (id === 'shuffle' && mine === 'shuffle');
      const bg = on ? [50, 40, 90] : k % 2 ? [16, 16, 30] : [20, 20, 36];
      cv.fill(x0, y, w, 1, bg);
      // little equalizer on the song that is playing
      if (isPlaying && id !== 'shuffle') for (let b = 0; b < 3; b++) cv.set(x0 + 1 + b, y, '▁▂▃▄▅▆▇'[Math.floor((Math.sin(now / (120 + b * 37) + b * 2) * 0.5 + 0.5) * 6.99)], T.green, bg);
      else cv.text(x0 + 1, y, id === 'shuffle' ? '' : String(i).padStart(2), T.dim, bg);
      cv.text(x0 + 5, y, SONGS[id], on ? [255, 255, 255] : isPlaying ? T.green : [215, 215, 230], bg, on || isPlaying);
      const tag = id === 'shuffle' ? (mine === 'shuffle' ? 'ON · new song when one ends' : 'plays them all') : GENRE[id] || '';
      cv.text(x0 + w - tag.length - 2, y, tag, on ? T.gold : [140, 140, 170], bg);
      screen.addHot(x0, y, w, null, () => { this.sel = i; this.pick(id); });
    });
    const p = playing && SONGS[playing];
    cv.center(H - 3, p ? `Now playing: ${p}${mine === 'shuffle' ? '  (shuffle)' : ''}` : cfg.music ? 'Loading music…' : 'Music is off · pick a song to turn it on', p ? T.green : T.gray, null, true);
    cv.center(H - 1, '↑↓ choose · Enter play · Esc back', T.dim);
  }
  key(k) {
    const n = this.ids.length;
    if (k === 'up') this.sel = (this.sel + n - 1) % n;
    else if (k === 'down') this.sel = (this.sel + 1) % n;
    else if (k === 'enter' || k === 'space') { this.pick(this.ids[this.sel]); sound.play('select'); }
    else if (k === 'escape' || k === 'q' || k === 'backspace') this.back();
  }
}
function click() { sound.play('click', { gain: 0.6, minGap: 20 }); }
function select() { sound.play('select', { gain: 0.7 }); }

function toast(title, text, color = T.gold) {
  toasts.push({ title, text, color, at: Date.now() });
  if (toasts.length > 3) toasts.shift();
}

// Prize pop-ups in the top-right corner: big boxes with a spaced-out title and room for two
// lines of detail, so a gift, level-up or achievement is hard to miss. They stay TOAST_LIFE ms.
const TOAST_LIFE = 6500, TOAST_W = 64;
function wrap2(text, n) {
  if (text.length <= n) return [text];
  let cut = text.lastIndexOf(' ', n); if (cut < n * 0.5) cut = n;
  const rest = text.slice(cut).trim();
  return [text.slice(0, cut).trim(), rest.length > n ? rest.slice(0, n - 1) + '…' : rest];
}
function drawToasts(cv) {
  const now = Date.now();
  let y = 1;
  for (let i = toasts.length - 1; i >= 0; i--) if (now - toasts[i].at > TOAST_LIFE) toasts.splice(i, 1);
  for (const t of toasts) {
    const age = now - t.at;
    const maxW = Math.min(cv.w - 2, TOAST_W);
    const spaced = [...t.title].join(' ');
    const title = spaced.length + 8 <= maxW ? spaced : t.title;
    const w = maxW; // one width for every pop-up, so a stack lines up
    const lines = wrap2(t.text, w - 6), h = 5 + lines.length;
    if (y + h > cv.h) break; // small window: show what fits
    const slide = age < 300 ? (1 - age / 300) * (w + 2) : age > TOAST_LIFE - 400 ? ((age - (TOAST_LIFE - 400)) / 400) * (w + 2) : 0;
    const x = Math.round(cv.w - w - 1 + slide);
    const bg = [30, 26, 12];
    cv.box(x, y, w, h, t.color, bg, 'round');
    const sparkle = '✦✧'[Math.floor(age / 200) % 2];
    const head = `${sparkle} ${title} ${sparkle}`;
    cv.text(x + Math.max(2, Math.floor((w - head.length) / 2)), y + 1, head.slice(0, w - 4), t.color, bg, true);
    cv.text(x + 3, y + 2, '─'.repeat(w - 6), shade(t.color, 0.5), bg);
    lines.forEach((l, i) => cv.text(x + 3, y + 3 + i, l, T.white, bg, i === 0));
    y += h;
  }
}

// A gift the house marks "big" takes over the screen for a few seconds (any key closes it).
let bigGift = null;
const BIG = {
  '$': [' ▄█▄ ', '█▄▄  ', ' ▀▀█▄', '▀▄▄█▀', '  ▀  '], ',': ['   ', '   ', '   ', ' ▄ ', '▄▀ '],
  0: ['▄███▄', '█   █', '█   █', '█   █', '▀███▀'], 1: [' ▄█ ', '▀ █ ', '  █ ', '  █ ', '▄███'],
  2: ['▄███▄', '▀   █', ' ▄▄█▀', '█▀   ', '█████'], 3: ['████▄', '    █', ' ███ ', '    █', '████▀'],
  4: ['█   █', '█   █', '█████', '    █', '    █'], 5: ['█████', '█    ', '████▄', '    █', '████▀'],
  6: ['▄███ ', '█    ', '████▄', '█   █', '▀███▀'], 7: ['█████', '   █▀', '  █▀ ', ' █▀  ', ' █   '],
  8: ['▄███▄', '█   █', '▄███▄', '█   █', '▀███▀'], 9: ['▄███▄', '█   █', '▀████', '    █', ' ███▀'],
  B: ['████ ', '█   █', '████ ', '█   █', '████ '], M: ['█▄ ▄█', '█▀█▀█', '█ ▀ █', '█   █', '█   █'], K: ['█  ▄▀', '█▄▀  ', '██▄  ', '█ ▀▄ ', '█   █'], '.': ['  ', '  ', '  ', '  ', '▄ '],
};
// The show: a fake jackpot rolls through millions, slows down… and lands on the real amount.
const BIG_ROLL = 2600, BIG_LIFE = 10000;
function startBigGift(e) {
  bigGift = { amount: e.amount, note: e.note, at: Date.now(), seed: Math.random() * 1e6 };
  const me = bigGift;
  sound.play('bugle', { minGap: 0 });
  for (let t = 300; t < BIG_ROLL; t += 90 + t / 12) setTimeout(() => { if (bigGift === me) sound.play('tick', { minGap: 0, gain: 0.6 }); }, t);
  setTimeout(() => { if (bigGift === me) sound.play('reelstop', { minGap: 0 }); }, BIG_ROLL);
  setTimeout(() => { if (bigGift === me) sound.play(me.amount >= 1e6 ? 'megawin' : 'lose', { minGap: 0 }); }, BIG_ROLL + 450);
}
function bigWord(cv, x, y, str, color, bg) {
  const glyphs = [...str].map(ch => BIG[ch]).filter(Boolean);
  const gw = glyphs.reduce((a, g) => a + g[0].length + 1, -1);
  let cx = Math.round(x - gw / 2);
  for (const g of glyphs) { for (let r = 0; r < 5; r++) cv.text(cx, y + r, g[r], color, bg, true); cx += g[0].length + 1; }
  return gw;
}
function drawBigGift(cv) {
  if (!bigGift) return;
  const age = Date.now() - bigGift.at;
  if (age > BIG_LIFE) { bigGift = null; return; }
  const landed = age >= BIG_ROLL, flash = Math.floor(age / 160) % 4;
  const colors = [T.gold, T.green, T.magenta, T.cyan], col = colors[flash];
  // the whole screen dims and chips + dollar signs rain down behind the box
  cv.tint(0, 0, cv.w, cv.h, [0, 0, 0], 0.65);
  for (let i = 0; i < Math.min(90, cv.w); i++) {
    const h = Math.sin(bigGift.seed + i * 12.9898) * 43758.5453, r = h - Math.floor(h);
    const x = Math.floor(r * cv.w), speed = 6 + r * 14, y = Math.floor((age / 1000 * speed + r * cv.h * 3) % (cv.h + 4)) - 2;
    if (cv.inside(x, y)) cv.text(x, y, i % 3 ? '●' : '$', i % 3 ? [T.gold, T.green, T.red, T.cyan][i % 4] : T.gold, undefined, true);
  }
  const shake = landed && age < BIG_ROLL + 350 ? (Math.floor(age / 40) % 2 ? 1 : -1) : 0;
  const w = Math.min(cv.w - 2, 70), h = Math.min(cv.h - 2, 19), x = Math.round((cv.w - w) / 2) + shake, y = Math.round((cv.h - h) / 2), bg = [18, 14, 4];
  cv.box(x, y, w, h, col, bg, 'double');
  const center = (row, str, c, bold) => { str = String(str).slice(0, w - 4); cv.text(x + Math.round((w - [...str].length) / 2), y + row, str, c, bg, bold); };
  const stars = '✦ ✧ '.repeat(30).slice(flash % 2 ? 2 : 0, w - 4 + (flash % 2 ? 2 : 0));
  center(1, stars, col);
  center(2, landed ? '!!! MASSIVE GIFT ALERT !!!' : 'INCOMING TRANSFER FROM THE HOUSE', col, true);
  center(3, landed ? 'YOU WON' : ['calculating your fortune', 'calculating your fortune.', 'calculating your fortune..', 'calculating your fortune...'][Math.floor(age / 300) % 4], T.white);
  // the roll: big random numbers that slow down, then the real amount
  let shown = bigGift.amount;
  if (!landed) {
    const step = Math.floor(Math.pow(age / BIG_ROLL, 2.2) * 40), hh = Math.sin(bigGift.seed + step * 7.13) * 99999.77;
    shown = 1000000 + Math.floor((hh - Math.floor(hh)) * 8999999);
  }
  const txt = '$' + fmt(shown), bounce = landed && age < BIG_ROLL + 500 ? Math.round((1 - (age - BIG_ROLL) / 500) * 2) : 0;
  const gw = [...txt].reduce((a, ch) => a + (BIG[ch] ? BIG[ch][0].length + 1 : 0), -1);
  if (gw <= w - 4) bigWord(cv, x + w / 2, y + 5 - bounce, txt, landed ? colors[(flash + 1) % 4] : T.white, bg);
  else center(7, txt, T.gold, true);
  if (landed) {
    center(11, bigGift.note, T.white, true);
    if (age > BIG_ROLL + 900) center(13, bigGift.amount < 100 ? 'The house has spoken. Your life is changed forever.' : 'The house has spoken.', T.dim);
    if (age > BIG_ROLL + 1600 && bigGift.amount < 100) center(14, 'Please do not spend it all at once.', T.dim);
  }
  center(h - 3, stars, col);
  if (age > BIG_ROLL + 600) center(h - 2, "press any key", T.dim);
}

// A felt (a little table with three cards on it) or a card back (two cards), drawn in a box.
const CHIP_VALUES = ['$1M', '$100K', '$25K', '$5K', '$1K', '$500', '$100', '$25', '$5', '$1'];
const CLASSIC_CHIPS = [[24, 24, 28], [30, 180, 200], [220, 80, 160], [245, 120, 30], [235, 185, 40], [140, 80, 210], [36, 36, 42], [34, 150, 80], [200, 36, 48], [228, 228, 228]];
function drawCosmetic(cv, kind, key, px, py, pw, ph, bgc = BOX_BG) {
  if (kind === 'chip') { // the ten chips on a strip of felt, with their values
    const cols = (T.CHIPSETS[key] && T.CHIPSETS[key].colors) || CLASSIC_CHIPS, felt = [22, 92, 58];
    cv.fill(px, py, pw, ph, felt);
    const per = Math.min(10, Math.max(5, Math.floor((pw - 2) / 6))), rows = Math.ceil(10 / per);
    for (let i = 0; i < 10; i++) {
      const r = Math.floor(i / per), c = i % per, cx = px + 1 + c * 6, cy = py + Math.floor((ph - rows * 3) / 2) + r * 3;
      if (cy + 1 >= py + ph) continue;
      cv.text(cx, cy, '●●●', cols[i], felt, true);
      cv.text(cx, cy + 1, CHIP_VALUES[i].padEnd(5).slice(0, 5), [220, 240, 225], felt);
    }
    return;
  }
  if (kind === 'felt') {
    const f = T.FELTS[key];
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
      const dx = (i + 0.5 - pw / 2) / (pw / 2), dy = (j + 0.5 - ph / 2) / (ph / 2);
      const d = Math.pow(Math.pow(Math.abs(dx), 2.4) + Math.pow(Math.abs(dy), 2.4), 1 / 2.4);
      const c = d <= 0.86 ? mix(f.center, f.edge, Math.pow(d / 0.86, 1.8)) : d <= 1 ? mix(f.rail[0], f.rail[1], (d - 0.86) / 0.14) : bgc;
      cv.set(px + i, py + j, ' ', null, c);
    }
    const cx = Math.round(px + pw / 2 - 9), cy = Math.round(py + ph / 2 - 1);
    [[14, 0], [13, 1], [12, 2]].forEach(([r, su], k) => drawCard(cv, cx + k * 6, cy, { r, s: su }, 'md'));
  } else {
    const saved = T.back; T.back = T.BACKS[key];
    const cx = Math.round(px + pw / 2 - 11);
    drawBack(cv, cx, py + 1, 'xl'); drawBack(cv, cx + 12, py + 2, 'lg');
    T.back = saved;
  }
}

// ── celebration effects drawn over any screen ──
// level: a banner with the new level in giant digits (2.4s, never takes your keys)
// unlock: a new felt or card back revealed behind a burst of sparkles (any key closes it)
const FX_LIFE = { level: 2400, unlock: 4200 };
let fx = null;
const fxQueue = [];
function showFx(e) { fxQueue.push(Object.assign({ seed: Math.random() * 1e6 }, e)); if (fxQueue.length > 4) fxQueue.shift(); }
function fxKey() { // true when the key was used to close an effect
  if (fx && fx.type === 'unlock' && Date.now() - fx.at > 500) { fx = null; return true; }
  return false;
}
function sparkles(cv, cx, cy, age, seed, n, radius, colors) {
  for (let i = 0; i < n; i++) {
    const h = Math.sin(seed + i * 78.233) * 43758.5453, r = h - Math.floor(h);
    const a = r * Math.PI * 2 + i, sp = 0.6 + ((i * 37) % 10) / 10, d = Math.min(1, age / 900) * radius * sp;
    const x = Math.round(cx + Math.cos(a) * d * 2), y = Math.round(cy + Math.sin(a) * d);
    if (cv.inside(x, y)) cv.text(x, y, '✦✧·*'[(i + Math.floor(age / 120)) % 4], colors[i % colors.length], undefined, true);
  }
}
function drawFx(cv) {
  const now = Date.now();
  if (fx && now - fx.at > FX_LIFE[fx.type]) fx = null;
  if (!fx && fxQueue.length && !bigGift && !scratchGift) { fx = fxQueue.shift(); fx.at = now; if (fx.type === 'unlock') sound.play('unlock', { minGap: 0 }); }
  if (!fx || bigGift || scratchGift) return;
  const age = now - fx.at, life = FX_LIFE[fx.type], out = Math.max(0, (age - (life - 300)) / 300);
  const rainbow = [T.gold, T.cyan, T.magenta || [255, 90, 200], T.green];
  const col = rainbow[Math.floor(age / 140) % rainbow.length];
  if (fx.type === 'level') {
    const w = Math.min(cv.w - 2, 60), h = 9, x = Math.round((cv.w - w) / 2), slide = age < 250 ? Math.round((1 - age / 250) * -h) : Math.round(out * -h);
    const y = Math.max(1, Math.round(cv.h * 0.18)) + slide, bg = [16, 22, 40];
    sparkles(cv, cv.w / 2, y + 4, age, fx.seed, 26, 12, rainbow);
    cv.box(x, y, w, h, fx.rankUp ? fx.rankUp.color : col, bg, 'double');
    const head = fx.rankUp ? `◆ RANK UP: ${fx.rankUp.name.toUpperCase()} ◆` : fx.prestige ? `✦ PRESTIGE ${fx.prestige} ✦` : '✦ L E V E L   U P ✦';
    cv.text(x + Math.round((w - [...head].length) / 2), y + 1, head, col, bg, true);
    const num = String(fx.level), gw = [...num].reduce((a, ch) => a + BIG[ch][0].length + 1, -1);
    const bounce = age < 600 ? Math.round(Math.abs(Math.sin(age / 90)) * (1 - age / 600) * 1.5) : 0;
    bigWord(cv, x + w / 2, y + 2 - bounce, num, mix(T.white, col, 0.4), bg);
    const sub = fx.rankUp ? `Level ${fx.level}` : fx.prestige ? `+${fx.prestige * 10}% XP forever` : fx.title ? `Title: ${fx.title}` : '';
    if (sub) cv.text(x + Math.round((w - sub.length) / 2), y + 7, sub, T.white, bg, true);
    return;
  }
  // unlock reveal
  cv.tint(0, 0, cv.w, cv.h, [0, 0, 0], Math.min(0.6, age / 400) * (1 - out));
  const w = Math.min(cv.w - 2, 52), h = Math.min(cv.h - 2, 18), x = Math.round((cv.w - w) / 2), y = Math.round((cv.h - h) / 2), bg = [24, 14, 36];
  const grow = Math.min(1, age / 350), ww = Math.max(6, Math.round(w * grow)), hh = Math.max(3, Math.round(h * grow));
  const bx = Math.round(x + (w - ww) / 2), by = Math.round(y + (h - hh) / 2);
  sparkles(cv, cv.w / 2, cv.h / 2, age, fx.seed, 40, 18, rainbow);
  cv.box(bx, by, ww, hh, col, bg, 'double');
  if (grow < 1) return;
  const center = (row, str, c, bold) => cv.text(x + Math.round((w - [...str].length) / 2), y + row, str, c, bg, bold);
  center(1, `✦  NEW ${KIND_NAME[fx.kind].toUpperCase()} UNLOCKED  ✦`, col, true);
  if (age > 450) drawCosmetic(cv, fx.kind, fx.key, x + 3, y + 3, w - 6, h - 8, bg);
  else center(Math.floor(h / 2), '?', T.white, true);
  center(h - 4, fx.label, T.gold, true);
  center(h - 3, fx.more ? `+${fx.more} more · Profile → Unlockables to equip` : 'Profile → Unlockables to equip it', T.gray);
  if (age > 500) center(h - 2, 'any key', T.dim);
}

// ── scratcher gift: a golden ticket the house sends; each key scratches a box ──
// Three boxes show the real prize; the chips were already added when the gift arrived.
let scratchGift = null;
const shortMoney = v => v >= 1e9 ? `$${+(v / 1e9).toFixed(v % 1e9 ? 1 : 0)}B` : v >= 1e6 ? `$${+(v / 1e6).toFixed(v % 1e6 ? 1 : 0)}M` : v >= 1e3 ? `$${+(v / 1e3).toFixed(v % 1e3 ? 1 : 0)}K` : `$${v}`;
function startScratchGift(e) {
  const prize = shortMoney(e.amount), decoys = ['$5', '$50', '$500', '$5K', '$1', '$25'].filter(d => d !== prize);
  const cells = [prize, prize, prize];
  const used = {};
  while (cells.length < 9) { const d = decoys[Math.floor(Math.random() * decoys.length)]; if ((used[d] || 0) < 2) { used[d] = (used[d] || 0) + 1; cells.push(d); } }
  for (let i = 8; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  // scratch the decoys first and the three prizes last, so it builds up to the win
  const mixUp = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const order = [...mixUp([...cells.keys()].filter(i => cells[i] !== prize)), ...mixUp([...cells.keys()].filter(i => cells[i] === prize))];
  scratchGift = { amount: e.amount, note: e.note, prize, cells, order, opened: [], at: Date.now(), doneAt: 0, seed: Math.random() * 1e6 };
  sound.play('bugle', { minGap: 0 });
}
function scratchKey() { // true when the ticket used the key
  const g = scratchGift;
  if (!g) return false;
  const now = Date.now();
  if (g.doneAt) { if (now - g.doneAt > 900) scratchGift = null; return true; }
  if (now - g.at < 500) return true;
  const i = g.order[g.opened.length];
  g.opened.push({ i, at: now });
  const prizes = g.opened.filter(o => g.cells[o.i] === g.prize).length;
  sound.play(g.cells[i] === g.prize ? 'reelstop' : 'tick', { minGap: 0 });
  if (g.opened.length === 9) { g.doneAt = now; setTimeout(() => { if (scratchGift === g) sound.play('megawin', { minGap: 0 }); }, 250); }
  else if (prizes === 2 && g.cells[i] === g.prize) sound.play('bugle', { minGap: 0 });
  return true;
}
function drawScratchGift(cv) {
  const g = scratchGift;
  if (!g) return;
  const now = Date.now(), won = g.doneAt && now - g.doneAt > 250;
  cv.tint(0, 0, cv.w, cv.h, [0, 0, 0], 0.7);
  const w = Math.min(cv.w - 2, 62), h = Math.min(cv.h - 1, 24), x = Math.round((cv.w - w) / 2), y = Math.round((cv.h - h) / 2);
  const paper = [250, 232, 160], ink = [120, 70, 0], edge = won ? [[255, 210, 80], [255, 120, 220], [90, 230, 255], [120, 255, 140]][Math.floor(now / 140) % 4] : [200, 150, 30];
  if (won) sparkles(cv, cv.w / 2, cv.h / 2, now - g.doneAt, g.seed, 50, 26, [T.gold, T.cyan, T.green, [255, 90, 200]]);
  cv.box(x, y, w, h, edge, paper, 'double');
  const center = (row, str, c, bold, bg = paper) => cv.text(x + Math.round((w - [...str].length) / 2), y + row, str, c, bg, bold);
  center(1, '★  H O U S E   G O L D E N   T I C K E T  ★', [170, 40, 60], true);
  center(2, won ? `THREE ${g.prize}! YOU WON!` : 'Match 3 to win that prize', won ? [200, 20, 60] : ink, won);
  // 3x3 boxes; covered ones are silver foil, freshly scratched ones wipe open left to right
  const bw = Math.min(16, Math.floor((w - 8) / 3)), bh = 3, gx = x + Math.round((w - (bw * 3 + 4)) / 2), gy = y + 4;
  const matched = won ? g.prize : null;
  g.cells.forEach((v, i) => {
    const bx = gx + (i % 3) * (bw + 2), by = gy + Math.floor(i / 3) * (bh + 1);
    const o = g.opened.find(q => q.i === i), wipe = o ? Math.min(1, (now - o.at) / 220) : 0;
    const hit = v === matched, blink = hit && Math.floor(now / 200) % 2;
    for (let j = 0; j < bh; j++) for (let k = 0; k < bw; k++) {
      const open = k < wipe * bw;
      const bg = open ? (hit ? (blink ? [255, 220, 90] : [255, 240, 180]) : [255, 248, 225]) : mix([175, 178, 190], [215, 218, 228], ((k + j * 3 + i) % 5) / 5);
      cv.set(bx + k, by + j, open ? ' ' : '░', open ? null : [140, 142, 155], bg);
    }
    if (wipe >= 1) { const c = v === g.prize ? [200, 20, 60] : ink; cv.text(bx + Math.round((bw - v.length) / 2), by + 1, v, c, hit ? (blink ? [255, 220, 90] : [255, 240, 180]) : [255, 248, 225], true); }
  });
  const left = 9 - g.opened.length, found = g.opened.filter(o => g.cells[o.i] === g.prize).length;
  if (!won) {
    center(h - 5, found === 2 ? `ONE MORE ${g.prize}…!` : found ? `${found} × ${g.prize} so far` : ' ', [200, 20, 60], true);
    center(h - 3, `${left} box${left === 1 ? '' : 'es'} left`, ink);
    if (now - g.at > 500) center(h - 2, 'press any key (or click) to scratch', [150, 110, 40]);
  } else {
    let txt = '$' + fmt(g.amount);
    if ([...txt].reduce((a, ch) => a + (BIG[ch] ? BIG[ch][0].length + 1 : 0), -1) > w - 4) txt = g.prize;
    if (h >= 24) bigWord(cv, x + w / 2, y + 15, txt, [200, 20, 60], paper);
    center(h >= 24 ? h - 3 : h - 6, `$${fmt(g.amount)} added to your bankroll`, [200, 20, 60], true);
    if (h < 24) center(h - 4, String(g.note || '').slice(0, w - 4), ink, true);
    if (now - g.doneAt > 900) center(h - 2, `${String(g.note || '').slice(0, w - 22)} · any key`, [150, 110, 40]);
  }
}

// ───────────────────────────── shared drawing ─────────────────────────────
const FONT = {
  H: ['█   █', '█   █', '█████', '█   █', '█   █'],
  O: [' ███ ', '█   █', '█   █', '█   █', ' ███ '],
  L: ['█    ', '█    ', '█    ', '█    ', '█████'],
  D: ['████ ', '█   █', '█   █', '█   █', '████ '],
  "'": ['█', '█', ' ', ' ', ' '],
  E: ['█████', '█    ', '████ ', '█    ', '█████'],
  M: ['█   █', '██ ██', '█ █ █', '█   █', '█   █'],
};

function drawTitle(cv, y) {
  const word = "HOLD'EM";
  const glyphs = [...word].map(ch => FONT[ch]);
  const width = glyphs.reduce((a, g) => a + g[0].length + 1, -1);
  const x0 = Math.round(cv.w / 2 - width / 2);
  const t = Date.now() / 1000;
  for (let pass = 0; pass < 2; pass++) {
    let x = x0;
    glyphs.forEach(g => {
      for (let r = 0; r < 5; r++) for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] !== '█') continue;
        if (pass === 0) { cv.set(x + c + 1, y + r + 1, ' ', null, [4, 4, 8]); continue; }
        const shine = Math.max(0, Math.sin(t * 2 - (x + c) / 6)) ** 8;
        const col = mix(mix([255, 220, 110], [230, 120, 40], r / 4), [255, 255, 230], shine * 0.8);
        cv.set(x + c, y + r, '█', col, null);
      }
      x += g[0].length + 1;
    });
  }
  return width;
}

function backdrop(cv) {
  const t = Date.now() / 1000;
  const glow = mix(T.feltEdge, T.feltCenter, 0.4);
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const dx = (x - cv.w / 2) / cv.w, dy = (y - cv.h * 0.45) / cv.h;
    const v = Math.max(0, 1 - Math.sqrt(dx * dx * 1.2 + dy * dy * 3) * 1.6);
    cv.set(x, y, ' ', null, mix([6, 7, 14], glow, v * 0.75));
  }
  if (!T.animations) return;
  const suits = ['♠', '♥', '♦', '♣'];
  for (let k = 0; k < 18; k++) {
    const sx = (k * 37.7 + t * (1 + (k % 3)) * 1.3) % cv.w;
    const sy = (k * 13.3 + Math.sin(t * 0.5 + k) * 2 + t * 0.6 * (k % 2 ? 1 : -1) + cv.h * 10) % cv.h;
    const b = cv.getBg(Math.round(sx), Math.round(sy));
    cv.set(sx, sy, suits[k % 4], mix(b, k % 4 === 1 || k % 4 === 2 ? [200, 50, 70] : [140, 150, 170], 0.35), null);
  }
}

function centerBox(cv, w, h, title, color = T.gold) {
  w = Math.min(w, cv.w - 2); h = Math.min(h, cv.h);
  const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(cv.h / 2 - h / 2));
  for (let j = 1; j <= h; j++) for (let i = 2; i <= w + 1; i++) cv.set(x + i, y + j, null, null, shade(cv.getBg(x + i, y + j), 0.45));
  cv.box(x, y, w, h, color, BOX_BG);
  if (title) cv.center(y, ` ${title} `, color, BOX_BG, true, x + w / 2);
  return { x, y, w, h };
}

function bar(cv, x, y, w, frac, c1, c2) {
  const n = Math.round(clamp(frac, 0, 1) * w);
  for (let i = 0; i < w; i++) cv.set(x + i, y, i < n ? '█' : '░', i < n ? mix(c1, c2, i / Math.max(1, w)) : T.dim, null);
}

function profileLine(cv, y) {
  const lp = profile.levelProgress();
  const parts = [
    [cfg.name || 'Player', T.cyan, true], ['  Lv ' + lp.level + ' ', T.white, true], ...(profile.prestige ? [['✦' + profile.prestige + ' ', [255, 120, 220], true]] : []), [profile.title, T.gold, true], ['  ◆ ' + profile.rank.name, profile.rank.color, true],
  ];
  const right = `   Bankroll $${fmt(profile.bankroll)}   ★ ${profile.unlockedCount()}/${ACHIEVEMENTS.length}`;
  const total = parts.reduce((a, p) => a + p[0].length, 0) + 12 + right.length;
  let x = Math.round(cv.w / 2 - total / 2);
  for (const [t, c, b] of parts) x += cv.text(x, y, t, c, null, b);
  x += 1;
  bar(cv, x, y, 10, lp.frac, T.orange, T.gold); x += 11;
  cv.text(x, y, right, T.gold, null, true);
}

// ───────────────────────────── menu screen ─────────────────────────────
// A poker word a day on the main menu: the player is a beginner, so teach one term at a time.
function drawWordOfDay(cv, top, bottom) {
  if (bottom - top < 4 || cv.w < 60) return;
  const G = require('./academy').GLOSSARY, day = Math.floor(Date.now() / 864e5), [word, , meaning] = G[day % G.length];
  const w = Math.min(cv.w - 6, 76), x = Math.round(cv.w / 2 - w / 2), y = Math.round((top + bottom) / 2) - 2;
  const lines = wrapWords(meaning, w - 4).slice(0, Math.max(1, bottom - y - 2));
  cv.text(x + 1, y, `✎ Poker word of the day: ${word}`, T.gold, null, true);
  lines.forEach((l, i) => cv.text(x + 3, y + 1 + i, l, [185, 190, 205]));
}
function wrapWords(text, width) {
  const out = []; let line = '';
  for (const word of String(text).split(/\s+/)) { if ((line + ' ' + word).trim().length > width) { out.push(line); line = word; } else line = (line + ' ' + word).trim(); }
  if (line) out.push(line);
  return out;
}

class Menu {
  constructor(title, items, opts = {}) { this.title = title; this.items = items; this.sel = 0; this.opts = opts; }
  draw(cv) {
    backdrop(cv);
    const compact = cv.h < 28;
    const ty = compact ? 1 : Math.max(1, Math.floor(cv.h / 2 - 13));
    drawTitle(cv, ty);
    if (cv.w >= 70) {
      const ax = Math.round(cv.w / 2 - 30), bx = Math.round(cv.w / 2 + 23);
      drawCard(cv, ax - 6, ty, { r: 14, s: 0 }, 'lg'); drawCard(cv, ax - 2, ty + 1, { r: 13, s: 1 }, 'lg');
      drawCard(cv, bx, ty + 1, null, 'lg'); drawCard(cv, bx + 4, ty, { r: 14, s: 3 }, 'lg');
    }
    cv.center(ty + 6, cv.w >= 72 ? 'T E X A S   H O L D \' E M   ·   T E R M I N A L   E D I T I O N' : "TEXAS HOLD'EM · TERMINAL EDITION", mix(T.feltText, [255, 255, 255], 0.2));
    if (!this.opts.noProfile) {
      profileLine(cv, ty + 7);
      const ch = profile.ensureChallenges();
      const done = ch.list.filter(c => c.done).length;
      const next = ch.list.find(c => !c.done);
      const line = next ? `Daily ${done}/${profile.ensureChallenges().list.length} · ${next.desc} (${next.progress}/${next.goal}) +$${fmt(next.reward)}` : 'Daily challenges complete! New ones tomorrow';
      cv.center(ty + 8, line.slice(0, cv.w - 2), next ? [170, 200, 255] : T.green);
    }
    let y = ty + (compact ? 9 : 10);
    if (this.title) { cv.center(y, this.title, T.gold, null, true); y += compact ? 1 : 2; }
    const w = Math.min(cv.w - 4, this.opts.width || 44);
    const x = Math.round(cv.w / 2 - w / 2);
    const step = compact || this.items.length > 7 ? 1 : 2;
    const maxRows = Math.max(3, Math.floor((cv.h - y - 3) / step));
    const off = clamp(this.sel - maxRows + 2, 0, Math.max(0, this.items.length - maxRows));
    this.items.slice(off, off + maxRows).forEach((it, k) => {
      const i = k + off;
      const on = i === this.sel;
      const label = typeof it.label === 'function' ? it.label() : it.label;
      const locked = it.locked && it.locked();
      const bg = on ? [40, 46, 84] : null;
      if (on) { cv.fill(x, y, w, 1, bg); cv.text(x + 1, y, '▶', T.gold, bg, true); }
      cv.text(x + 3, y, label.slice(0, w - 4), locked ? T.dim : on ? T.white : [170, 175, 190], bg, on);
      screen.addHot(x, y, w, null, () => { this.sel = i; this.key('enter'); });
      const right = it.right ? (typeof it.right === 'function' ? it.right() : it.right) : '';
      if (right) cv.text(x + w - right.length - 1, y, right, locked ? T.dim : on ? T.gold : T.goldDim, bg, on);
      y += step;
    });
    const it = this.items[this.sel];
    const hint = it && (typeof it.hint === 'function' ? it.hint() : it.hint);
    if (hint) cv.center(Math.min(cv.h - 3, y + (step === 2 ? 0 : 1)), hint.slice(0, cv.w - 2), T.gray);
    if (this.opts.wordOfDay) drawWordOfDay(cv, y + (step === 2 ? 2 : 3), cv.h - 3);
    cv.center(cv.h - 1, `↑↓ or 1-9 choose · Enter select · Esc back      v${pkg.version}`, T.dim);
    const song = sound.nowPlaying && sound.PLAYLIST && sound.PLAYLIST[sound.nowPlaying()];
    if (song && cfg.music && cfg.musicVolume && cv.w >= 90) cv.text(2, cv.h - 1, `♪ ${song}`.slice(0, 26), [120, 200, 150]); // what's playing, bottom-left
    if (this.opts.footer) cv.center(cv.h - 2, typeof this.opts.footer === 'function' ? this.opts.footer() : this.opts.footer, T.dim);
  }
  key(k) {
    if (k === 'up' || k === 'k') { this.sel = (this.sel + this.items.length - 1) % this.items.length; click(); }
    else if (k === 'down' || k === 'j' || k === 'tab') { this.sel = (this.sel + 1) % this.items.length; click(); }
    else if (k === 'enter' || k === 'space' || k === 'right') { const it = this.items[this.sel]; if (it.locked && it.locked()) { sound.play('error'); toast('Locked', it.lockText ? it.lockText() : 'Not available yet', T.red); return; } select(); it.action(); }
    else if (k === 'escape' || k === 'q' || k === 'left') { if (this.opts.back) { click(); this.opts.back(); } }
    else if (/^[1-9]$/.test(k) && this.items[+k - 1]) { this.sel = +k - 1; this.key('enter'); }
  }
}

class Prompt {
  constructor(label, initial, onDone, onCancel, opts = {}) { Object.assign(this, { label, value: initial || '', onDone, onCancel, opts }); }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 4, 58);
    const { x, y } = centerBox(cv, w, 8, this.opts.title || 'Mini Poker');
    cv.text(x + 3, y + 2, this.label.slice(0, w - 6), T.white, BOX_BG, true);
    cv.fill(x + 3, y + 4, w - 6, 1, [34, 38, 64]);
    const blink = Math.floor(Date.now() / 500) % 2 ? '▌' : ' ';
    cv.text(x + 4, y + 4, ((this.opts.secret ? '●'.repeat(this.value.length) : this.value) + blink).slice(-(w - 8)), T.cyan, [34, 38, 64], true);
    if (this.opts.hint) cv.text(x + 3, y + 6, this.opts.hint.slice(0, w - 6), T.gray, BOX_BG);
    cv.center(cv.h - 1, 'Enter confirm · Esc back', T.dim);
  }
  key(k) {
    if (k === 'enter') { const v = this.value.trim(); if (v || this.opts.allowEmpty) { select(); this.onDone(v); } }
    else if (k === 'escape') this.onCancel && this.onCancel();
    else if (k === 'backspace') this.value = this.value.slice(0, -1);
    else if (k === 'space') { if (this.opts.spaces !== false && this.value.length < (this.opts.max || 40)) this.value += ' '; }
    else if (k.length === 1 && k >= ' ' && this.value.length < (this.opts.max || 40) && (!this.opts.digits || /\d/.test(k))) this.value += this.opts.upper ? k.toUpperCase() : k;
  }
}

// Web account: link this computer's save to a username + PIN on the website, so the
// terminal game and mini-poker.up.railway.app/play share one save (src/cloud.js).
// after a download the game must not save its old copy over the new files: leave at once
function exitForReload() {
  if (lanServer) lanServer.close();
  screen.leave();
  console.log('\n  Your web save is on this computer now. Start Mini Poker again to play with it! ♠♥♦♣\n');
  process.exit(0);
}
function webAccountFlow(back) {
  const cloud = require('./cloud');
  const l = cloud.readLink();
  if (l) {
    return setScreen(new Menu(`Web account: ${l.user}`, [
      { label: 'Sync now', hint: 'Upload or download whichever save is newer', action: () => { setScreen(new Message('Syncing…', ['One moment…'], back)); profile.save(); config.save(cfg); cloud.pull().then(r => (r.ok && r.direction === 'down' ? exitForReload() : r.ok ? cloud.push() : r)).then(r => r && setScreen(new Message(r.ok ? 'Synced' : 'Sync failed', r.ok ? [r.direction === 'down' ? 'Downloaded your web save. Restart the game to load it.' : r.direction === 'up' ? 'Uploaded this computer\'s save to the web.' : 'Already up to date.', `Play in a browser: ${cloud.BASE}/play`, `Log in as ${l.user} with your PIN.`] : [r.busy ? 'You are playing on the web right now. Close that tab first.' : r.error || 'Unknown error'], back))); } },
      { label: 'Unlink this computer', hint: 'Stop syncing. Both saves stay where they are', action: () => { cloud.unlink(); setScreen(new Message('Unlinked', ['This computer no longer syncs with the web account.', 'Your save here is untouched.'], back)); } },
      { label: 'Back', action: back },
    ], { back }));
  }
  const askName = () => setScreen(new Prompt('Web account username', cfg.name || '', user => {
    const bad = require('./net/accounts').validUsername(user);
    if (bad) return setScreen(new Message('Username', [bad], askName));
    askPin(user);
  }, back, { title: 'Play on the web with this save', max: 16, spaces: false, hint: 'Your login on mini-poker.up.railway.app/play. New name = new account' }));
  const askPin = user => setScreen(new Prompt(`PIN for ${user}`, '', pin => {
    if (!/^\d{4,8}$/.test(pin)) return setScreen(new Message('PIN', ['PINs are 4 to 8 digits.'], () => askPin(user)));
    go(user, pin, false);
  }, askName, { title: 'Play on the web with this save', max: 8, spaces: false, secret: true, digits: true, hint: 'New account? Pick a PIN you will remember (4-8 digits)' }));
  const go = (user, pin, create, mode = 'upload') => {
    setScreen(new Message('Connecting…', ['Talking to the server…'], back));
    profile.save(); config.save(cfg);
    // linking an existing account doesn't move any files until you pick which save to keep
    cloud.link(user, pin, { create, mode: create ? mode : 'none' }).then(r => {
      if (!r.ok && r.missing) return setScreen(new Menu(`No web account "${user}" yet`, [
        { label: `Create "${user}" with this save`, hint: 'Makes the web account and uploads everything: chips, level, rating, unlocks', action: () => go(user, pin, true, 'upload') },
        { label: 'Try a different name', action: askName },
      ], { back }));
      if (!r.ok) return setScreen(new Message('Could not link', [r.error || 'Unknown error'], back, { color: T.red }));
      if (create) return done(r);
      // the account already existed: ask which save to keep
      setScreen(new Menu(`Linked to ${r.user}. Which save do you want to keep?`, [
        { label: 'Keep THIS computer\'s save', right: `$${fmt(profile.bankroll)} · Lv ${profile.level}`, hint: 'Uploads this save to the web account (the web save is replaced)', action: () => { setScreen(new Message('Uploading…', ['One moment…'], back)); cloud.push({ force: true }).then(done); } },
        { label: 'Keep the WEB save', hint: 'Downloads the web save to this computer (yours is backed up first)', action: () => { setScreen(new Message('Downloading…', ['One moment…'], back)); cloud.pull({ force: true }).then(x => { if (x.ok && x.direction === 'down') exitForReload(); else done(x.ok ? { ok: false, error: 'The web account has no save yet, so yours was kept.' } : x); }); } },
      ], { back }));

    });
  };
  const done = r => setScreen(new Message(r.ok ? 'Linked!' : 'Something went wrong', r.ok ? [
    ['Your save now lives on the web too.', T.green, true],
    `Play in any browser: ${cloud.BASE}/play`,
    `Log in as ${cloud.readLink() ? cloud.readLink().user : ''} with your PIN.`,
    'This computer syncs automatically when you start and quit.',
  ] : [r.error || 'Unknown error'], back, { confetti: r.ok }));
  askName();
}

class Message {
  constructor(title, lines, onClose, opts = {}) { Object.assign(this, { title, lines, onClose, opts }); this.at = Date.now(); }
  draw(cv) {
    backdrop(cv);
    if (this.opts.confetti) confetti(cv, this.at);
    const w = Math.min(cv.w - 4, Math.max(44, ...this.lines.map(l => (typeof l === 'string' ? l : l[0]).length + 6)));
    const { x, y } = centerBox(cv, w, this.lines.length + 5, this.title, this.opts.color || T.gold);
    this.lines.forEach((l, i) => {
      const [text, color, bold] = typeof l === 'string' ? [l, i === 0 ? T.white : [180, 185, 200], i === 0] : l;
      cv.text(x + 3, y + 2 + i, text.slice(0, w - 6), color, BOX_BG, bold);
    });
    cv.center(y + this.lines.length + 3, this.opts.footer || 'press Enter', T.dim, BOX_BG, false, x + w / 2);
  }
  click() { this.key('enter'); }
  key(k) {
    if (Date.now() - this.at < 300) return;
    if (this.opts.keys && this.opts.keys[k]) return this.opts.keys[k]();
    if (k === 'enter' || k === 'escape' || k === 'space' || !this.opts.keys) this.onClose();
  }
}

function confetti(cv, since) {
  const t = (Date.now() - since) / 1000;
  const cols = [T.gold, T.magenta, T.cyan, T.green, T.orange, [255, 255, 255]];
  for (let k = 0; k < 70; k++) {
    const x = (k * 53.17 + Math.sin(t * 2 + k) * 3) % cv.w;
    const y = ((k * 7.31) % cv.h + t * (4 + (k % 5)) * 2) % cv.h;
    cv.set(x, y, '▪▫◆●▲'[k % 5], cols[k % cols.length], null, true);
  }
}

// ───────────────────────────── settings ─────────────────────────────
function cycle(list, cur, d) { const i = Math.max(0, list.indexOf(cur)); return list[(i + d + list.length) % list.length]; }

function settingsRows(ctx = {}) {
  const rows = [];
  const H = label => rows.push({ header: label });
  const opt = (label, get, adj, hint) => rows.push({ label, get, adj, hint });
  H('Profile');
  rows.push({ label: 'Your name', get: () => cfg.name, edit: back => askName(back), hint: 'How you appear at the table' });
  H('Gameplay');
  opt('Game speed (solo)', () => SPEED_LABEL[cfg.speed], d => { cfg.speed = cycle(Object.keys(SPEEDS), cfg.speed, d); }, 'How fast bots act and cards are dealt');
  opt('When I fold', () => FOLD_LABEL[cfg.foldMode], d => { cfg.foldMode = cycle(['watch', 'fast', 'skip'], cfg.foldMode, d); }, 'Watch, fast-forward, or skip the rest of the hand');
  opt('Next hand', () => (cfg.nextHand === 'key' ? 'Press Space to deal' : 'Deal automatically'), () => { cfg.nextHand = cfg.nextHand === 'key' ? 'auto' : 'key'; }, 'Take a breather between hands');
  opt('Win-odds meter', () => (cfg.odds ? 'On' : 'Off'), () => { cfg.odds = !cfg.odds; }, 'Live equity vs. the players still in the hand');
  opt('Online features', () => (cfg.online !== false ? 'On' : 'Off (fully offline)'), () => { cfg.online = cfg.online === false; netDownUntil = 0; }, 'Leaderboard, gifts and cloud save. Off = the game never contacts the internet; everything else plays the same');
  opt('Skill rating at tables', () => (cfg.coachTips !== false ? 'On' : 'Off'), () => { cfg.coachTips = cfg.coachTips === false; }, 'Shows what each decision wins or loses on your skill rating, and why');
  opt('Hand strength hints', () => (cfg.handHints ? 'On' : 'Off'), () => { cfg.handHints = !cfg.handHints; }, 'Show the name of your current hand');
  H('Audio');
  opt('Sound effects', () => (cfg.sound ? 'On' : 'Off'), () => { cfg.sound = !cfg.sound; sound.init(cfg); if (cfg.sound) sound.play('chip'); }, sound.available() ? 'Synthesized chips, cards, chimes' : 'No audio player found on this system');
  opt('Volume', () => `${'▮'.repeat(cfg.volume / 10)}${'▯'.repeat(10 - cfg.volume / 10)} ${cfg.volume}%`, d => { cfg.volume = clamp(cfg.volume + d * 10, 0, 100); sound.init(cfg); sound.play('chip', { minGap: 0 }); });
  opt('Music', () => (cfg.music ? 'On' : 'Off'), () => { cfg.music = !cfg.music; if (cfg.music && !cfg.musicVolume) cfg.musicVolume = 30; sound.init(cfg); }, `${Object.keys(sound.PLAYLIST).length} original songs, from lo-fi to disco to 8-bit`);
  opt('Song', () => SONGS[menuSong()], d => { cfg.song = cycle(Object.keys(SONGS), menuSong(), d); sound.setTrack(cfg.song, true); }, 'Plays in all the menus and keeps going as you move around');
  rows.push({ label: '☁ Web account', get: () => { const l = require('./cloud').readLink(); return l ? `linked: ${l.user}` : 'play on the web ▸'; }, edit: back => webAccountFlow(back), hint: 'Use this same save in your browser at mini-poker.up.railway.app/play' });
  rows.push({ label: '♫ Jukebox', get: () => 'browse all songs ▸', edit: back => setScreen(new JukeboxScreen(back)), hint: 'See the whole playlist and pick what plays' });
  opt('Music volume', () => `${'▮'.repeat(cfg.musicVolume / 10)}${'▯'.repeat(10 - cfg.musicVolume / 10)} ${cfg.musicVolume}%`, d => { cfg.musicVolume = clamp(cfg.musicVolume + d * 10, 0, 100); cfg.music = cfg.musicVolume > 0; sound.init(cfg); });
  opt('Your-turn alert', () => (cfg.turnAlert ? 'On' : 'Off'), () => { cfg.turnAlert = !cfg.turnAlert; if (cfg.turnAlert) sound.play('turn'); });
  rows.push({ label: 'Test sounds', get: () => '♪', edit: () => { ['shuffle', 'deal', 'flop', 'chip', 'bet', 'raise', 'check', 'spin', 'reelstop', 'dice', 'gem', 'rocket', 'cashout', 'win'].forEach((n, i) => setTimeout(() => sound.play(n, { minGap: 0, step: n === 'gem' ? 4 : undefined }), i * 550)); }, hint: 'Plays a little demo' });
  H('Visuals');
  rows.push({ label: 'Table & cards', get: () => 'set by each casino', hint: 'Every casino, tournament and table has its own felt and deck' });
  opt('Animations', () => (cfg.reduceMotion ? 'Off (reduce motion)' : cfg.animations ? 'On' : 'Off'), () => { cfg.animations = !cfg.animations; T.applyAccess(cfg); }, 'Card flips, chip slides, sheen');
  opt('Reduce motion', () => (cfg.reduceMotion ? 'On' : 'Off'), () => { cfg.reduceMotion = !cfg.reduceMotion; T.applyAccess(cfg); }, 'Stops all card and chip animation, pulsing lights and marquees');
  opt('Colorblind colors', () => (cfg.colorblind ? 'On (blue / orange)' : 'Off (green / red)'), () => { cfg.colorblind = !cfg.colorblind; T.applyAccess(cfg); }, 'Wins and losses in blue and orange instead of green and red');
  opt('Mouse clicks', () => (cfg.mouse !== false ? 'On' : 'Off'), () => { cfg.mouse = cfg.mouse === false; screen.setMouse(cfg.mouse); }, 'Click buttons & menus. Hold Option/Shift to select text');
  if (!ctx.inGame) {
    H('Quick Play table');
    opt('Bots at the table', () => String(cfg.bots), d => { cfg.bots = clamp(cfg.bots + d, 1, 5); });
    opt('Starting chips', () => fmt(cfg.startingChips), d => { const v = [500, 1000, 2000, 5000, 10000, 25000]; let i = v.indexOf(cfg.startingChips); if (i < 0) i = 2; cfg.startingChips = v[clamp(i + d, 0, v.length - 1)]; });
    opt('Blinds', () => `${cfg.smallBlind}/${cfg.smallBlind * 2}`, d => { const v = [5, 10, 25, 50, 100]; let i = v.indexOf(cfg.smallBlind); if (i < 0) i = 1; cfg.smallBlind = v[clamp(i + d, 0, v.length - 1)]; });
    H('Online');
    rows.push({ label: 'Server', get: () => (cfg.server || 'default'), edit: back => setScreen(new Prompt('Server address (blank = default)', cfg.server, v => { cfg.server = v; config.save(cfg); back(); }, back, { allowEmpty: true, spaces: false, hint: `default: ${config.DEFAULT_SERVER}` })) });
    H('Danger zone');
    rows.push({ label: 'Reset career progress', get: () => '', edit: back => setScreen(new Prompt('Type RESET to wipe bankroll, stats and achievements', '', v => { if (v === 'RESET') { profile.reset(); toast('Career reset', `Fresh start with $${fmt(START_BANKROLL)}`, T.red); } back(); }, back, { upper: true, spaces: false, title: 'Reset career' })) });
  }
  return rows;
}

class Settings {
  constructor(back, ctx = {}) {
    this.back = back; this.ctx = ctx;
    this.rows = settingsRows(ctx);
    this.sel = this.rows.findIndex(r => !r.header);
  }
  draw(cv) {
    if (this.ctx.underlay) this.ctx.underlay(cv); else backdrop(cv);
    const w = Math.min(cv.w - 2, 64);
    const h = Math.min(cv.h - 2, this.rows.length + 4);
    const { x, y } = centerBox(cv, w, h, 'Settings');
    const visible = h - 4;
    const off = clamp(this.sel - Math.floor(visible / 2), 0, Math.max(0, this.rows.length - visible));
    this.rows.slice(off, off + visible).forEach((r, k) => {
      const i = k + off, yy = y + 2 + k;
      if (r.header) { cv.text(x + 2, yy, r.header.toUpperCase(), T.goldDim, BOX_BG, true); for (let q = x + 3 + r.header.length; q < x + w - 2; q++) cv.set(q, yy, '─', [50, 54, 80], BOX_BG); return; }
      const on = i === this.sel, bg = on ? [40, 46, 84] : BOX_BG;
      cv.fill(x + 2, yy, w - 4, 1, bg);
      cv.text(x + 4, yy, r.label, on ? T.white : T.gray, bg, on);
      screen.addHot(x + 2, yy, w - 4, null, () => { if (this.sel === i) this.key(r.adj ? 'right' : 'enter'); else { this.sel = i; click(); } });
      const v = String(r.get());
      const shown = r.adj ? `◀ ${v} ▶` : v.length > 28 ? v.slice(0, 27) + '…' : v;
      cv.text(x + w - 3 - shown.length, yy, shown, T.gold, bg, true);
    });
    const r = this.rows[this.sel];
    if (r && r.hint) cv.center(Math.min(cv.h - 2, y + h), ` ${r.hint} `, T.gray, BOX_BG);
    cv.center(cv.h - 1, '↑↓ choose · ←→ change · Enter edit · Esc save & back', T.dim);
  }
  move(d) { let i = this.sel; do { i = (i + d + this.rows.length) % this.rows.length; } while (this.rows[i].header); this.sel = i; click(); }
  key(k) {
    const r = this.rows[this.sel];
    if (k === 'up') this.move(-1);
    else if (k === 'down' || k === 'tab') this.move(1);
    else if ((k === 'left' || k === 'right') && r.adj) { r.adj(k === 'left' ? -1 : 1); click(); config.save(cfg); }
    else if (k === 'enter' || k === 'space') { if (r.edit) r.edit(() => setScreen(this)); else if (r.adj) { r.adj(1); click(); config.save(cfg); } }
    else if (k === 'escape' || k === 'q') { config.save(cfg); this.back(); }
  }
}

// ───────────────────────────── hand history ─────────────────────────────
const { recordHand, handLines, writeExport, pushHand } = HH;

// Replays one of this session's hands. Left/right step through earlier and later hands.
class ReplayScreen {
  constructor(idx, back) { this.idx = idx; this.back = back; this.top = 0; }
  get rec() { return sessionHands[this.idx]; }
  draw(cv) {
    backdrop(cv);
    const rec = this.rec;
    const w = Math.min(cv.w - 4, 72), h = Math.min(cv.h - 2, 26);
    const { x, y } = centerBox(cv, w, h, 'Replay');
    const lines = handLines(rec).slice(0, 400);
    const visible = h - 4;
    this.top = clamp(this.top, 0, Math.max(0, lines.length - visible));
    lines.slice(this.top, this.top + visible).forEach((l, k) => {
      const head = l.startsWith('Hand #') || l.startsWith('Board:');
      const color = l.startsWith('Hand #') ? T.gold : head ? T.cyan : l.includes(' won $') ? T.green : [185, 190, 205];
      cv.text(x + 2, y + 2 + k, l.slice(0, w - 4), color, BOX_BG, l.startsWith('Hand #'));
    });
    const pos = `hand ${this.idx + 1} of ${sessionHands.length}`;
    cv.center(y + h - 1, ` ${pos} · ←→ other hands · ↑↓ scroll · Esc close `, T.dim, BOX_BG, false, x + w / 2);
  }
  key(k) {
    if (k === 'escape' || k === 'q' || k === 'enter') return this.back();
    if (k === 'left' && this.idx > 0) { this.idx--; this.top = 0; click(); }
    else if (k === 'right' && this.idx < sessionHands.length - 1) { this.idx++; this.top = 0; click(); }
    else if (k === 'up') this.top--;
    else if (k === 'down') this.top++;
  }
}

function openReplay(idx) {
  if (idx < 0 || !sessionHands.length) { toast('No hand yet', 'Play a hand first, then replay it here.', T.gray); return; }
  const back = current;
  setScreen(new ReplayScreen(idx, () => setScreen(back)));
}

function exportHistory(back) {
  const done = (lines, title) => setScreen(new Message(title, lines, () => setScreen(back)));
  if (!sessionHands.length) return done(['No hands to export yet.', '', 'Play a hand first.'], 'Hand history');
  try {
    const file = writeExport(sessionHands, path.join(config.DIR, 'hands'));
    done(['Saved your hand history:', '', file, '', `${sessionHands.length} hand${sessionHands.length === 1 ? '' : 's'} from this session`], 'Hand history saved');
  } catch (e) {
    done(['Couldn\'t write the file.', '', String(e.message || e)], 'Hand history');
  }
}

// ───────────────────────────── stats & achievements ─────────────────────────────
class StatsScreen {
  constructor(back) { this.back = back; this.tab = 0; this.scroll = 0; }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 2, 76), h = Math.min(cv.h - 2, 26);
    const { x, y } = centerBox(cv, w, h, 'Profile');
    const tabs = ['Stats', `Achievements ${profile.unlockedCount()}/${ACHIEVEMENTS.length}`];
    let tx = x + 3;
    tabs.forEach((t, i) => { const tw = cv.text(tx, y + 1, ` ${t} `, i === this.tab ? [10, 10, 10] : T.gray, i === this.tab ? T.gold : BOX_BG, true); screen.addHot(tx, y + 1, tw, null, () => { this.tab = i; this.scroll = 0; click(); }); tx += tw + 2; });
    this.ntabs = tabs.length;
    const s = profile.stats;
    if (this.tab === 0) {
      const lp = profile.levelProgress();
      cv.text(x + 3, y + 3, cfg.name || 'Player', T.cyan, BOX_BG, true);
      cv.text(x + 4 + (cfg.name || 'Player').length, y + 3, `Level ${lp.level} · ${profile.title} · ◆ ${profile.rank.name}${profile.prestige ? ` · ✦ Prestige ${profile.prestige}` : ''}`, T.gold, BOX_BG, true);
      bar(cv, x + 3, y + 4, Math.min(30, w - 30), lp.frac, T.orange, T.gold);
      cv.text(x + 4 + Math.min(30, w - 30), y + 4, `${fmt(profile.xp)} XP · ${fmt(lp.toNext)} to next`, T.gray, BOX_BG);
      const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
      const hrs = s.playMs / 3600000;
      const L = [
        ['Bankroll', '$' + fmt(profile.bankroll), T.gold], ['Peak bankroll', '$' + fmt(s.maxBankroll), T.gold],
        ['Net winnings', (s.netWon >= 0 ? '+' : '') + fmt(s.netWon), s.netWon >= 0 ? T.green : T.red], ['Hands played', fmt(s.hands)],
        ['Pots won', `${fmt(s.handsWon)} (${pct(s.handsWon, s.hands)})`], ['Showdowns won', `${fmt(s.showdownsWon)}/${fmt(s.showdowns)} (${pct(s.showdownsWon, s.showdowns)})`],
        ['All-ins won', `${fmt(s.allInsWon)}/${fmt(s.allIns)}`], ['Biggest pot', fmt(s.biggestPot)],
        ['Best hand', s.bestHand || '-'], ['Knockouts', fmt(s.knockouts)],
        ['Sit & Gos', `${s.sngPlayed} played · ${s.sngWins} won · ${s.sngCashes} cashed`], ['Online hands', fmt(s.onlineHands)],
        ['Blackjack hands', `${fmt(s.bjHands || 0)} · ${fmt(s.bjNaturals || 0)} naturals`], ['Blackjack net', ((s.bjNet || 0) >= 0 ? '+' : '') + fmt(s.bjNet || 0), (s.bjNet || 0) >= 0 ? T.green : T.red],
        ['Time at the tables', hrs >= 1 ? `${hrs.toFixed(1)} h` : `${Math.round(s.playMs / 60000)} min`], ['Sessions', fmt(s.sessions)],
      ];
      const colW = Math.floor((w - 6) / 2);
      L.forEach(([k, v, c], i) => {
        const cx = x + 3 + (i % 2) * colW, cy = y + 6 + Math.floor(i / 2) * (h >= 26 ? 2 : 1);
        if (cy >= y + h - 1) return;
        cv.text(cx, cy, k, T.gray, BOX_BG);
        cv.text(cx, cy + 1 > y + h - 2 ? cy : cy, '', null);
        const vs = String(v).slice(0, colW - k.length - 3);
        cv.text(cx + colW - 2 - vs.length, cy, vs, c || T.white, BOX_BG, true);
      });
    } else {
      const visible = h - 5;
      // unlocked first, then the ones you're closest to, then the rest
      const list = ACHIEVEMENTS.map(a => { const p = profile.progressOf(a.id); return { ...a, at: profile.achievements[a.id], prog: p, f: p ? p[0] / p[1] : 0 }; });
      list.sort((a, b) => (b.at ? 1 : 0) - (a.at ? 1 : 0) || (a.at ? 0 : b.f - a.f));
      this.scroll = clamp(this.scroll, 0, Math.max(0, list.length - visible));
      list.slice(this.scroll, this.scroll + visible).forEach((a, k) => {
        const yy = y + 3 + k, got = !!a.at;
        const secret = a.hidden && !got;
        cv.text(x + 3, yy, got ? '★' : secret ? '?' : '☆', got ? T.gold : secret ? T.purple : T.dim, BOX_BG, true);
        cv.text(x + 5, yy, secret ? 'Hidden achievement' : a.name, got ? T.white : secret ? [150, 120, 200] : T.gray, BOX_BG, got);
        const showProg = !got && !secret && a.prog && w >= 60;
        const dw = w - 38 - (showProg ? 15 : 0), desc = secret ? 'Keep playing to discover it…' : a.desc;
        cv.text(x + 25, yy, desc.length > dw ? desc.slice(0, dw - 1) + '…' : desc, got ? [190, 195, 210] : T.dim, BOX_BG);
        if (showProg) { // tiny progress bar + count, e.g. ▰▰▰▱▱ 312/500
          const [cur, goal] = a.prog, px = x + w - 27, n = Math.round(a.f * 5);
          for (let i = 0; i < 5; i++) cv.set(px + i, yy, i < n ? '▰' : '▱', i < n ? (a.f >= 0.75 ? T.green : T.cyan) : [70, 74, 96], BOX_BG);
          const short = v => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? Math.floor(v / 1e3) + 'k' : String(v));
          cv.text(px + 6, yy, `${short(cur)}/${short(goal)}`.slice(0, 10), a.f >= 0.75 ? T.green : T.gray, BOX_BG);
        }
        cv.text(x + w - 10, yy, `+${a.xp} XP`.padStart(8), got ? T.goldDim : T.dim, BOX_BG);
      });
      if (list.length > visible) cv.text(x + w - 14, y + h - 2, `↑↓ ${this.scroll + 1}-${Math.min(list.length, this.scroll + visible)}/${list.length}`, T.dim, BOX_BG);
    }
    cv.center(cv.h - 1, '←→ switch tab · ↑↓ scroll · Esc back', T.dim);
  }
  key(k) {
    const n = this.ntabs || 2;
    if (k === 'right' || k === 'tab') { this.tab = (this.tab + 1) % n; this.scroll = 0; click(); }
    else if (k === 'left') { this.tab = (this.tab + n - 1) % n; this.scroll = 0; click(); }
    else if (k === 'up') this.scroll--;
    else if (k === 'down') this.scroll++;
    else if (k === 'escape' || k === 'q' || k === 'enter') this.back();
  }
}

// ───────────────────────────── unlockables (felts & card backs) ─────────────────────────────
class LockerScreen {
  constructor(back) { this.back = back; this.tab = 0; this.sel = 0; this.scroll = 0; }
  kind() { return ['felt', 'back', 'chip'][this.tab]; }
  items() {
    const k = this.kind(), table = k === 'felt' ? T.FELTS : T.BACKS;
    if (k === 'chip') return [{ key: '', label: 'Classic Casino', owned: true, req: 'The normal chip colours' }]
      .concat(CHIP_SETS.map(c => ({ key: c.key, label: T.CHIPSETS[c.key].label, owned: profile.hasChipSet(c), req: profile.chipSetReq(c) })));
    return [{ key: '', label: 'Venue default', owned: true, req: "Each table's own look" }]
      .concat(UNLOCKS.filter(u => u.kind === k && table[u.key]).map(u => ({ key: u.key, label: table[u.key].label, owned: profile.hasUnlock(u), req: profile.unlockReq(u) })));
  }
  equipped() { const k = this.kind(); return (k === 'felt' ? cfg.myFelt : k === 'chip' ? cfg.myChips : cfg.myBack) || ''; }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 2, 76), h = Math.min(cv.h - 2, 24);
    const { x, y } = centerBox(cv, w, h, 'Unlockables');
    const owned = k => UNLOCKS.filter(u => u.kind === k && profile.hasUnlock(u)).length, total = k => UNLOCKS.filter(u => u.kind === k).length;
    let tx = x + 3;
    [`Felts ${owned('felt')}/${total('felt')}`, `Card backs ${owned('back')}/${total('back')}`, `Chips ${profile.ownedChipSets().length}/${CHIP_SETS.length}`].forEach((t, i) => {
      const tw = cv.text(tx, y + 1, ` ${t} `, i === this.tab ? [10, 10, 10] : T.gray, i === this.tab ? T.gold : BOX_BG, true);
      screen.addHot(tx, y + 1, tw, null, () => { this.tab = i; this.sel = 0; click(); }); tx += tw + 2;
    });
    const items = this.items(), listW = Math.min(38, w - 30), visible = h - 5;
    this.sel = clamp(this.sel, 0, items.length - 1);
    this.scroll = clamp(this.scroll, this.sel - visible + 1, this.sel);
    this.scroll = clamp(this.scroll, 0, Math.max(0, items.length - visible));
    const eq = this.equipped();
    items.slice(this.scroll, this.scroll + visible).forEach((it, k) => {
      const i = k + this.scroll, yy = y + 3 + k, on = i === this.sel, bg = on ? [40, 46, 84] : BOX_BG;
      cv.fill(x + 2, yy, listW, 1, bg);
      const isEq = it.key === eq;
      cv.text(x + 3, yy, isEq ? '●' : it.owned ? '○' : '×', isEq ? T.green : it.owned ? T.gold : T.dim, bg, true);
      cv.text(x + 5, yy, it.label, it.owned ? (on ? T.white : [200, 204, 218]) : T.dim, bg, on && it.owned);
      if (isEq) cv.text(x + 2 + listW - 9, yy, 'EQUIPPED', T.green, bg, true);
      else if (!it.owned) cv.text(x + 2 + listW - 7, yy, 'LOCKED', [110, 90, 140], bg);
      screen.addHot(x + 2, yy, listW, null, () => { if (this.sel === i) this.key('enter'); else { this.sel = i; click(); } });
    });
    // preview
    const it = items[this.sel], px = x + listW + 4, pw = w - listW - 6, py = y + 3, ph = h - 6;
    const key = it.key || ({ felt: 'emerald', back: 'crimson', chip: 'classic' })[this.kind()];
    drawCosmetic(cv, this.kind(), key, px, py, pw, ph - 3);
    cv.center(py + ph - 2, it.label, it.owned ? T.gold : T.gray, BOX_BG, true, px + pw / 2);
    cv.center(py + ph - 1, it.owned ? (it.key === eq ? 'Equipped' : 'Enter to equip') : `Unlock: ${it.req}`, it.owned ? T.green : [170, 150, 210], BOX_BG, false, px + pw / 2);
    cv.center(cv.h - 1, '←→ felts / card backs / chips · ↑↓ choose · Enter equip · Esc back', T.dim);
  }
  key(k) {
    const items = this.items();
    if (k === 'right' || k === 'left' || k === 'tab') { this.tab = (this.tab + (k === 'left' ? 2 : 1)) % 3; this.sel = 0; this.scroll = 0; click(); }
    else if (k === 'up') { this.sel = (this.sel + items.length - 1) % items.length; click(); }
    else if (k === 'down') { this.sel = (this.sel + 1) % items.length; click(); }
    else if (k === 'enter' || k === 'space') {
      const it = items[this.sel];
      if (!it.owned) { sound.play('error'); toast('Locked', it.req, T.gray); return; }
      const kd = this.kind();
      if (kd === 'felt') cfg.myFelt = it.key; else if (kd === 'chip') cfg.myChips = it.key; else cfg.myBack = it.key;
      config.save(cfg); T.useVenue('menu', cfg); applyChipSet(); select();
      if (it.key) profile.unlock('style');
    } else if (k === 'escape' || k === 'q') this.back();
  }
}
// New felts/backs earned since last time → a toast, so players know to go and try them.
// your equipped chip set recolours every ● chip you see (only if you still own it)
function applyChipSet() { T.chipSkin = cfg.myChips && profile && profile.hasChipSet(cfg.myChips) && T.CHIPSETS[cfg.myChips] ? T.CHIPSETS[cfg.myChips].colors : null; }
const cosmeticLabel = (kind, key) => (kind === 'felt' ? T.FELTS : kind === 'chip' ? T.CHIPSETS : T.BACKS)[key].label;
const KIND_NAME = { felt: 'felt', back: 'card back', chip: 'chip set' };
function checkNewUnlocks() {
  const now = profile.ownedUnlocks().concat(profile.ownedChipSets().map(k => 'chip:' + k)), seen = new Set(cfg.seenUnlocks || []);
  const fresh = now.filter(id => !seen.has(id));
  if (!fresh.length) return;
  cfg.seenUnlocks = now; config.save(cfg);
  const [kind, key] = fresh[0].split(':');
  const label = cosmeticLabel(kind, key);
  if (T.animations === false) { sound.play('unlock', { minGap: 0 }); toast('NEW UNLOCKABLE!', `${label} ${KIND_NAME[kind]}${fresh.length > 1 ? ` +${fresh.length - 1} more` : ''} · Profile → Unlockables`, T.purple); return; }
  showFx({ type: 'unlock', kind, key, label, more: fresh.length - 1 });
}

// ───────────────────────────── lucky wheel & super wheel ─────────────────────────────
// kind 'super' is the super wheel: same odds, ten times the prizes, spun with super spins.
class LuckyWheelScreen {
  constructor(back, kind) { this.back = back; this.kind = kind === 'super' ? 'super' : 'lucky'; this.live = true; this.spin = null; this.result = null; }
  get prizes() { return this.kind === 'super' ? SUPER_PRIZES : LUCKY_PRIZES; }
  ready() { return profile.spinReady(this.kind); }
  start() {
    if (this.spin) return;
    if (this.result != null) this.result = null; // spin again with a banked spin
    const i = profile.takeSpin(this.kind);
    if (i == null) { sound.play('error'); return; }
    const N = LUCKY_PRIZES.length;
    this.spin = { t0: Date.now(), dur: 4200, from: this.pos || 0, to: Math.floor((this.pos || 0) / N) * N + N * 4 + i, i };
    sound.play('whoosh');
  }
  posNow() {
    if (!this.spin) return this.pos || 0;
    const f = Math.min(1, (Date.now() - this.spin.t0) / this.spin.dur), e = 1 - Math.pow(1 - f, 3.2);
    const p = this.spin.from + (this.spin.to - this.spin.from) * e;
    if (Math.floor(p) !== Math.floor(this.lastP || 0)) sound.play('tick', { gain: 0.6, minGap: 25 });
    this.lastP = p;
    if (f >= 1) {
      this.pos = this.spin.to; const i = this.spin.i; this.spin = null;
      const top = i === LUCKY_PRIZES.length - 1;
      this.result = profile.awardSpin(i, this.kind); this.doneAt = Date.now();
      sound.play(top ? 'jackpot' : i === 5 || i === 8 ? 'bigwin' : 'cashout', { minGap: 0 });
      toast(top ? 'JACKPOT!' : this.result.unlock ? 'NEW COSMETIC!' : this.kind === 'super' ? 'SUPER WHEEL' : 'LUCKY WHEEL', `You won ${prizeText(this.result)}`, top || this.result.unlock ? T.purple : T.green);
      if (this.result.unlock) sound.play('achievement', { minGap: 0 });
      return this.pos;
    }
    return p;
  }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 2, 72), h = Math.min(cv.h - 2, 17);
    const sup = this.kind === 'super', PR = this.prizes;
    const { x, y } = centerBox(cv, w, h, sup ? '★ Super Wheel ★' : 'Lucky Wheel');
    const N = PR.length, tw = 11, p = this.posNow(), cx = x + Math.floor(w / 2), ry = y + 5;
    const n = Math.ceil(w / tw / 2) + 1, now = Date.now();
    for (let k = -n; k <= n; k++) {
      const idx = Math.floor(p) + k, off = (idx - p) * tw, tx = Math.round(cx + off - tw / 2 + tw / 2);
      const slot = ((idx % N) + N) % N, prize = PR[slot], top = slot === N - 1;
      const item = WHEEL_ITEMS[this.kind][slot];
      const base = top ? [120, 40, 170] : item ? [20, 130, 150] : prize >= PR[5] ? [170, 120, 20] : (((idx % 2) + 2) % 2 ? (sup ? [110, 30, 60] : [24, 90, 60]) : (sup ? [70, 30, 120] : [20, 60, 110]));
      const dist = Math.abs(off) / (w / 2), bg = shade(base, 1 - Math.min(0.7, dist * 0.8));
      for (let j = 0; j < 5; j++) for (let i = 1; i < tw; i++) { const X = tx - Math.floor(tw / 2) + i; if (X > x + 1 && X < x + w - 1) cv.set(X, ry + j, ' ', null, j === 0 || j === 4 ? shade(bg, 0.7) : bg); }
      const label = top ? `★${prize / 1000}K★` : item ? item.label : '$' + (prize >= 1000 ? prize / 1000 + 'K' : prize);
      const lx = tx - Math.floor(label.length / 2);
      if (lx > x + 1 && lx + label.length < x + w - 1) cv.text(lx, ry + 2, label, top ? [255, 225, 120] : T.white, bg, true);
    }
    // pointer
    const glow = this.result != null ? mix(T.gold, [255, 255, 255], (T.still ? 0.5 : (Math.sin(now / 120) + 1) / 2)) : T.gold;
    cv.text(cx, ry - 1, '▼', glow, BOX_BG, true); cv.text(cx, ry + 5, '▲', glow, BOX_BG, true);
    if (this.result != null) {
      cv.center(ry + 7, ` YOU WON ${this.result.chips && !this.result.dupe ? '$' + fmt(this.result.chips) : prizeText(this.result).split('!')[0].toUpperCase()}! `, [10, 10, 10], T.gold, true, cx);
      for (let k = 0; k < 14 && T.animations && now - this.doneAt < 3000; k++) cv.set(x + 2 + ((k * 23 + Math.floor(now / 90)) % (w - 4)), y + 2 + ((k * 7 + Math.floor(now / 140)) % (h - 4)), '✦✧*·'[k % 4], [[255, 220, 100], [120, 220, 255], [255, 120, 200]][k % 3], null);
      if (this.ready()) cv.center(ry + 9, ' SPACE to spin again ', [10, 10, 10], T.green, true, cx);
    } else if (this.spin) cv.center(ry + 7, 'Spinning…', T.gray, BOX_BG, false, cx);
    else if (this.ready()) {
      cv.center(ry + 7, ' Press SPACE to spin! ', [10, 10, 10], T.green, true, cx);
      screen.addHot(x, ry, w, null, () => this.start());
    } else if (sup) {
      cv.center(ry + 7, `No super spins yet · you get one every ${SUPER_EVERY} levels`, T.gray, BOX_BG, false, cx);
    } else {
      const ms = profile.msToMidnight();
      cv.center(ry + 7, `Come back in ${Math.floor(ms / 3600000)}h ${Math.floor(ms / 60000) % 60}m for your free daily spin, or level up for another`, T.gray, BOX_BG, false, cx);
    }
    const left = profile.spinsLeft(this.kind);
    cv.center(y + 2, sup ? `Super spins: ${left} · chips, spins, XP, a ★ felt · 2% ★$${fmt(PR[N - 1])}★`
      : `Spins: ${left} · chips, spins, XP, a ✦ card back · 2% ★$${fmt(PR[N - 1])}★`, T.dim, BOX_BG, false, cx);
    cv.center(cv.h - 1, 'Space spin · Esc back', T.dim);
  }
  key(k) {
    if (k === 'space' || k === 'enter') { if (this.spin) return; if (this.ready()) this.start(); else { this.live = false; this.back(); } }
    else if ((k === 'escape' || k === 'q') && !this.spin) { this.live = false; this.back(); }
  }
}

// Mega wheel: three reels like a slot machine. Every reel pays at least $50,000; three of a kind doubles it.
const megaLabel = i => '$' + MEGA_REEL[i] / 1000 + 'K';
class MegaWheelScreen {
  constructor(back) { this.back = back; this.live = true; this.spin = null; this.result = null; this.shown = [0, 2, 4]; }
  start() {
    if (this.spin) return;
    const reels = profile.takeMega();
    if (!reels) { sound.play('error'); return; }
    this.result = null; this.spin = { t0: Date.now(), reels, stops: [1500, 2300, 3100] };
    sound.play('whoosh');
  }
  reelNow(r) { // what reel r shows right now
    const sp = this.spin; if (!sp) return { i: this.shown[r], moving: false };
    const t = Date.now() - sp.t0;
    if (t >= sp.stops[r]) return { i: sp.reels[r], moving: false };
    return { i: Math.floor(t / 70 + r * 2) % MEGA_REEL.length, moving: true };
  }
  tick() {
    const sp = this.spin; if (!sp) return;
    const t = Date.now() - sp.t0;
    sp.stops.forEach((st, r) => { if (t >= st && !(sp.done || [])[r]) { (sp.done = sp.done || [])[r] = true; sound.play('reelstop', { minGap: 0 }); } });
    if (t >= sp.stops[2] + 300) {
      this.shown = sp.reels; this.spin = null;
      this.result = profile.awardMega(this.shown);
      sound.play(this.result.triple ? 'jackpot' : 'bigwin', { minGap: 0 });
      toast(this.result.triple ? 'MEGA TRIPLE!' : 'MEGA WHEEL', `+$${fmt(this.result.chips)} added to your bankroll${this.result.triple ? ' (three of a kind: doubled!)' : ''}`, this.result.triple ? T.purple : T.gold);
    }
  }
  draw(cv) {
    this.tick();
    backdrop(cv);
    const w = Math.min(cv.w - 2, 64), h = Math.min(cv.h - 2, 15);
    const { x, y } = centerBox(cv, w, h, '◆ Mega Wheel ◆');
    const cx = x + Math.floor(w / 2), now = Date.now(), rw = 14, gap = 3, ry = y + 4;
    cv.center(y + 2, `Mega spins: ${profile.megaSpins} · each reel $50K–$500K · 3 of a kind x2`, T.dim, BOX_BG, false, cx);
    for (let r = 0; r < 3; r++) {
      const { i, moving } = this.reelNow(r), rx = cx - Math.floor((rw * 3 + gap * 2) / 2) + r * (rw + gap);
      const top = i === MEGA_REEL.length - 1, base = top ? [120, 40, 170] : i >= 3 ? [170, 120, 20] : [30, 70, 140];
      const bg = moving ? shade(base, 0.55 + 0.25 * Math.sin(now / 60 + r)) : base;
      cv.box(rx, ry, rw, 5, this.result && this.result.triple ? T.purple : T.gold, bg);
      for (let j = 1; j < 4; j++) for (let k = 1; k < rw - 1; k++) cv.set(rx + k, ry + j, ' ', null, bg);
      const label = moving ? megaLabel((i + 1) % MEGA_REEL.length) : megaLabel(i);
      cv.center(ry + 2, top && !moving ? `★${label}★` : label, top ? [255, 225, 120] : T.white, bg, true, rx + Math.floor(rw / 2));
    }
    if (this.result) cv.center(ry + 7, ` YOU WON $${fmt(this.result.chips)}!${this.result.triple ? ' THREE OF A KIND!' : ''} `, [10, 10, 10], T.gold, true, cx);
    else if (!this.spin) cv.center(ry + 7, profile.megaSpins > 0 ? 'Press SPACE to spin!' : `No mega spins: you get one every ${MEGA_EVERY} levels`, profile.megaSpins > 0 ? T.white : T.gray, BOX_BG, true, cx);
    if (this.result && profile.megaSpins > 0) cv.center(ry + 9, 'SPACE to spin again', T.dim, BOX_BG, false, cx);
    cv.center(cv.h - 1, 'Space spin · Esc back', T.dim);
  }
  key(k) {
    if (k === 'space' || k === 'enter') { if (this.spin) return; if (profile.megaSpins > 0) this.start(); else { this.live = false; this.back(); } }
    else if ((k === 'escape' || k === 'q') && !this.spin) { this.live = false; this.back(); }
  }
}

function drawRankings(cv) {
  const C = s => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[s[0]] || +s[0], s: 'shdc'.indexOf(s[1]) });
  const rows = [
    ['Royal Flush', 'As Ks Qs Js Ts'], ['Straight Flush', '9h 8h 7h 6h 5h'], ['Four of a Kind', 'Qs Qh Qd Qc 4s'],
    ['Full House', 'Kh Kd Ks 7c 7d'], ['Flush', 'Ad Jd 8d 5d 2d'], ['Straight', 'Ts 9h 8d 7c 6s'],
    ['Three of a Kind', '8s 8h 8d Kc 3s'], ['Two Pair', 'Jh Jc 4s 4d Ah'], ['Pair', 'Ts Td 9c 5h 2s'], ['High Card', 'Ah Jd 8c 6s 3h'],
  ];
  const w = 46, h = rows.length + 4;
  const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(cv.h / 2 - h / 2));
  cv.box(x, y, w, h, T.gold, BOX_BG);
  cv.center(y, ' HAND RANKINGS · best to worst ', T.gold, BOX_BG, true, x + w / 2);
  rows.forEach(([name, cards], i) => {
    cv.text(x + 2, y + 2 + i, `${String(i + 1).padStart(2)}. ${name}`, i < 3 ? T.gold : T.white, BOX_BG, i < 3);
    cards.split(' ').map(C).forEach((c, k) => drawCard(cv, x + 25 + k * 4, y + 2 + i, c, 'sm'));
  });
  cv.center(y + h - 1, ' ? / Esc close ', T.dim, BOX_BG, false, x + w / 2);
}

// Scores go to the shared server so everyone shows up on the leaderboards.
let lastSubmit = 0;
let sponsorInfo = null;
function fetchSponsor() {
  if (typeof fetch !== 'function') return;
  bgFetch(httpBase() + '/api/sponsor', { signal: AbortSignal.timeout(4000) }).then(r => r.json()).then(d => { if (d && d.sponsor && d.sponsor.name) sponsorInfo = { name: String(d.sponsor.name).replace(/[^\w .,'&!+\-]/g, '').slice(0, 30), tagline: String(d.sponsor.tagline || '').replace(/[^\w .,'&!+\-]/g, '').slice(0, 50) }; }).catch(() => {});
}
// only the real game server's gifts are trusted, not a server someone points their game at
function officialServer() { try { return new URL(httpBase()).hostname === 'mini-poker.up.railway.app'; } catch (e) { return false; } }
// Background network calls go through here. Offline (or with "Online features" off)
// they return at once instead of waiting on timeouts, and one failure pauses the
// rest for 5 minutes so a bad connection never slows the game down.
let netDownUntil = 0;
function bgFetch(url, opts = {}) {
  if (cfg && cfg.online === false) return Promise.reject(new Error('offline mode'));
  if (Date.now() < netDownUntil) return Promise.reject(new Error('offline'));
  return fetch(url, opts).catch(e => {
    if (!/abort/i.test(String(e && e.name)) || /timeout/i.test(String(e && e.name))) netDownUntil = Date.now() + 5 * 60000;
    throw e;
  });
}
function httpBase() { return config.serverUrl(cfg, cliServer).replace(/^ws/, 'http'); }
// SSH players are read from disk by the server and are keyed by their account folder.
function myId() {
  if (process.env.HOLDEM_REMOTE) return 'ssh-' + require('path').basename(os.homedir());
  if (!cfg.clientId) { cfg.clientId = require('crypto').randomBytes(8).toString('hex'); config.save(cfg); }
  return cfg.clientId;
}
let myRank = null; // { rank, players } on the Richest board, from the last server reply
function submitScore(force) {
  if (typeof fetch !== 'function') return;
  if (!force && Date.now() - lastSubmit < 60000) return;
  lastSubmit = Date.now();
  if (process.env.HOLDEM_REMOTE) { refreshRank(); return; }
  const s = profile.stats;
  const body = { id: myId(), name: cfg.name || 'Player', bankroll: profile.bankroll + profile.inPlay, net: require('./net/leaderboard').netOf(s), level: profile.level, xp: profile.xp, prestige: profile.prestige, biggestPot: s.biggestPot, sngWins: s.sngWins, slotBiggest: s.slotBiggest || 0, casinoBig: Math.max(s.casinoBiggest || 0, s.bjBiggestWin || 0, s.slotBiggest || 0), hands: (s.hands || 0) + (s.bjHands || 0), rating: academy ? academy.publicRating() : 0, prov: academy ? academy.provisional : false, style: academy ? ((st => (st.hands >= 20 ? st.label.replace(/^Tight-Aggressive.*/, 'TAG').replace(/^Loose-Aggressive.*/, 'LAG') : ''))(academy.style())) : '', streak: academy ? academy.liveStreak() : 0, unlocks: profile.ownedUnlocks().filter(u => !/^(felt|back):(diamond|aurora|noir|royale|vip|holo|midnightstar|emberdeck)$/.test(u)) };
  bgFetch(httpBase() + '/score', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(4000) })
    .then(() => { setTimeout(refreshRank, 300); fetchGifts(); }).catch(() => {});
}
function fetchBoard() {
  return bgFetch(httpBase() + '/leaderboard?id=' + encodeURIComponent(myId()), { signal: AbortSignal.timeout(5000) }).then(r => r.json()).then(d => {
    if (d && d.crews) { const mine = d.myCrew && d.myCrew.crew; profile.setCrew(d.myTag || '', mine ? mine.members : 1); claimCrewBonus(); }
    if (d && d.me && d.me.bankroll) myRank = { rank: d.me.bankroll.rank, players: d.players, ahead: d.me.bankroll.ahead || null, mine: d.me.bankroll.row ? d.me.bankroll.row.bankroll : 0 };
    return d;
  });
}
function claimCrewBonus() {
  const r = profile.claimCrewDaily();
  if (r) toast(`CREW BONUS [${profile.crew.tag}]`, `+${r.spins} lucky spin · +${r.superSpins} super spin · come back tomorrow for more`, T.cyan);
}
const crewPerks = () => (profile.crew ? `Perks: +${Math.round(profile.crewXp() * 100)}% XP${profile.crew.members >= CREW_DAILY.minMembers ? ' · daily lucky + super spin' : ' · daily spins at 2+ members'}` : 'Crew perks: up to +10% XP and a daily lucky + super spin');
function refreshRank() { fetchBoard().catch(() => {}); }
// gifts the house sent through the server (SSH players get theirs in gifts.json instead)
function fetchGifts() {
  if (typeof fetch !== 'function' || process.env.HOLDEM_REMOTE) return;
  bgFetch(httpBase() + '/gifts?id=' + encodeURIComponent(myId()), { signal: AbortSignal.timeout(5000) })
    .then(r => r.json()).then(list => { if (Array.isArray(list) && list.length && officialServer()) profile.claimGifts(list, { trusted: true }); }).catch(() => {});
}

const money = v => (v < 0 ? '-$' : '$') + fmt(Math.abs(v || 0));
const LB_TABS = [['bankroll', 'Richest', r => '$' + fmt(r.bankroll)], ['net', 'Net won', r => (r.net > 0 ? '+' : '') + money(r.net)], ['level', 'Level', r => (r.rank ? r.rank.split(' ')[0] + ' · ' : '') + (r.prestige ? `✦${r.prestige} ` : '') + `Lv ${r.level}`], ['biggestPot', 'Top pot', r => '$' + fmt(r.biggestPot)], ['sngWins', 'Tourneys', r => String(r.sngWins)], ['casinoBig', 'Casino', r => '$' + fmt(r.casinoBig != null ? r.casinoBig : r.slotBiggest)], ['rating', 'Skill', r => `${r.rating}${r.prov ? '?' : ''} ${r.prov ? require('./academy').ratingTitle(r.rating) : require('./academy').division(r.rating).name}${r.style ? ' · ' + r.style : ''}`], ['crews', 'Crews', g => '$' + fmt(g.bankroll)]];
const tagRgb = hex => (/^#[0-9a-f]{6}$/i.test(hex || '') ? hex : '#ffcc5c').match(/[0-9a-f]{2}/gi).map(h => parseInt(h, 16));
const CREW_HINT = 'Get a crew tag on your player card at mini-poker.up.railway.app';
class LeaderboardScreen {
  constructor(back) {
    this.back = back; this.tab = 0; this.data = null; this.err = null; this.scroll = 0;
    submitScore(true);
    this.load = () => fetchBoard().then(d => { this.data = d; this.err = null; this.at = Date.now(); }).catch(() => { if (!this.data) this.err = "Couldn't reach the leaderboard (offline?)"; });
    if (typeof fetch === 'function') setTimeout(this.load, 400);
    else this.err = 'Leaderboards need a newer Node.js';
  }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 2, 78), h = Math.min(cv.h - 2, 24);
    const { x, y } = centerBox(cv, w, h, this.crewOnly && this.data && this.data.myTag && LB_TABS[this.tab][0] !== 'crews' ? `Leaderboards · ${this.data.myTag} only` : 'Leaderboards');
    let tx = x + 2;
    LB_TABS.forEach(([, label], i) => { const tw = cv.text(tx, y + 1, ` ${label} `, i === this.tab ? [10, 10, 10] : T.gray, i === this.tab ? T.gold : BOX_BG, true); screen.addHot(tx, y + 1, tw, null, () => { this.tab = i; this.scroll = 0; click(); }); tx += tw + 1; });
    if (!this.data) { cv.center(y + h / 2, this.err || 'Loading…', this.err ? T.red : T.gray, BOX_BG, false, x + w / 2); return; }
    const [key, , val] = LB_TABS[this.tab];
    if (key === 'crews') return this.drawCrews(cv, x, y, w, h, val);
    const myTag = this.data.myTag;
    const rows = (this.data[key] || []).filter(r => !this.crewOnly || !myTag || r.tag === myTag);
    const vis = h - 7;
    if (Date.now() - (this.at || 0) > 15000 && !this.loading) { this.loading = true; this.load().finally(() => { this.loading = false; }); }
    this.scroll = clamp(this.scroll, 0, Math.max(0, rows.length - vis));
    rows.slice(this.scroll, this.scroll + vis).forEach((r, k) => {
      const i = k + this.scroll, yy = y + 3 + k, mine = !!r.you;
      const bg = mine ? [34, 40, 70] : BOX_BG;
      cv.fill(x + 2, yy, w - 4, 1, bg);
      const medal = i < 3 ? ['1st', '2nd', '3rd'][i] : String(i + 1).padStart(3);
      cv.text(x + 3, yy, medal, i < 3 ? [T.gold, [210, 215, 225], [215, 150, 90]][i] : T.gray, bg, i < 3);
      let nx = x + 9;
      if (r.tag) { const hex = /^#[0-9a-f]{6}$/i.test(r.tagColor || '') ? r.tagColor : '#ffcc5c'; nx += cv.text(nx, yy, String(r.tag).slice(0, 5), [1, 3, 5].map(k => parseInt(hex.substr(k, 2), 16)), bg, true) + 1; }
      const nm = cv.text(nx, yy, r.name.slice(0, Math.max(6, 14 - (nx - x - 9))), mine ? T.cyan : T.white, bg, mine);
      let bx = nx + nm;
      if (r.king) bx += cv.text(bx, yy, '♛', T.gold, bg, true);       // the richest player, on every board
      if (r.vip) bx += cv.text(bx, yy, '★', T.gold, bg, true);
      if (r.owner) bx += cv.text(bx, yy, '♦HOUSE', [255, 70, 90], bg, true); // the House: the game's owner
      if (r.streak >= 3) cv.text(bx + 1, yy, `${r.streak}d`, [255, 140, 60], bg, true); // daily play streak
      cv.text(x + 29, yy, (r.prestige ? `✦${r.prestige} ` : '') + (key === 'rating' ? `Lv ${r.level}` : `Lv ${r.level} ${titleFor(r.level || 1)}`), T.gray, bg); // skill values are long: no room for titles
      const v = val(r); cv.text(x + w - 4 - v.length, yy, v, key === 'net' && r.net < 0 ? T.red : T.gold, bg, true);
    });
    if (!rows.length) cv.center(y + 5, this.crewOnly ? 'Nobody from your crew is on this board yet' : 'No one here yet: go make history!', T.gray, BOX_BG, false, x + w / 2);
    if (this.flash && Date.now() - this.flash.at < 3000) cv.center(y + h - 4, this.flash.text, T.orange || T.gold, BOX_BG, false, x + w / 2);
    const mine = this.data.me && this.data.me[key];
    if (mine) {
      const yy = y + h - 3;
      cv.fill(x + 2, yy, w - 4, 1, [34, 40, 70]);
      cv.text(x + 3, yy, `#${mine.rank}`.padStart(4), T.cyan, [34, 40, 70], true);
      cv.text(x + 9, yy, `${mine.row.name.slice(0, 14)} (you)`, T.cyan, [34, 40, 70], true);
      const v = val(mine.row); cv.text(x + w - 4 - v.length, yy, v, T.gold, [34, 40, 70], true);
    } else if (rows.length) cv.text(x + 3, y + h - 3, 'Play a hand to get on the board', T.dim, BOX_BG);
    cv.text(x + 3, y + h - 2, `${fmt(this.data.players || rows.length)} players worldwide this season · live`, T.dim, BOX_BG);
    cv.center(cv.h - 1, `←→ boards · ↑↓ scroll · T ${this.crewOnly ? 'everyone' : 'my crew'} · Esc · ♛ richest ★ supporter 5d streak`, T.dim);
  }
  // Crews: everyone wearing the same tag, ranked by their chips together
  drawCrews(cv, x, y, w, h, val) {
    const rows = this.data.crews || [], vis = h - 8;
    cv.text(x + 3, y + 3, 'Players with the same tag form a crew. Their chips add up here.', T.dim, BOX_BG);
    this.scroll = clamp(this.scroll, 0, Math.max(0, rows.length - vis));
    rows.slice(this.scroll, this.scroll + vis).forEach((g, k) => {
      const i = k + this.scroll, yy = y + 4 + k, mine = !!g.you, bg = mine ? [34, 40, 70] : BOX_BG;
      cv.fill(x + 2, yy, w - 4, 1, bg);
      cv.text(x + 3, yy, i < 3 ? ['1st', '2nd', '3rd'][i] : String(i + 1).padStart(3), i < 3 ? [T.gold, [210, 215, 225], [215, 150, 90]][i] : T.gray, bg, i < 3);
      cv.text(x + 9, yy, `[${g.tag}]`, tagRgb(g.tagColor), bg, true);
      cv.text(x + 18, yy, `${g.members} member${g.members === 1 ? '' : 's'} · avg Lv ${g.avgLevel} · captain ${String(g.captain).slice(0, 14)}`, mine ? T.cyan : T.white, bg, mine);
      const v = val(g); cv.text(x + w - 4 - v.length, yy, v, T.gold, bg, true);
    });
    if (!rows.length) cv.center(y + 6, 'No crews yet: be the first to wear a tag!', T.gray, BOX_BG, false, x + w / 2);
    const yy = y + h - 3, mc = this.data.myCrew;
    if (mc) {
      cv.fill(x + 2, yy, w - 4, 1, [34, 40, 70]);
      cv.text(x + 3, yy, `#${mc.rank}`.padStart(4), T.cyan, [34, 40, 70], true);
      cv.text(x + 9, yy, `[${mc.crew.tag}] your crew · ${mc.crew.members} member${mc.crew.members === 1 ? '' : 's'}`, T.cyan, [34, 40, 70], true);
      const v = val(mc.crew); cv.text(x + w - 4 - v.length, yy, v, T.gold, [34, 40, 70], true);
    } else cv.text(x + 3, yy, CREW_HINT, T.dim, BOX_BG);
    cv.text(x + 3, y + h - 2, `${fmt(rows.length)} crew${rows.length === 1 ? '' : 's'} this season · live`, T.dim, BOX_BG);
    cv.center(cv.h - 1, '←→ switch board · ↑↓ scroll · Esc back', T.dim);
  }
  key(k) {
    if (k === 't' || k === 'T') {
      if (!this.data || !this.data.myTag) { this.flash = { text: CREW_HINT, at: Date.now() }; sound.play('error'); return; }
      this.crewOnly = !this.crewOnly; this.scroll = 0; click(); return;
    }
    if (k === 'right' || k === 'tab') { this.tab = (this.tab + 1) % LB_TABS.length; this.scroll = 0; click(); }
    else if (k === 'left') { this.tab = (this.tab + LB_TABS.length - 1) % LB_TABS.length; this.scroll = 0; click(); }
    else if (k === 'up') this.scroll--;
    else if (k === 'down') this.scroll++;
    else if (k === 'escape' || k === 'q' || k === 'enter') this.back();
  }
}

class ChallengesScreen {
  constructor(back) { this.back = back; }
  draw(cv) {
    backdrop(cv);
    const ch = profile.ensureChallenges();
    const n = ch.list.length, rowH = cv.h >= n * 3 + 6 ? 3 : 2;
    const w = Math.min(cv.w - 2, 60), h = n * rowH + 5;
    const { x, y } = centerBox(cv, w, h, 'Daily challenges');
    ch.list.forEach((c, i) => {
      const yy = y + 2 + i * rowH;
      cv.text(x + 3, yy, c.done ? '✓' : '○', c.done ? T.green : T.gray, BOX_BG, true);
      cv.text(x + 5, yy, c.desc, c.done ? T.green : T.white, BOX_BG, true);
      cv.text(x + w - 4 - (`+$${fmt(c.reward)}`).length, yy, `+$${fmt(c.reward)}`, T.gold, BOX_BG, true);
      bar(cv, x + 5, yy + 1, w - 20, c.progress / c.goal, T.cyan, T.green);
      cv.text(x + w - 13, yy + 1, `${c.progress}/${c.goal}`, T.gray, BOX_BG);
    });
    const ms = profile.msToMidnight();
    cv.text(x + 3, y + h - 2, `New challenges in ${Math.floor(ms / 3600000)}h ${Math.floor(ms / 60000) % 60}m · streak ${profile.streak || 1} day${(profile.streak || 1) === 1 ? '' : 's'}`, T.dim, BOX_BG);
    cv.center(cv.h - 1, 'any key to go back', T.dim);
  }
  key() { this.back(); }
}

class Help {
  constructor(back) { this.back = back; }
  draw(cv) {
    backdrop(cv);
    const lines = [
      ['F', 'Fold'], ['C', 'Check / Call (or Space)'], ['R', 'Bet / Raise: ←→ ±1 BB, ↑↓ ±5 BB, 1-4 presets, Enter'],
      ['A', 'All-in (confirm with Enter)'], ['Space', 'Deal the next hand (when set to manual)'], ['O', 'Toggle the live win-odds meter'],
      ['G', 'Poker coach: suggests a move on your turn'], ['H', 'Hand log'], ['T', 'Chat (online)'], ['B', 'Rebuy when busted'], ['Esc', 'Pause menu: speed, sound, leave table'],
      ['21', 'Blackjack: H hit · S stand · D double · P split · R surrender · C coach'],
      ['Mouse', 'Click any button or menu item · scroll wheel moves up/down'],
    ];
    const w = Math.min(cv.w - 2, 66);
    const { x, y } = centerBox(cv, w, lines.length + 9, 'How to play');
    cv.text(x + 3, y + 2, 'Make the best 5-card hand from your 2 cards + 5 on the board.', T.white, BOX_BG);
    cv.text(x + 3, y + 3, 'Royal Flush › Straight Flush › Quads › Full House › Flush ›', T.gray, BOX_BG);
    cv.text(x + 3, y + 4, 'Straight › Three of a Kind › Two Pair › Pair › High Card', T.gray, BOX_BG);
    lines.forEach(([k, d], i) => { button(cv, x + 3, y + 6 + i, k, '', T.gold, true, BOX_BG); cv.text(x + 13, y + 6 + i, d.slice(0, w - 15), [200, 205, 215], BOX_BG); });
    cv.center(cv.h - 1, 'press any key', T.dim);
  }
  key() { this.back(); }
}

// ───────────────────────────── game screen ─────────────────────────────
class GameScreen {
  constructor(conn, mode) {
    this.conn = conn; this.mode = mode; this.online = mode.kind === 'online';
    T.useVenue(mode.venue || 'quick', cfg); T.venueTitle = mode.tableName || null;
    this.view = null; this.lobby = null; this.status = null; this.notice = null;
    this.ui = { coachOpts: () => (academy ? { level: require('./coach').levelOf(academy.rating), style: academy.style(), leaks: academy.s.leaks } : {}), coach: !!(cfg.pokerCoach || mode.coach), clockSkew: 0, showOdds: cfg.odds, online: this.online, boardReveal: [], dealStart: 0, chat: null, raising: false, raiseAmt: 0, tableName: mode.tableName };
    this.pause = null; this.showLog = false; this.live = true;
    this.tutorialId = 'poker';
    this.tracker = new Tracker(profile, { online: this.online, freeChips: !['career', 'sng'].includes(mode.kind) });
    conn.on('view', (v, lobby) => this.onView(v, lobby));
    conn.on('status', s => { this.status = s; });
    conn.on('notice', m => this.flash(m));
    conn.on('fatal', m => {
      this.conn.close();
      const offline = /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|getaddrinfo/i.test(m);
      setScreen(new Message(offline ? 'You are offline' : 'Connection problem', offline
        ? ['No internet connection right now.', '', 'Career, Sit & Go and Quick Play all work offline.', 'With friends nearby: everyone joins one Wi-Fi or a phone', 'hotspot (no internet needed) and uses "Host on my Wi-Fi".']
        : [m, '', /not found|full/i.test(m) ? 'Double-check the room code with your friend.' : 'Tip: "Host on my Wi-Fi" works without the online server.'], () => this.exit(true)));
    });
  }
  flash(msg) { this.notice = { msg, at: Date.now() }; }
  soundsFor(prev, v) {
    // Sped up, the table should sound brisk, not like a rattle: fewer sounds, spaced to
    // the speed, bots' small actions dropped, and silence while a folded hand fast-forwards.
    const pace = SPEEDS[cfg.speed] || 1, fast = pace < 0.8, turbo = pace < 0.4;
    const me = v.you, mine = me >= 0 && v.seats[me];
    const watching = mine && (mine.folded || !mine.inHand) && cfg.foldMode !== 'watch'; // fast-forwarding a folded hand
    if (!prev || prev.handNo !== v.handNo) {
      sound.play('shuffle', { gain: turbo ? 0.45 : fast ? 0.6 : 0.8 });
      const n = v.seats.filter(s => s && s.inHand).length;
      const deals = turbo ? 0 : fast ? Math.min(4, n) : Math.min(12, n * 2), gap = fast ? 110 : 75;
      for (let k = 0; k < deals; k++) setTimeout(() => sound.play('deal', { gain: fast ? 0.55 : 0.8, minGap: 30 }), (fast ? 250 : 350) + k * gap);
      return;
    }
    if (!watching) {
      const cardGap = Math.round(170 * Math.max(0.6, pace));
      if (prev.board.length === 0 && v.board.length >= 3) { sound.play('flop', { gain: fast ? 0.7 : 1 }); if (!turbo) for (let i = 3; i < v.board.length; i++) setTimeout(() => sound.play('card', { minGap: 40 }), 500 * Math.max(0.6, pace) + (i - 3) * cardGap); }
      else if (v.board.length > prev.board.length) for (let i = prev.board.length; i < v.board.length; i++) setTimeout(() => sound.play('card', { minGap: 40, gain: fast ? 0.7 : 1 }), (i - prev.board.length) * cardGap);
    }
    v.seats.forEach((s, i) => {
      const p = prev.seats[i];
      if (!s || !s.last || !p) return;
      const a = s.last, b = p.last;
      if (b && a.type === b.type && a.amount === b.amount) return;
      const isMe = i === me, big = a.type === 'RAISE' || a.type === 'BET' || a.type === 'ALL IN';
      if (watching && a.type !== 'ALL IN') return;
      if (fast && !isMe && !big) return;          // a bot's check/call/fold: silent when sped up
      if (turbo && !isMe && a.type !== 'ALL IN') return;
      const g = isMe ? 1 : fast ? 0.6 : 1;
      if (a.type === 'FOLD') sound.play('fold', { gain: g });
      else if (a.type === 'CHECK') sound.play('check', { gain: g });
      else if (a.type === 'CALL') sound.play('chip', { gain: g });
      else if (a.type === 'RAISE') sound.play('raise', { gain: g });
      else if (a.type === 'BET') sound.play('bet', { gain: g });
      else if (a.type === 'ALL IN') sound.play('allin', { gain: g });
    });
    const hadBets = prev.seats.some(s => s && s.bet > 0), noBets = !v.seats.some(s => s && s.bet > 0);
    if (hadBets && noBets && !fast && !watching) setTimeout(() => sound.play('chip', { gain: 0.8 }), 120);
    if (v.status === 'hand_done' && prev.status !== 'hand_done' && v.result) {
      const won = v.result.winnerSeats.map(Number).includes(me);
      const pot = v.result.pots.filter(p => !p.uncalled && p.winners.includes(me)).reduce((a, p) => a + p.amount, 0);
      const wait = Math.round(300 * Math.max(0.5, pace));
      if (won) setTimeout(() => sound.play(pot >= v.bb * 50 ? 'bigwin' : 'win'), wait);
      else if (v.result.showdown && mine && mine.inHand && !mine.folded) setTimeout(() => sound.play('lose'), wait);
      else if (!fast && !watching) setTimeout(() => sound.play('chip'), wait);
    }
  }
  onView(v, lobby) {
    const prev = this.view;
    if (v.now) this.ui.clockSkew = Date.now() - v.now;
    try { this.soundsFor(prev, v); } catch {}
    if (!prev || prev.handNo !== v.handNo) { this.ui.dealStart = Date.now(); this.ui.boardReveal = []; this.ui.raising = false; this.ui.payout = null; this.ui.collect = null; }
    const prevLen = prev && prev.handNo === v.handNo ? prev.board.length : 0;
    if (v.board.length > prevLen && T.animations) for (let i = prevLen; i < v.board.length; i++) this.ui.boardReveal[i] = Date.now() + (i - prevLen) * 170;
    // chip sweep animation
    if (prev && prev.handNo === v.handNo) {
      const bets = prev.seats.map((s, i) => (s && s.bet > 0 && (!v.seats[i] || v.seats[i].bet === 0) ? { seat: i, amount: s.bet } : null)).filter(Boolean);
      if (bets.length && !v.seats.some(s => s && s.bet > 0)) this.ui.collect = { at: Date.now(), bets };
    }
    if (v.status === 'hand_done' && v.result && (!prev || prev.status !== 'hand_done')) {
      try { pushHand(sessionHands, recordHand(v)); } catch {} // the history must never stop a hand
      const winners = Object.entries(v.result.winnings).map(([seat, amount]) => ({ seat: +seat, amount })).filter(w => w.amount > 0);
      this.ui.payout = { at: Date.now() + 350, winners };
    }
    const myTurnNow = v.status === 'betting' && v.toAct === v.you;
    const wasMyTurn = prev && prev.status === 'betting' && prev.toAct === prev.you && prev.handNo === v.handNo && prev.street === v.street;
    if (myTurnNow && !wasMyTurn) { this.ui.raising = false; if (cfg.turnAlert) sound.play('turn', { gain: 0.7 }); }
    if (!myTurnNow) this.ui.raising = false;
    this.view = v; this.lobby = lobby;
    try { this.tracker.view(v); } catch (e) { // stats/achievements must never stop the game
      if (process.env.MINI_DEBUG) throw e; }
    if (this.mode.onView) this.mode.onView(v, this);
    if (process.env.HOLDEM_AUTOPLAY && myTurnNow && !wasMyTurn) {
      setTimeout(() => { const cur = this.view; if (cur && cur.toAct === cur.you && cur.legal) this.send(require('./game/bot').decide(cur, 'pro')); }, 1200);
    }
    if (process.env.HOLDEM_AUTOPLAY && v.awaitingDeal) setTimeout(() => this.conn.send({ t: 'deal' }), 800);
  }
  send(action) {
    const ui = this.ui;
    if (ui.coach && ui.advice && this.view && this.view.toAct === this.view.you) {
      const vd = require('./coach').verdict(ui.advice, action);
      if (vd) { ui.coachNote = { ...vd, at: Date.now() }; const st = (cfg.coachStats = cfg.coachStats || { n: 0, same: 0 }); st.n++; if (vd.ok) st.same++; config.save(cfg); }
    }
    ui.advice = null; ui._coachKey = null; this.showWhy = false;
    if (academy && this.view) academy.noteDecision(this.view, action);
    this.conn.send({ t: 'act', action }); ui.raising = false;
  }
  // the coach's full reasoning for this spot (Y)
  drawWhy(cv) {
    const a = this.ui.advice;
    if (!a) { this.showWhy = false; return; }
    const C = require('./coach'), w = Math.min(cv.w - 4, 78);
    const lines = [];
    const wrap = (txt, col, bold) => { let line = ''; for (const word of String(txt).split(' ')) { if ((line + ' ' + word).trim().length > w - 6) { lines.push([line, col, bold]); line = '  ' + word; } else line = (line + ' ' + word).trim() === '' ? word : line ? line + ' ' + word : word; } if (line) lines.push([line, col, bold]); };
    wrap(`Best move: ${a.label}`, [255, 236, 170], true);
    wrap(`Lesson: ${a.concept}`, T.cyan, true);
    lines.push(['', null]);
    for (const r of a.why) wrap('• ' + r, T.white);
    if (a.terms.length) { lines.push(['', null]); for (const t of a.terms) wrap('› ' + t, [170, 200, 255]); }
    if (a.personal) { lines.push(['', null]); wrap('★ ' + a.personal, T.orange, true); }
    if (a.tip) { lines.push(['', null]); wrap('Rule of thumb: ' + a.tip, [150, 225, 160]); }
    const st = cfg.coachStats;
    lines.push(['', null]);
    lines.push([`Coach level: ${C.LEVEL_NAME[a.level]}${st && st.n ? ` · you match the coach ${Math.round(st.same / st.n * 100)}% (${st.n} moves)` : ''}`, T.dim]);
    const h = lines.length + 4, x = Math.floor((cv.w - w) / 2), y = Math.max(1, Math.floor((cv.h - h) / 2) - 2);
    cv.fill(x, y, w, h, [14, 20, 36]);
    cv.box(x, y, w, h, T.cyan);
    cv.text(x + 2, y, ' ◆ COACH: WHY ', T.cyan, [14, 20, 36], true);
    lines.forEach(([t, c, b], k) => { if (t) cv.text(x + 3, y + 2 + k, t.slice(0, w - 5), c, [14, 20, 36], !!b); });
    cv.text(x + w - 22, y + h - 1, ' any key: back to it ', T.dim, [14, 20, 36]);
  }
  setRaise(val) { const L = this.view.legal; this.ui.raiseAmt = Math.max(L.minRaiseTo, Math.min(L.maxRaiseTo, Math.round(val))); }
  potRaise(frac) { const v = this.view, L = v.legal; this.setRaise(v.currentBet + (v.pot + L.toCall) * frac); }
  me() { const v = this.view; return v && v.you >= 0 ? v.seats[v.you] : null; }
  exit(forced) {
    if (this.exited) return;
    this.exited = true;
    this.conn.close();
    this.tracker.endSession();
    T.useVenue('menu', cfg);
    if (this.mode.onLeave) this.mode.onLeave(this.me(), this, forced); else mainMenu();
  }
  applyLive() {
    if (this.conn.setOptions) this.conn.setOptions({ speed: SPEEDS[cfg.speed], foldMode: cfg.foldMode, waitForKey: cfg.nextHand === 'key' });
    this.ui.showOdds = cfg.odds;
  }
  draw(cv) {
    const ui = this.ui;
    // solo tables wait while a tutorial is open
    const tut = tutorial.active();
    if (tut !== !!this._tutPaused && this.conn.pause && !this.pause) { this._tutPaused = tut; this.conn.pause(tut); }
    ui.waitingText = this.lobby && !this.lobby.started ? ' ' : null;
    ui.overlay = (c, L) => this.overlay(c, L);
    ui.help = this.mode.help || null;
    ui.hud = this.mode.hud || null;
    ui.handHints = cfg.handHints;
    ui.rebuyLabel = this.mode.rebuyLabel ? this.mode.rebuyLabel() : null;
    const frame = render(this.view, ui, cv.w, cv.h);
    cv.ch = frame.ch; cv.fg = frame.fg; cv.bg = frame.bg; cv.bold = frame.bold;
  }
  overlay(cv, L) {
    const v = this.view;
    if (this.lobby && !this.lobby.started) this.drawLobby(cv, L);
    if (this.status) cv.center(1, ` ${this.status} `, [10, 10, 10], T.orange, true);
    if (this.notice && Date.now() - this.notice.at < 2500) cv.center(L.tH - 2, ` ${this.notice.msg} `, T.white, [120, 30, 40], true);
    if (v && v.status === 'hand_done') this.drawBigHand(cv, L, v);
    if (v && v.finished && this.mode.drawFinish) this.mode.drawFinish(cv, L, v, this);
    if (this.showLog) this.drawLog(cv);
    if (this.showRanks) drawRankings(cv);
    if (this.words) this.words.draw(cv); // poker words overlay; the hand keeps going underneath
    if (this.showWhy) this.drawWhy(cv);
    if (this.pause) this.drawPause(cv);
    this.drawSkill(cv, v);
    if (v && v.you >= 0 && cv.w < 80) cv.center(0, ' Tip: widen your terminal for the full table ', T.dim);
  }
  // Skill rating at the table: what is on the line on your turn, and the result of each graded decision
  drawSkill(cv, v) {
    if (!academy || !v || v.you < 0 || cfg.coachTips === false) return;
    const g = lastGrade && Date.now() - lastGrade.at < 6000 ? lastGrade : null;
    const maxW = Math.max(20, Math.floor(cv.w / 2) - 13); // stay clear of the top seat
    if (g) {
      const d = Math.round(g.delta), lab = g.label || (g.verdict === 'good' ? 'Good' : 'Mistake');
      const icon = LABEL_ICON[lab] || '✓';
      const run = g.verdict === 'good' && g.run >= 3 ? ` · ${g.run} in a row` : '';
      const t = ` ${icon} ${lab} · Skill ${academy.rating} (${ACAD.signed(d)})${run} `;
      const flash = lab === 'Mega blunder' && Math.floor(Date.now() / 250) % 2;
      const bg = lab === 'Great decision' ? [24, 60, 90] : g.verdict === 'good' ? [20, 70, 40] : lab === 'Inaccuracy' ? [80, 64, 20] : lab === 'Mega blunder' ? (flash ? [150, 10, 90] : [100, 6, 60]) : [90, 26, 34];
      cv.text(1, 0, t.slice(0, maxW), g.verdict === 'good' ? [200, 255, 210] : [255, 220, 215], bg, true);
      if (g.verdict === 'bad' && g.why && cv.h > 30) cv.text(1, 1, (' ' + g.why + ' ').slice(0, maxW), [235, 220, 200], [50, 20, 26]);
    } else if (v.status === 'betting' && v.toAct === v.you) {
      const st = academy.tableStakes(), dv = academy.division();
      const sess = sessionRating != null && academy.rating !== sessionRating ? ` · ${ACAD.signed(academy.rating - sessionRating)} today` : '';
      const bar = '▰'.repeat(Math.round(dv.frac * 5)) + '▱'.repeat(5 - Math.round(dv.frac * 5));
      cv.text(1, 0, ` ${academy.provisional ? `Skill ${academy.rating}?` : `${dv.name} ${bar}`}  ▲+${st.win} / ▼${ACAD.signed(st.lose)}${sess} `.slice(0, maxW), [170, 180, 205], [20, 24, 42]);
    }
  }
  // Celebration banner for monster hands (full house+, or your own flush+)
  drawBigHand(cv, L, v) {
    const r = v.result;
    if (!r || !r.showdown || !this.ui.payout) return;
    const age = Date.now() - this.ui.payout.at;
    if (age < 0 || age > 3800) return;
    let best = null;
    for (const w of r.winnerSeats.map(Number)) { const e = r.evals && r.evals[w]; if (e && (!best || e.cat > best.e.cat)) best = { seat: w, e }; }
    if (!best) return;
    const mine = best.seat === v.you;
    if (!(best.e.cat >= 6 || (mine && best.e.cat >= 5))) return;
    const TITLE = { 5: 'F L U S H', 6: 'F U L L   H O U S E', 7: 'F O U R   O F   A   K I N D', 8: /Royal/.test(best.e.name) ? 'R O Y A L   F L U S H' : 'S T R A I G H T   F L U S H' };
    if (T.animations) confetti(cv, this.ui.payout.at);
    const title = TITLE[best.e.cat] || best.e.name.toUpperCase();
    const who = mine ? 'You' : (v.seats[best.seat] ? v.seats[best.seat].name : '');
    const sub = `${who} · ${best.e.name}`;
    const w = Math.min(cv.w - 4, Math.max(title.length, sub.length) + 8), h = 5;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(L.cy - (L.big ? 9.5 : 7)));
    const pulse = T.still ? 0.5 : 0.5 + 0.5 * Math.sin(Date.now() / 140);
    const bg = mix([40, 28, 6], [70, 50, 10], pulse);
    cv.box(x, y, w, h, mix(T.gold, [255, 255, 255], pulse * 0.5), bg, 'double');
    cv.center(y + 1, title, mix(T.gold, [255, 250, 220], pulse), bg, true, x + w / 2);
    cv.center(y + 3, sub.slice(0, w - 4), T.white, bg, false, x + w / 2);
  }
  drawLobby(cv, L) {
    const w = Math.min(cv.w - 4, 58), h = 11;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(L.cy - h / 2));
    const bg = [14, 18, 30];
    for (let j = 1; j <= h; j++) for (let i = 2; i <= w + 1; i++) cv.set(x + i, y + j, null, null, shade(cv.getBg(x + i, y + j), 0.5));
    cv.box(x, y, w, h, T.gold, bg, 'round');
    cv.center(y, ' PRIVATE TABLE ', T.gold, bg, true, x + w / 2);
    cv.text(x + 3, y + 2, 'Room code', T.gray, bg);
    cv.text(x + 14, y + 2, ` ${this.lobby.code.split('').join(' ')} `, [10, 10, 10], T.gold, true);
    cv.text(x + 3, y + 4, 'Friends join with:', T.gray, bg);
    cv.text(x + 3, y + 5, `${SHARE_CMD} join ${this.lobby.code}`.slice(0, w - 6), T.cyan, bg, true);
    cv.text(x + 3, y + 7, `Seated ${this.lobby.seated}/${this.lobby.max}:`, T.white, bg);
    const names = (this.view ? this.view.seats.filter(Boolean) : []).map(s => s.name + (s.isBot ? ' (bot)' : ''));
    let lx = x + 16;
    for (const n of names) { if (lx + n.length + 2 > x + w - 2) { cv.text(lx, y + 7, '…', T.gray, bg); break; } lx += cv.text(lx, y + 7, n, T.cyan, bg, true) + 2; }
    if (this.lobby.isHost) {
      let bx = x + 3;
      bx += button(cv, bx, y + 9, 'S', 'Start', T.green, this.lobby.seated >= 2, bg);
      bx += button(cv, bx, y + 9, 'B', 'Add bot', T.cyan, this.lobby.seated < 6, bg);
      button(cv, bx, y + 9, 'X', 'Kick bot', T.gray, true, bg);
    } else cv.text(x + 3, y + 9, `Waiting for ${this.lobby.hostName || 'host'} to start…`, T.gray, bg);
  }
  drawLog(cv) {
    const v = this.view;
    if (!v) return;
    const w = Math.min(cv.w - 4, 70), h = Math.min(cv.h - 2, 22);
    const { x, y } = centerBox(cv, w, h, 'Hand log');
    const lines = v.log.slice(-(h - 3));
    lines.forEach((l, i) => {
      const color = l.kind === 'chat' ? T.magenta : l.kind === 'win' ? T.gold : l.kind === 'street' ? T.cyan : l.kind === 'hand' ? T.goldDim : [185, 190, 205];
      cv.text(x + 2, y + 1 + i, l.msg.slice(0, w - 4), color, BOX_BG, l.kind === 'hand' || l.kind === 'win');
    });
    cv.center(y + h - 1, ' H / Esc close ', T.dim, BOX_BG, false, x + w / 2);
  }
  pauseItems() {
    const solo = !this.online;
    const items = [{ label: 'Resume', action: () => this.closePause() }];
    if (solo) {
      items.push({ label: 'Game speed', get: () => SPEED_LABEL[cfg.speed], adj: d => { cfg.speed = cycle(Object.keys(SPEEDS), cfg.speed, d); } });
      items.push({ label: 'When I fold', get: () => FOLD_LABEL[cfg.foldMode], adj: d => { cfg.foldMode = cycle(['watch', 'fast', 'skip'], cfg.foldMode, d); } });
      items.push({ label: 'Next hand', get: () => (cfg.nextHand === 'key' ? 'Press Space' : 'Automatic'), adj: () => { cfg.nextHand = cfg.nextHand === 'key' ? 'auto' : 'key'; } });
    }
    items.push({ label: 'Sound', get: () => (cfg.sound && cfg.volume ? `${cfg.volume}%` : 'Off'), adj: d => { if (!cfg.sound) { cfg.sound = true; cfg.volume = 50; } else cfg.volume = clamp(cfg.volume + d * 10, 0, 100); if (cfg.volume === 0) cfg.sound = false; sound.init(cfg); sound.play('reelstop', { minGap: 0 }); } });
    items.push({ label: 'Win-odds meter', get: () => (cfg.odds ? 'On' : 'Off'), adj: () => { cfg.odds = !cfg.odds; } });
    items.push({ label: 'More settings…', action: () => { const self = this; setScreen(new Settings(() => { self.applyLive(); setScreen(self); }, { inGame: true, underlay: c => { const f = render(self.view, self.ui, c.w, c.h); c.ch = f.ch; c.fg = f.fg; c.bg = f.bg; c.bold = f.bold; } })); } });
    items.push({ label: 'Hand log', action: () => { this.closePause(); this.showLog = true; } });
    items.push({ label: 'Replay last hand', hint: 'Step through the last hands, with every action', action: () => { this.closePause(); openReplay(sessionHands.length - 1); } });
    items.push({ label: 'Export hand history', hint: 'Save this session\'s hands to a text file', action: () => { this.closePause(); exportHistory(this); } });
    items.push({ label: 'How to play', action: () => { this.closePause(); tutorial.open('poker'); } });
    if (this.mode.extraPause) items.push(...this.mode.extraPause(this));
    items.push({ label: this.mode.leaveLabel || 'Leave table', action: () => this.exit(false), danger: true });
    items.push({ label: 'Quit game', action: () => { this.exit(true); quit(); }, danger: true });
    return items;
  }
  openPause() { this.pause = { sel: 0, items: this.pauseItems() }; if (this.conn.pause) this.conn.pause(true); select(); }
  closePause() { this.pause = null; config.save(cfg); this.applyLive(); if (this.conn.pause) this.conn.pause(false); }
  drawPause(cv) {
    const P = this.pause;
    const w = Math.min(cv.w - 4, 46), h = P.items.length + 4;
    for (let j = 0; j < cv.h; j++) for (let i = 0; i < cv.w; i++) cv.set(i, j, null, null, shade(cv.getBg(i, j), 0.55));
    const { x, y } = centerBox(cv, w, h, this.online ? 'MENU' : 'PAUSED');
    P.items.forEach((it, i) => {
      const on = i === P.sel, yy = y + 2 + i, bg = on ? [40, 46, 84] : BOX_BG;
      cv.fill(x + 2, yy, w - 4, 1, bg);
      if (on) cv.text(x + 2, yy, '▶', T.gold, bg, true);
      cv.text(x + 4, yy, it.label, it.danger ? (on ? T.red : [200, 110, 110]) : on ? T.white : T.gray, bg, on);
      screen.addHot(x + 2, yy, w - 4, null, () => { if (P.sel === i || it.action) { P.sel = i; this.keyPause(it.action ? 'enter' : 'right'); } else { P.sel = i; click(); } });
      if (it.get) { const s = it.adj ? `◀ ${it.get()} ▶` : it.get(); cv.text(x + w - 3 - s.length, yy, s, T.gold, bg, true); }
    });
    cv.center(Math.min(cv.h - 1, y + h), ' ↑↓ choose · ←→ change · Enter select · Esc resume ', T.dim, BOX_BG);
  }
  keyPause(k) {
    const P = this.pause, it = P.items[P.sel];
    if (k === 'up') { P.sel = (P.sel + P.items.length - 1) % P.items.length; click(); }
    else if (k === 'down' || k === 'tab') { P.sel = (P.sel + 1) % P.items.length; click(); }
    else if ((k === 'left' || k === 'right') && it.adj) { it.adj(k === 'left' ? -1 : 1); click(); this.applyLive(); }
    else if (k === 'enter' || k === 'space') { if (it.action) { select(); it.action(); } else if (it.adj) { it.adj(1); this.applyLive(); } }
    else if (k === 'escape' || k === 'q') this.closePause();
  }
  key(k) {
    const ui = this.ui, v = this.view;
    if (this.pause) return this.keyPause(k);
    if (this.showWhy) { this.showWhy = false; return; }
    if (v && v.finished && this.mode.finishKey) return this.mode.finishKey(k, this);
    if (this.showLog) { if (k === 'h' || k === 'H' || k === 'escape' || k === 'enter') this.showLog = false; return; }
    if (this.showRanks && (k === 'escape' || k === 'enter')) { this.showRanks = false; return; }
    if (this.words) { if (['escape', 'enter', 'w', 'W', 'q'].includes(k)) this.words = null; else this.words.key(k); return; }
    if (ui.chat != null) {
      if (k === 'enter') { if (ui.chat.trim()) { this.conn.send({ t: 'chat', text: ui.chat }); profile.unlock('chat'); } ui.chat = null; }
      else if (k === 'escape') ui.chat = null;
      else if (k === 'backspace') ui.chat = ui.chat.slice(0, -1);
      else if (k === 'space') ui.chat += ' ';
      else if (k.length === 1 && ui.chat.length < 100) ui.chat += k;
      return;
    }
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (K === 'escape' && ui.raising) { ui.raising = false; return; }
    if (K === 'escape' || K === 'q' || K === 'p') return this.openPause();
    if (K === 'o') { ui.showOdds = !ui.showOdds; cfg.odds = ui.showOdds; config.save(cfg); return; }
    if (K === 'g') { ui.coach = !ui.coach; cfg.pokerCoach = ui.coach; config.save(cfg); ui._coachKey = null; this.flash(ui.coach ? 'Coach on: suggestions appear on your turn' : 'Coach off'); return; }
    if (K === 'y') { if (!ui.coach) { ui.coach = true; cfg.pokerCoach = true; config.save(cfg); ui._coachKey = null; } if (ui.advice) this.showWhy = true; else this.flash('The coach explains on your turn'); return; }
    if (K === 'h') { this.showLog = true; return; }
    if (K === '?') { this.showRanks = !this.showRanks; return; }
    if (K === 'w') { this.words = new GlossaryScreen(null); return; }
    if (K === 't' && this.online) { ui.chat = ''; return; }
    if (v && v.awaitingDeal && (K === 'space' || K === 'enter' || K === 'd')) { this.conn.send({ t: 'deal' }); select(); return; }
    if (K === 'b') {
      if (this.lobby && !this.lobby.started && this.lobby.isHost) return this.conn.send({ t: 'addBot' });
      if (this.mode.onRebuy) return this.mode.onRebuy(this);
      return this.conn.send({ t: 'rebuy' });
    }
    if (this.lobby && !this.lobby.started && this.lobby.isHost) {
      if (K === 's' || K === 'enter') return this.conn.send({ t: 'start' });
      if (K === 'x') return this.conn.send({ t: 'removeBot' });
    }
    if (!v || !v.legal || v.toAct !== v.you || v.status !== 'betting') return;
    const L = v.legal;
    if (ui.raising) {
      const bb = v.bb;
      if (K === 'left') this.setRaise(ui.raiseAmt - bb);
      else if (K === 'right') this.setRaise(ui.raiseAmt + bb);
      else if (K === 'down') this.setRaise(ui.raiseAmt - bb * 5);
      else if (K === 'up') this.setRaise(ui.raiseAmt + bb * 5);
      else if (K === '1') this.potRaise(0.5);
      else if (K === '2') this.potRaise(0.75);
      else if (K === '3') this.potRaise(1);
      else if (K === '4' || K === 'a') this.setRaise(L.maxRaiseTo);
      else if (K === 'enter' || K === 'r' || K === 'space') this.send(ui.raiseAmt >= L.maxRaiseTo ? { type: 'allin' } : { type: 'raise', amount: ui.raiseAmt });
      if (/^(left|right|up|down|[1-4a])$/.test(K)) click();
      return;
    }
    if (K === 'f') {
      if (L.canCheck) {
        if (this._foldArm && Date.now() - this._foldArm < 2500) { this._foldArm = 0; this.notice = null; this.send({ type: 'fold' }); }
        else { this._foldArm = Date.now(); this.flash('You can check for free. Press F again to fold anyway'); }
        return;
      }
      this.send({ type: 'fold' });
    } else if (K === 'c' || K === 'k' || K === 'space') this.send({ type: L.canCheck ? 'check' : 'call' });
    else if (K === 'r' && L.canRaise) { ui.raising = true; this.setRaise(Math.max(L.minRaiseTo, L.currentBet > 0 ? L.minRaiseTo : Math.round(v.pot * 0.66 / v.bb) * v.bb)); click(); }
    else if (K === 'a' && (L.canRaise || L.toCall > 0)) {
      if (!L.canRaise) this.send({ type: 'call' });
      else { ui.raising = true; this.setRaise(L.maxRaiseTo); click(); }
    }
  }
}

// ───────────────────────────── modes ─────────────────────────────
function soloOpts(extra) {
  return Object.assign({ name: cfg.name || 'You', speed: SPEEDS[cfg.speed], foldMode: cfg.foldMode, waitForKey: cfg.nextHand === 'key', onGuestBeaten: guestBeaten }, extra);
}
function guestBookScreen() {
  const { GUESTS } = require('./game/bot');
  const book = (profile.stats.guestBook || []).filter(n => GUESTS.some(g => g.name === n));
  const lines = [[`${book.length} of ${GUESTS.length} collected`, T.gold, true], ['Special guests (★) sit in now and then at bot tables.', T.gray], ['Knock one out (win the hand that takes their last chip) to collect them.', T.gray], ['First knockout pays a double bounty.', T.gray], ''];
  for (const g of GUESTS) lines.push(book.includes(g.name) ? [`★ ${g.name.slice(2).padEnd(18)} the ${g.title}`, T.white] : ['? ? ?', T.dim]);
  setScreen(new Message('GUEST BOOK', lines, pokerMenu, { color: T.gold }));
}
// Knocking out a special guest pays a bounty and adds them to your Guest Book
function guestBeaten(g, e) {
  const { GUESTS } = require('./game/bot');
  const book = profile.stats.guestBook || (profile.stats.guestBook = []);
  const first = !book.includes(g.name);
  if (first) book.push(g.name);
  const count = book.filter(n => GUESTS.some(x => x.name === n)).length; // ignore guests from older versions
  const bounty = Math.min(1000000, Math.max(1000, e.bb * 25)) * (first ? 2 : 1);
  profile.bankroll += bounty; profile.earned(bounty); profile.event('guestKO');
  profile.unlock('guest_1');
  if (count >= 10) profile.unlock('guest_10');
  if (count >= GUESTS.length) profile.unlock('guest_all');
  profile.save();
  toast(`★ ${g.name.slice(2)} knocked out!`, `+$${fmt(bounty)} bounty${first ? ' (first time: double!)' : ''} · Guest Book ${count}/${GUESTS.length}`, T.gold);
  sound.play('bigwin');
}

function startBlackjack() {
  remember('casino', 'blackjack', 'Blackjack');
  runDaily();
  if (profile.bankroll < 10) { setScreen(new Message('Out of chips', ['Your bankroll is empty.', '', 'It refills to $10,000 once a day. Come back tomorrow,', 'or try the free Turbo Freeroll in Sit & Go.'], mainMenu)); return; }
  T.useVenue('blackjack', cfg);
  const bj = new BlackjackScreen({
    academy,
    profile, cfg, toast, speed: SPEEDS[cfg.speed],
    onExit: (delta, rounds) => {
      T.useVenue('menu', cfg);
      config.save(cfg);
      if (!rounds) return mainMenu();
      setScreen(new Message('Left the blackjack table', [
        [`${rounds} hand${rounds === 1 ? '' : 's'} played`, T.white, true],
        [`Session: ${delta >= 0 ? '+' : ''}${fmt(delta)}`, delta >= 0 ? T.green : T.red, true],
        [`Bankroll: $${fmt(profile.bankroll)}`, T.gold, true],
      ], mainMenu, { color: delta >= 0 ? T.green : T.gold }));
    },
  });
  setScreen(bj);
}

function remember(kind, id, label) { cfg.last = { kind, id, label }; config.save(cfg); }

function startCasinoGame(Ctor, venue, label, extra = {}) {
  runDaily();
  remember('casino', venue + (extra.machine ? ':' + extra.machine.id : ''), extra.machine ? extra.machine.name : label.replace(/^\w/, c => c.toUpperCase()));
  if (profile.bankroll < 5) { setScreen(new Message('Out of chips', ['Your bankroll is empty.', '', 'Finish the day under $10,000 and you are topped back up', 'after midnight. Or try the free Turbo Freeroll in Sit & Go.'], casinoMenu)); return; }
  T.useVenue(venue, cfg);
  setScreen(new Ctor(Object.assign({
    profile, cfg, toast, speed: SPEEDS[cfg.speed],
    onExit: (delta, rounds, history) => {
      T.useVenue('menu', cfg);
      config.save(cfg);
      submitScore(true);
      if (!rounds) return casinoMenu();
      setScreen(new Message(`Left the ${label} table`, [
        [`${rounds} round${rounds === 1 ? '' : 's'} played`, T.white, true],
        [`Session: ${delta >= 0 ? '+' : ''}${fmt(delta)}`, delta >= 0 ? T.green : T.red, true],
        [`Bankroll: $${fmt(profile.bankroll)}`, T.gold, true],
        ...(history && history.length > 2 ? [['', T.gray], [sparkline(history, 40), T.cyan]] : []),
      ], casinoMenu, { color: delta >= 0 ? T.green : T.gold }));
    },
  }, extra)));
}

function sparkline(vals, width) {
  const bars = '▁▂▃▄▅▆▇█';
  const step = Math.max(1, Math.ceil(vals.length / width));
  const v = vals.filter((_, i) => i % step === 0);
  if (v[v.length - 1] !== vals[vals.length - 1]) v.push(vals[vals.length - 1]);
  const lo = Math.min(...v), hi = Math.max(...v);
  return 'bankroll  ' + v.map(x => bars[Math.round(((x - lo) / Math.max(1, hi - lo)) * 7)]).join('');
}

function startBJOnline(room) {
  const url = config.serverUrl(cfg, cliServer);
  const conn = new OnlineConnection(url, { name: cfg.name || 'Player', room, game: 'bj' });
  T.useVenue('bjonline', cfg);
  setScreen(new BJOnlineScreen({
    profile, cfg, toast, conn, share: SHARE_CMD, academy,
    onExit: () => { T.useVenue('menu', cfg); bjOnlineMenu(); },
  }));
}

function bjOnlineMenu() {
  setScreen(new Menu('BLACKJACK WITH FRIENDS', [
    { label: 'Join the public blackjack table', hint: 'Sit down with anyone online right now · no code needed', action: () => startBJOnline('BJ21') },
    { label: 'Create a private table', hint: 'You get a code to send your friends', action: () => startBJOnline(null) },
    { label: 'Join with a table code', hint: 'Type the code your friend sees on their table', action: () => setScreen(new Prompt('Enter the table code', '', code => startBJOnline(code.toUpperCase()), bjOnlineMenu, { upper: true, max: 6, spaces: false, title: 'Join a blackjack table' })) },
    { label: 'Back', action: casinoMenu },
  ], { back: casinoMenu, footer: 'Table chips: everyone starts with $5,000 · your career bankroll is never at risk' }));
}

// each game's accent colour on the casino floor
const GAME_HUE = { blackjack: [40, 170, 100], roulette: [210, 50, 60], baccarat: [180, 140, 60], threecard: [90, 120, 230], war: [200, 90, 50], videopoker: [60, 180, 220], sicbo: [220, 70, 140], wheel: [240, 180, 40], derby: [130, 170, 70],
  slots: [240, 70, 90], crash: [80, 200, 255], plinko: [190, 90, 250], dice: [90, 210, 160], mines: [255, 120, 60], hilo: [120, 140, 255], keno: [250, 210, 80], tower: [100, 220, 120], scratch: [230, 190, 90] };
const CASINO_GAMES = [
  { id: 'blackjack', cat: 0, name: 'Blackjack', icon: '♠ 21', tag: 'coach · side bets', stat: () => profile.stats.bjHands, unit: 'hands', go: () => startBlackjack() },
  { id: 'roulette', cat: 0, name: 'Roulette', icon: '◉ 0', tag: 'single-zero wheel', stat: () => profile.stats.rouRounds, unit: 'spins', go: () => startCasinoGame(RouletteScreen, 'roulette', 'roulette') },
  { id: 'baccarat', cat: 0, name: 'Baccarat', icon: 'P · B', tag: 'player or banker', stat: () => profile.stats.bacRounds, unit: 'coups', go: () => startCasinoGame(BaccaratScreen, 'baccarat', 'baccarat') },
  { id: 'threecard', cat: 0, name: 'Three Card', icon: '♦♦♦', tag: 'ante · pair plus', stat: () => profile.stats.tcpRounds, unit: 'hands', go: () => startCasinoGame(ThreeCardScreen, 'threecard', 'three card poker') },
  { id: 'war', cat: 0, name: 'Casino War', icon: 'A > K', tag: 'high card · war', stat: () => profile.stats.warRounds, unit: 'hands', go: () => startCasinoGame(WarScreen, 'war', 'casino war') },
  { id: 'videopoker', cat: 0, name: 'Video Poker', icon: 'J+', tag: 'jacks or better 9/6', stat: () => profile.stats.vpRounds, unit: 'hands', go: () => startCasinoGame(VideoPokerScreen, 'videopoker', 'video poker') },
  { id: 'sicbo', cat: 0, name: 'Sic Bo', icon: '⚂⚄⚅', tag: 'three dice · big/small', stat: () => profile.stats.sicboRounds, unit: 'rolls', go: () => startCasinoGame(SicBoScreen, 'sicbo', 'sic bo') },
  { id: 'wheel', cat: 0, name: 'Big Wheel', icon: '★48×', tag: 'spin for up to 48×', stat: () => profile.stats.wheelRounds, unit: 'spins', go: () => startCasinoGame(WheelScreen, 'wheel', 'big wheel') },
  { id: 'dragontiger', cat: 0, name: 'Dragon Tiger', icon: 'D vs T', tag: 'one card each', stat: () => profile.stats.dtRounds, unit: 'hands', go: () => startCasinoGame(DragonTigerScreen, 'dragontiger', 'dragon tiger') },
  { id: 'reddog', cat: 0, name: 'Red Dog', icon: '5 ? 9', tag: 'land in between', stat: () => profile.stats.reddogRounds, unit: 'hands', go: () => startCasinoGame(RedDogScreen, 'reddog', 'red dog') },
  { id: 'derby', cat: 0, name: 'Derby', icon: '▟▀ 1', tag: 'horse racing · new odds', stat: () => profile.stats.derbyRounds, unit: 'races', go: () => startCasinoGame(DerbyScreen, 'derby', 'derby') },
  { id: 'slots', cat: 1, name: 'Slots', icon: '7 7 7', tag: '12 machines · jackpot', stat: () => profile.stats.slotRounds, unit: 'spins', go: () => slotLobby() },
  { id: 'crash', cat: 1, name: 'Crash', icon: '➚ 2.0×', tag: 'cash out in time', stat: () => profile.stats.crashRounds, unit: 'rounds', go: () => startCasinoGame(CrashScreen, 'crash', 'crash') },
  { id: 'plinko', cat: 1, name: 'Plinko', icon: '• ● •', tag: 'drop balls · 170×', stat: () => profile.stats.plinkoRounds, unit: 'balls', go: () => startCasinoGame(PlinkoScreen, 'plinko', 'plinko') },
  { id: 'dice', cat: 1, name: 'Dice', icon: '⚀ ⚅', tag: 'pick your odds', stat: () => profile.stats.diceRounds, unit: 'rolls', go: () => startCasinoGame(DiceScreen, 'dice', 'dice') },
  { id: 'cases', cat: 1, name: 'Vault Cases', icon: '▼ ■■■ ▲', tag: 'up to 20× the case', stat: () => profile.stats.casesRounds, unit: 'cases', go: () => startCasinoGame(CaseScreen, 'cases', 'vault cases') },
  { id: 'limbo', cat: 1, name: 'Limbo', icon: '▲ 2.0×', tag: 'pick a multiplier', stat: () => profile.stats.limboRounds, unit: 'rounds', go: () => startCasinoGame(LimboScreen, 'limbo', 'limbo') },
  { id: 'mines', cat: 1, name: 'Mines', icon: '◆ ✸', tag: 'cash out before boom', stat: () => profile.stats.minesRounds, unit: 'rounds', go: () => startCasinoGame(MinesScreen, 'mines', 'mines') },
  { id: 'hilo', cat: 1, name: 'Hi-Lo', icon: '▲ ▼', tag: 'higher or lower', stat: () => profile.stats.hiloRounds, unit: 'rounds', go: () => startCasinoGame(HiLoScreen, 'hilo', 'hi-lo') },
  { id: 'keno', cat: 1, name: 'Keno', icon: '80', tag: 'pick up to 10', stat: () => profile.stats.kenoRounds, unit: 'draws', go: () => startCasinoGame(KenoScreen, 'keno', 'keno') },
  { id: 'tower', cat: 1, name: 'Tower', icon: '▦ ▲', tag: 'climb · dodge the traps', stat: () => profile.stats.towerRounds, unit: 'climbs', go: () => startCasinoGame(TowerScreen, 'tower', 'tower') },
  { id: 'scratch', cat: 1, name: 'Scratchers', icon: '░$░', tag: '3 tickets · up to 1,000×', stat: () => profile.stats.scratchRounds, unit: 'tickets', go: () => startCasinoGame(ScratchScreen, 'scratch', 'scratchers') },
];
const CASINO_CATS = ['Table games', 'Instant games'];

class CasinoLobby {
  constructor() {
    this.cat = cfg.casinoCat === 1 ? 1 : 0;
    this.sel = 0;
    const last = this.games().findIndex(g => g.id === cfg.casinoLast);
    if (last > 0) this.sel = last;
  }
  games() { return CASINO_GAMES.filter(g => g.cat === this.cat); }
  setCat(c) { this.cat = c; this.sel = 0; cfg.casinoCat = c; click(); }
  extras() { return [['● Public games', () => setScreen(new PublicLobby())], ['Blackjack with friends', () => bjOnlineMenu()], ['Back', () => mainMenu()]]; }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now(), games = this.games();
    // casino carpet: deep burgundy with a faint diamond weave that slowly shimmers
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = ((x >> 1) + y) % 6 === 0 || ((x >> 1) - y + 600) % 6 === 0;
      const glow = 0.5 + 0.5 * Math.sin(now / 1400 + x / 9 + y / 5);
      cv.set(x, y, d ? '·' : ' ', mix([90, 30, 55], [150, 70, 60], glow * 0.5), mix([20, 8, 18], [34, 12, 26], (y / H) * 0.6 + glow * 0.15));
    }
    // marquee sign with chasing bulbs
    const title = 'C  A  S  I  N  O', sw = Math.min(W - 4, title.length + 18), sx = Math.round(W / 2 - sw / 2), sh = 5;
    cv.fill(sx, 0, sw, sh, [28, 10, 20]);
    const step = Math.floor(now / 140);
    const bulb = (x, y, k) => cv.set(x, y, '●', (k + step) % 3 === 0 ? [255, 236, 170] : (k + step) % 3 === 1 ? [255, 170, 60] : [120, 60, 30], [28, 10, 20], true);
    let k = 0;
    for (let x = sx; x < sx + sw; x += 2) { bulb(x, 0, k); bulb(sx + sw - 1 - (x - sx), sh - 1, k + 40); k++; }
    for (let y = 1; y < sh - 1; y++) { bulb(sx, y, 90 - y); bulb(sx + sw - 1, y, 60 + y); }
    cv.center(1, title, mix(T.gold, [255, 255, 255], T.still ? 0.3 : 0.25 + 0.25 * Math.sin(now / 300)), [28, 10, 20], true);
    cv.center(2, `Bankroll $${fmt(profile.bankroll)}`, [255, 230, 160], [28, 10, 20], true);
    const labels = CASINO_CATS.map((c, i) => ` ${i + 1} ${c} (${CASINO_GAMES.filter(g => g.cat === i).length}) `);
    let tx = Math.round(W / 2 - (labels.reduce((a, l) => a + l.length, 0) + 2) / 2);
    labels.forEach((l, i) => {
      const on = i === this.cat;
      const w = cv.text(tx, 3, l, on ? [20, 10, 10] : [210, 190, 200], on ? T.gold : [60, 24, 44], true);
      screen.addHot(tx, 3, w, null, () => this.setCat(i));
      tx += w + 2;
    });
    // tiles
    const day = Math.floor(Date.now() / 864e5), featured = CASINO_GAMES[day % CASINO_GAMES.length].id;
    const cols = W >= 100 ? 4 : 3, gap = 2, y0 = sh + 1;
    const tw = Math.floor((Math.min(W, 124) - 4 - gap * (cols - 1)) / cols);
    const rows = Math.ceil(games.length / cols);
    const th = Math.max(4, Math.min(8, Math.floor((H - y0 - 5) / rows) - 1));
    const x0 = Math.round(W / 2 - (cols * tw + gap * (cols - 1)) / 2);
    games.forEach((g, i) => {
      const c = i % cols, r = Math.floor(i / cols), x = x0 + c * (tw + gap), y = y0 + r * (th + 1);
      if (y + th > H - 4) return;
      const on = i === this.sel, acc = GAME_HUE[g.id] || T.gold;
      const bg = on ? mix([24, 22, 44], acc, 0.18) : [16, 14, 28];
      cv.fill(x + 1, y + 1, tw, th, [8, 4, 10]); // drop shadow
      cv.fill(x, y, tw, th, bg);
      const band = th >= 6 ? 2 : 1;
      for (let j = 0; j < band; j++) for (let xx = 0; xx < tw; xx++) {
        const sh2 = 0.35 + 0.25 * Math.sin(xx / 3 + now / (on ? 180 : 900));
        cv.set(x + xx, y + j, ' ', null, mix(mix([10, 8, 16], acc, on ? 0.75 : 0.45), [255, 255, 255], on ? sh2 * 0.15 : 0));
      }
      const bandBg = mix([10, 8, 16], acc, on ? 0.75 : 0.45);
      cv.text(Math.round(x + tw / 2 - g.icon.length / 2), y + band - 1, g.icon, on ? [255, 255, 255] : [235, 235, 240], bandBg, true);
      if (g.id === featured) cv.text(x + tw - 9, y, ' ★ TODAY ', [30, 16, 0], T.gold, true);
      cv.text(x + 2, y + band, g.name.slice(0, tw - 4), on ? [255, 255, 255] : [215, 215, 225], bg, true);
      if (th - band >= 3) cv.text(x + 2, y + band + 1, g.tag.slice(0, tw - 4), on ? [200, 200, 215] : [140, 140, 160], bg);
      const st = g.stat();
      const badge = st ? `${fmt(st)} ${g.unit}` : ' NEW ';
      const byy = y + th - (th >= 6 ? 2 : 1);
      if (on) {
        // glowing frame on the sides and bottom (the colour band is the top)
        const fc = mix(acc, [255, 255, 255], 0.3 + 0.25 * Math.sin(now / 170));
        for (let j = band; j < th - 1; j++) { cv.set(x, j + y, '│', fc, bg); cv.set(x + tw - 1, j + y, '│', fc, bg); }
        if (th >= 6) {
          cv.set(x, y + th - 1, '╰', fc, bg); cv.set(x + tw - 1, y + th - 1, '╯', fc, bg);
          for (let xx = 1; xx < tw - 1; xx++) cv.set(x + xx, y + th - 1, '─', fc, bg);
        } else { cv.set(x, y + th - 1, '│', fc, bg); cv.set(x + tw - 1, y + th - 1, '│', fc, bg); }
        cv.text(x + tw - 9, byy, ' PLAY ▶ ', [20, 10, 10], acc, true);
      }
      cv.text(x + 2, byy, badge, st ? [150, 150, 170] : [10, 30, 10], st ? bg : AC.ok, !st);
      for (let j = 0; j < th; j++) screen.addHot(x, y + j, tw, null, () => { this.sel = i; this.key('enter'); });
    });
    // selected game strip + extra buttons
    const by = Math.min(H - 3, y0 + rows * (th + 1));
    const g = games[this.sel];
    if (g) cv.center(by, `${g.name} · ${g.tag}${g.id === featured ? ' · ★ featured game today' : ''}`, mix(GAME_HUE[g.id] || T.gold, [255, 255, 255], 0.45), null, true);
    const extra = this.extras();
    let bx = Math.round(W / 2 - extra.reduce((a, [l]) => a + l.length + 5, 0) / 2);
    extra.forEach(([label, fn], k) => {
      const on = this.sel === games.length + k;
      const w = cv.text(bx, by + 1, ` ${label} `, on ? [20, 10, 10] : T.white, on ? T.gold : [60, 24, 44], true);
      screen.addHot(bx, by + 1, w, null, fn);
      bx += w + 3;
    });
    cv.center(H - 1, 'Tab section · arrows choose · Enter play · Esc back', [150, 120, 140]);
    this.cols = cols;
  }
  key(k) {
    const games = this.games(), n = games.length + this.extras().length, c = this.cols || 3;
    if (k === 'tab') return this.setCat(1 - this.cat);
    if (k === '1' || k === '2') return this.setCat(+k - 1);
    if (k === 'right') this.sel = (this.sel + 1) % n;
    else if (k === 'left') this.sel = (this.sel + n - 1) % n;
    else if (k === 'down') this.sel = this.sel >= games.length ? this.sel : Math.min(games.length, this.sel + c);
    else if (k === 'up') this.sel = this.sel >= games.length ? games.length - 1 : Math.max(0, this.sel - c);
    else if (k === 'escape' || k === 'q') return mainMenu();
    else if (k === 'home') this.sel = 0;
    else if (k === 'enter' || k === 'space') {
      select();
      if (this.sel < games.length) { cfg.casinoLast = games[this.sel].id; return games[this.sel].go(); }
      return this.extras()[this.sel - games.length][1]();
    } else return;
    click();
  }
}

function casinoMenu() { sound.menuTrack(menuSong()); setScreen(new CasinoLobby()); }

function slotLobby() {
  setScreen(new SlotLobby({
    profile,
    onBack: casinoMenu,
    onPick: m => (m.kind === 'classic' ? startCasinoGame(SlotsScreen, 'slots', 'slot machine') : startCasinoGame(VideoSlotScreen, 'slots', 'slot machine', { machine: m })),
  }));
}

// Coach table: free chips, the coach on every decision, and the hand waits for you
function startCoached() {
  remember('coach', 'coach', 'Coach table');
  const conn = new SoloConnection(soloOpts({ bots: Math.min(5, cfg.bots), startingChips: cfg.startingChips, smallBlind: cfg.smallBlind, onGuestBeaten: null }));
  const C = require('./coach'), lv = academy ? C.LEVEL_NAME[C.levelOf(academy.rating)] : 'Beginner';
  setScreen(new GameScreen(conn, { kind: 'coach', coach: true, venue: 'quick', tableName: `Coach Table · ${lv}`, leaveLabel: 'Back to main menu' }));
}

function startQuick() {
  remember('quick', 'quick', 'Practice table');
  // free chips: knocking out a special guest here pays nothing real
  const conn = new SoloConnection(soloOpts({ bots: cfg.bots, startingChips: cfg.startingChips, smallBlind: cfg.smallBlind, onGuestBeaten: null }));
  setScreen(new GameScreen(conn, { kind: 'quick', venue: 'quick', tableName: 'Practice Table', leaveLabel: 'Back to main menu' }));
}

// $2,500,000 → 2.5M, $1,000,000,000 → 1B (keeps high-roller menus readable)
function short(n) {
  const u = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : null;
  if (!u) return fmt(n);
  const v = n / u[0];
  return (Number.isInteger(v) ? v : +v.toFixed(1)) + u[1];
}
function careerMenu() {
  checkSecretCasinos();
  const open = CAREER_TABLES.filter(t => !t.secret), hidden = CAREER_TABLES.filter(t => t.secret);
  const found = hidden.filter(secretOpen).length;
  const items = open.map(t => ({
    label: `${t.name}`,
    right: () => `${short(t.sb)}/${short(t.sb * 2)} · buy-in $${short(t.buyIn)}`,
    hint: () => (profile.bankroll >= Math.max(t.need, t.buyIn) ? t.blurb : `Locked: you need a $${fmt(Math.max(t.need, t.buyIn))} bankroll`),
    locked: () => profile.bankroll < Math.max(t.need, t.buyIn),
    lockText: () => `Need $${fmt(Math.max(t.need, t.buyIn))} bankroll (you have $${fmt(profile.bankroll)})`,
    action: () => startCareer(t),
  }));
  items.push({ label: `── Hidden casinos · ${found}/${hidden.length} found ──`, hint: 'Get better (Academy skill rating or level) to find them', locked: () => true, lockText: () => 'Get better to find them', action() {} });
  for (const t of hidden) items.push(secretOpen(t) ? {
    label: `✦ ${t.name}`,
    right: () => (TRAITS[t.id] ? `${TRAITS[t.id].icon} ${TRAITS[t.id].name} · $${fmt(t.buyIn)}` : `buy-in $${fmt(t.buyIn)}`),
    hint: () => (profile.bankroll >= t.buyIn ? (TRAITS[t.id] ? `${TRAITS[t.id].name}: ${TRAITS[t.id].short}` : t.blurb) : `Locked: you need a $${fmt(t.buyIn)} bankroll`),
    locked: () => profile.bankroll < t.buyIn,
    lockText: () => `Need $${fmt(t.buyIn)} bankroll (you have $${fmt(profile.bankroll)})`,
    action: () => startCareer(t),
  } : { label: '? ? ?', right: 'hidden', hint: () => secretNeed(t), locked: () => true, lockText: () => secretNeed(t), action() {} });
  runDaily();
  if (profile.bankroll + profile.inPlay < START_BANKROLL) {
    const ms = profile.msToMidnight();
    items.push({ label: 'Daily top-up to $10,000', right: () => `in ${Math.floor(ms / 3600000)}h ${Math.floor(ms / 60000) % 60}m`, hint: 'Under $10,000 at midnight? You get topped back up to $10,000 the next day', locked: () => true, lockText: () => 'Tops up after midnight. Meanwhile, try the free Turbo Freeroll', action() {} });
  }
  items.push({ label: 'Back', action: pokerMenu });
  setScreen(new Menu('CASH GAMES', items, { back: pokerMenu, width: 60, footer: () => `Bankroll $${fmt(profile.bankroll)} · winnings are saved automatically` }));
}

function startCareer(t) {
  remember('career', t.id, t.name);
  // hidden casinos and the top rooms get the synthwave track
  if (require('./game/traits').TRAITS[t.id] || t.id === 'yacht' || t.tour) sound.setTrack('neon');
  const buy = t.buyIn;
  profile.bankroll -= buy; profile.inPlay = buy; profile.save();
  if (t.id === 'yacht') profile.unlock('yacht');
  if (t.tour) profile.unlock('tour_' + t.id);
  const conn = new SoloConnection(soloOpts(applyTrait(t.id, { bots: 5, startingChips: buy, smallBlind: t.sb, botStyles: t.styles, venue: t.id })));
  const startBank = profile.bankroll + buy;
  let lastSaved = -1;
  const mode = {
    kind: 'career', venue: t.id, tableName: t.name, leaveLabel: 'Cash out & leave',
    onView(v) {
      const me = v.you >= 0 && v.seats[v.you];
      if (!me) return;
      if (v.status === 'hand_done' || v.status === 'waiting') {
        const stack = me.chips;
        if (stack !== lastSaved) { lastSaved = stack; profile.inPlay = stack; profile.checkBankroll(); profile.save(); }
      } else if (me.chips < lastSaved) {
        // chips you put in the pot are saved as gone right away: closing the game
        // mid-hand (or the browser tab) forfeits them, like leaving a real table
        lastSaved = me.chips; profile.inPlay = me.chips; profile.save();
      }
    },
    rebuyLabel: () => (profile.bankroll >= buy ? `Rebuy $${fmt(buy)} (bank $${fmt(profile.bankroll)})` : 'Not enough bankroll to rebuy'),
    onRebuy(g) {
      const me = g.me();
      if (!me || me.chips > 0) return;
      // all-in mid-hand also shows 0 chips: the table would refuse, so don't take the money
      if (me.inHand && g.view.status !== 'hand_done') { g.flash('You can rebuy once this hand is over'); return; }
      if (profile.bankroll < buy) { g.flash('Not enough bankroll. Cash out to the career menu'); return; }
      profile.bankroll -= buy; profile.inPlay = buy; lastSaved = buy; profile.save();
      g.conn.send({ t: 'rebuy' });
    },
    onLeave(me) {
      const stack = me ? me.chips : 0;
      profile.bankroll += stack; profile.inPlay = 0; profile.checkBankroll(); profile.save();
      const delta = profile.bankroll - startBank;
      setScreen(new Message('Cashed out', [
        [`You leave ${t.name} with $${fmt(stack)}`, T.white, true],
        [`Session: ${delta >= 0 ? '+' : ''}${fmt(delta)}`, delta >= 0 ? T.green : T.red, true],
        [`Bankroll: $${fmt(profile.bankroll)}`, T.gold, true],
      ], mainMenu, { color: delta >= 0 ? T.green : T.gold }));
    },
  };
  setScreen(new GameScreen(conn, mode));
}

function sngMenu() {
  const sv = profile.savedTourney, svTier = sv && tierFromRef(sv.ref);
  const resumeItem = svTier ? [{ label: '▶ Resume saved tournament', right: `${svTier.name} · ${savedChips(sv)} chips`, hint: 'Pick up where you left off. The save is used up when you resume it', action: () => resumeSng() }] : [];
  const items = resumeItem.concat(SNG_TIERS.map((t, i) => ({
    label: t.name,
    right: () => `buy-in $${fmt(t.buyIn)} · 1st $${fmt(t.buyIn * SNG_PAYOUT[0])}`,
    hint: () => (profile.bankroll >= t.buyIn ? `6 players · 1,500 chips · blinds rise every ${i >= 3 ? 6 : 8} hands · top 3 paid` : `Locked: you need $${fmt(t.buyIn)}`),
    locked: () => profile.bankroll < t.buyIn,
    lockText: () => `Need $${fmt(t.buyIn)} (you have $${fmt(profile.bankroll)})`,
    action: () => startSng(Object.assign({ venue: `sng-${i}`, ref: { kind: 'sng', i } }, t), i >= 3 ? 6 : 8),
  })));
  for (const sp of SPIN_TIERS) items.push({
    label: sp.label, right: () => `buy-in $${fmt(sp.buyIn)} · ${Math.max(0, sp.max - spinsToday(sp))} left today`,
    hint: () => `3 players · hyper-turbo · winner takes 2x to 1000x: up to $${fmt(sp.buyIn * 1000)}!`,
    locked: () => profile.bankroll < sp.buyIn || spinsToday(sp) >= sp.max,
    lockText: () => (spinsToday(sp) >= sp.max ? 'Daily limit reached: back tomorrow' : `Need $${fmt(sp.buyIn)} (you have $${fmt(profile.bankroll)})`),
    action: () => startSpin(sp),
  });
  for (const b of BOUNTY_TIERS) items.push({
    label: b.name, right: () => `buy-in $${fmt(b.buyIn)} · $${fmt(b.bounty)} per knockout`,
    hint: () => `6 players · every player you knock out pays you $${fmt(b.bounty)} on the spot · top 3 also paid`,
    locked: () => profile.bankroll < b.buyIn, lockText: () => `Need $${fmt(b.buyIn)}`,
    action: () => startSng(Object.assign({ venue: 'bounty', ref: { kind: 'bounty', i: BOUNTY_TIERS.indexOf(b) } }, b), 7),
  });
  items.push({ label: 'Turbo Freeroll', right: 'free · 1st $1,000', hint: 'No buy-in. Blinds rise every 4 hands. Great when you are broke', action: () => startSng(FREEROLL(), 4) });
  items.push({ label: '♛ Tournament record', right: () => `${profile.stats.sngWins} won · ${tourney().played || profile.stats.sngPlayed} played`, hint: 'Your wins, cashes, profit, biggest Spin and bounties', action: () => setScreen(new TourneyRecord(sngMenu)) });
  items.push({ label: 'Back', action: pokerMenu });
  setScreen(new Menu('TOURNAMENTS', items, { back: pokerMenu, width: 62, footer: () => `Bankroll $${fmt(profile.bankroll)} · prizes 1st ×3 · 2nd ×1.8 · 3rd ×1.2` }));
}

function bestTable() {
  const ok = CAREER_TABLES.filter(t => secretOpen(t) && profile.bankroll >= Math.max(t.need, t.buyIn) && profile.bankroll >= t.buyIn * 3).sort((a, b) => a.sb - b.sb);
  return ok.length ? ok[ok.length - 1] : (profile.bankroll >= CAREER_TABLES[0].buyIn ? CAREER_TABLES[0] : null);
}

// Spin & Go: the prize multiplier is revealed by a spinning wheel before the cards fly.
// Expected prize is ~2.8x the buy-in across 3 players (like a real site's rake), so
// grinding Spin & Gos loses slowly on average unless you genuinely out-play the bots.
// prize multipliers and their chances (adds up to 1). 2x used to be 78%: it felt like every spin was $2K
const SPIN_TABLE = [[2, 0.55], [3, 0.27], [4, 0.12], [5, 0.04], [10, 0.017], [25, 0.0024], [100, 0.0005], [1000, 0.0001]];
const SPIN_TIERS = [
  { id: 'spin', label: 'Spin & Go jackpot', title: 'S P I N   &   G O', buyIn: 1000, max: 25, venue: 'spin', color: [255, 90, 220] },
  { id: 'spin25k', label: '◆ High Roller Spin', title: 'H I G H   R O L L E R   S P I N', buyIn: 25000, max: 10, venue: 'spin25k', color: [90, 200, 255] },
  { id: 'spin1m', label: '♛ MILLION SPIN', title: 'M I L L I O N   S P I N', buyIn: 1000000, max: 5, venue: 'spin1m', color: [255, 204, 92] },
];
const SPIN_BUYIN = SPIN_TIERS[0].buyIn, SPIN_DAILY_MAX = SPIN_TIERS[0].max;
const BOUNTY_TIERS = [
  { name: 'Bounty Hunter Sit & Go', buyIn: 10000, bounty: 2000, bountyGame: true },
  { name: 'Big Bounty Sit & Go', buyIn: 250000, bounty: 50000, bountyGame: true },
];
const FREEROLL = () => ({ name: 'Turbo Freeroll', venue: 'freeroll', buyIn: 0, freeroll: 1000, ref: { kind: 'freeroll' } });
const spinTier = (sp, mult) => ({ name: `${sp.id === 'spin' ? 'Spin & Go' : sp.id === 'spin1m' ? 'Million Spin' : 'High Roller Spin'} ×${mult}`, venue: sp.venue, buyIn: sp.buyIn, prepaid: true, spin: true, spinTier: sp.id, prize: sp.buyIn * mult, players: 3, ref: { kind: 'spin', id: sp.id, mult } });
// A saved tournament stores only which tournament it was. Prizes are rebuilt here from the game's
// own tables, so editing a save can't turn a $1,000 Spin into a jackpot.
function tierFromRef(ref) {
  if (!ref || typeof ref !== 'object') return null;
  if (ref.kind === 'sng' && SNG_TIERS[ref.i]) return Object.assign({ venue: `sng-${ref.i}`, ref: { kind: 'sng', i: ref.i } }, SNG_TIERS[ref.i]);
  if (ref.kind === 'bounty' && BOUNTY_TIERS[ref.i]) return Object.assign({ venue: 'bounty', ref: { kind: 'bounty', i: ref.i } }, BOUNTY_TIERS[ref.i]);
  if (ref.kind === 'freeroll') return FREEROLL();
  const sp = ref.kind === 'spin' && SPIN_TIERS.find(x => x.id === ref.id);
  if (sp && SPIN_TABLE.some(([m]) => m === ref.mult)) return spinTier(sp, ref.mult);
  return null;
}
const savedChips = sv => { const h = sv && sv.snap && sv.snap.seats && sv.snap.seats.find(x => x.hero); return h ? fmt(h.chips) : '?'; };
function resumeSng() {
  const sv = profile.savedTourney, tier = sv && tierFromRef(sv.ref);
  profile.savedTourney = null; profile.save(); // used up now, whatever happens next
  if (!tier || ![3, 4, 6, 7, 8].includes(sv.handsPerLevel)) { toast('Saved tournament could not be loaded', 'The save was damaged, so it was removed', T.red); return sngMenu(); }
  startSng(tier, sv.handsPerLevel, sv);
}
// lifetime tournament numbers (older saves start at zero)
function tourney() {
  const t = profile.stats.tourney || (profile.stats.tourney = {});
  for (const k of ['played', 'wins', 'cashes', 'spent', 'won', 'bounties', 'bountyCash', 'spins', 'bestMult', 'bestPrize', 'millionPlayed', 'millionWins']) if (typeof t[k] !== 'number') t[k] = 0;
  return t;
}
function spinsToday(sp = SPIN_TIERS[0]) {
  const d = new Date().toDateString();
  if (profile.stats.spinDay !== d) { profile.stats.spinDay = d; profile.stats.spinsToday = 0; profile.stats.spinTiers = {}; }
  if (sp.id === 'spin') return profile.stats.spinsToday || 0;
  return (profile.stats.spinTiers && profile.stats.spinTiers[sp.id]) || 0;
}
function startSpin(sp = SPIN_TIERS[0]) {
  if (profile.bankroll < sp.buyIn) { toast(sp.label, `You need $${fmt(sp.buyIn)} to enter`, T.red); return sngMenu(); }
  if (spinsToday(sp) >= sp.max) { toast(sp.label, `Daily limit of ${sp.max} reached. Back tomorrow!`, T.red); return sngMenu(); }
  let r = Math.random(), mult = 2;
  for (const [m, p] of SPIN_TABLE) { if (r < p) { mult = m; break; } r -= p; }
  // Pay the buy-in BEFORE the multiplier is revealed: quitting during the reveal used to
  // let players re-roll for free until they saw x1000.
  profile.bankroll -= sp.buyIn;
  if (sp.id === 'spin') profile.stats.spinsToday++; else { profile.stats.spinTiers = profile.stats.spinTiers || {}; profile.stats.spinTiers[sp.id] = (profile.stats.spinTiers[sp.id] || 0) + 1; }
  const tr = tourney(); tr.spins++; tr.bestMult = Math.max(tr.bestMult, mult); if (sp.id === 'spin1m') { tr.millionPlayed++; profile.unlock('spin_million'); }
  profile.save();
  setScreen(new SpinReveal(mult, () => startSng(spinTier(sp, mult), 3), sp));
}
class SpinReveal {
  constructor(mult, next, sp = SPIN_TIERS[0]) { this.mult = mult; this.next = next; this.sp = sp; this.at = Date.now(); this.done = false; setTimeout(() => this.finish(), sp.id === 'spin1m' ? 4600 : 3600); sound.play('shuffle'); }
  finish() { if (this.done) return; this.done = true; this.next(); }
  draw(cv) {
    backdrop(cv);
    const t = (Date.now() - this.at) / 1000;
    const opts = SPIN_TABLE.map(x => x[0]);
    const settle = Math.min(1, t / 2.6);
    const idx = settle < 1 ? Math.floor(t * (14 - settle * 12)) % opts.length : opts.indexOf(this.mult);
    const shown = opts[idx];
    if (settle < 1 && Math.floor(t * 20) % 2) sound.play('click', { gain: 0.4, minGap: 40 });
    const sp = this.sp, million = sp.id === 'spin1m';
    const w = million ? 52 : 44, h = million ? 11 : 9;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.round(cv.h / 2 - h / 2);
    const bg = million ? [26, 18, 4] : sp.id === 'spin25k' ? [6, 20, 40] : [24, 10, 40];
    // the million spin gets a light show around the box
    if (million && T.animations) for (let i = 0; i < 2 * (w + h); i++) {
      const k = (i + Math.floor(t * 18)) % 6, p = i < w ? [x + i, y - 1] : i < w + h ? [x + w, y + i - w] : i < 2 * w + h ? [x + w - (i - w - h), y + h] : [x - 1, y + h - (i - 2 * w - h)];
      cv.set(p[0], p[1], '●', k === 0 ? [255, 250, 220] : k < 3 ? T.gold : [120, 80, 10]);
    }
    cv.box(x, y, w, h, settle >= 1 ? T.gold : sp.color, bg, 'double');
    cv.center(y + 1, sp.title, sp.color, bg, true, x + w / 2);
    if (million) cv.center(y + h - 2, `buy-in $${fmt(sp.buyIn)} · 3 players · winner takes all`, T.gray, bg, false, x + w / 2);
    cv.center(y + 3, 'prize multiplier', T.gray, bg, false, x + w / 2);
    const big = `×${shown}`;
    cv.center(y + 5, ` ${big} `, settle >= 1 ? [10, 10, 10] : T.white, settle >= 1 ? T.gold : [60, 30, 90], true, x + w / 2);
    if (settle >= 1) { cv.center(y + 7, `Winner takes $${fmt(this.sp.buyIn * this.mult)}!`, T.gold, bg, true, x + w / 2); if (!this.cheered) { this.cheered = true; sound.play(this.mult >= 25 || million ? 'megawin' : this.mult >= 10 ? 'bigwin' : 'win'); } if (this.mult >= 10 && T.animations) confetti(cv, this.at + 2600); }
  }
  key() { if (Date.now() - this.at > 2700) this.finish(); }
  click() { this.key(); }
}

class TourneyRecord {
  constructor(back) { this.back = back; }
  draw(cv) {
    backdrop(cv);
    const tr = tourney(), st = profile.stats, played = Math.max(tr.played, st.sngPlayed);
    const net = tr.won - tr.spent, itm = played ? Math.round((Math.max(tr.cashes, st.sngCashes) / played) * 100) : 0;
    const roi = tr.spent ? Math.round((net / tr.spent) * 100) : 0;
    const rows = [
      ['Tournaments played', fmt(played), T.white], ['Wins', fmt(st.sngWins), T.gold], ['In the money', `${fmt(Math.max(tr.cashes, st.sngCashes))} (${itm}%)`, T.green],
      ['Buy-ins paid', `$${fmt(tr.spent)}`, T.gray], ['Prizes won', `$${fmt(tr.won)}`, T.gold],
      ['Profit', `${net >= 0 ? '+' : '-'}$${fmt(Math.abs(net))}  (ROI ${roi >= 0 ? '+' : ''}${roi}%)`, net >= 0 ? T.green : T.red],
      ['Biggest prize', tr.bestPrize ? `$${fmt(tr.bestPrize)}` : '-', T.gold], ['Spins played', fmt(tr.spins), T.white],
      ['Best Spin multiplier', tr.bestMult ? `×${tr.bestMult}` : '-', T.magenta],
      ['Million Spins', `${fmt(tr.millionPlayed)} played · ${fmt(tr.millionWins)} won`, T.gold],
      ['Bounties collected', `${fmt(tr.bounties)} · $${fmt(tr.bountyCash)}`, T.cyan],
    ];
    const w = Math.min(cv.w - 4, 62), { x, y } = centerBox(cv, w, rows.length + 5, '♛ TOURNAMENT RECORD', T.gold);
    rows.forEach(([k, v, c], i) => {
      cv.text(x + 3, y + 2 + i, k, [180, 185, 200], BOX_BG);
      cv.text(x + w - 3 - [...v].length, y + 2 + i, v, c, BOX_BG, true);
      for (let d = x + 4 + k.length; d < x + w - 4 - [...v].length; d += 2) cv.set(d, y + 2 + i, '·', [60, 64, 84], BOX_BG);
    });
    cv.center(y + rows.length + 3, 'ROI = profit ÷ buy-ins · counted since v2.39', T.dim, BOX_BG, false, x + w / 2);
    cv.center(cv.h - 1, 'Esc back', T.dim);
  }
  key(k) { if (k === 'escape' || k === 'enter' || k === 'q' || k === 'left') { click(); this.back(); } }
}

function startSng(tier, handsPerLevel, resume) {
  // a resumed tournament was paid for (and counted) when it first started
  if (!resume) {
    if (!tier.prepaid) profile.bankroll -= tier.buyIn;
    { const tr = tourney(); tr.played++; tr.spent += tier.buyIn || 0; }
    profile.stats.sngPlayed++; profile.event('sngPlayed'); profile.save();
  }
  sound.setTrack('neon');
  const nBots = (tier.players || 6) - 1, startChips = tier.spin ? 500 : 1500;
  const conn = new SoloConnection(soloOpts({ bots: nBots, startingChips: startChips, smallBlind: 10, tournament: { levels: SNG_LEVELS, handsPerLevel, entrants: nBots + 1 }, botStyles: ['rock', 'shark', 'maniac', 'pro', 'station', 'nit', 'bluffer', 'whale'], restore: resume ? resume.snap : null, restoreChips: (nBots + 1) * startChips }));
  if (resume && !conn.restored) { conn.close(); toast('Saved tournament could not be loaded', "Its chips didn't add up, so it was removed", T.red); return sngMenu(); }
  let settled = null, lowStack = Infinity, lastChips = null, kos = 0, koHand = -1, savedQuit = false;
  if (resume) { kos = resume.kos | 0; lowStack = resume.lowStack > 0 ? resume.lowStack : Infinity; lastChips = Array.isArray(resume.lastChips) ? resume.lastChips : null; koHand = resume.koHand != null ? resume.koHand : -1; }
  // bounty games: placements pay less, the rest is paid out as knockouts
  const payMult = tier.bountyGame ? 0.6 : 1;
  const prizeFor = place => tier.bountyGame ? Math.round(tier.buyIn * payMult * (SNG_PAYOUT[place - 1] || 0)) : tier.spin ? (place === 1 ? tier.prize : 0) : (tier.freeroll ? (place === 1 ? tier.freeroll : place === 2 ? Math.round(tier.freeroll * 0.4) : 0) : Math.round(tier.buyIn * (SNG_PAYOUT[place - 1] || 0)));
  const settle = place => {
    if (settled) return settled;
    const prize = prizeFor(place);
    profile.bankroll += prize; profile.earned(prize - (tier.buyIn || 0)); // the buy-in counts as money spent
    { const tr = tourney(); tr.won += prize; if (prize > 0) tr.cashes++; if (place === 1) tr.wins++; tr.bestPrize = Math.max(tr.bestPrize, prize);
      if (place === 1 && tier.spinTier === 'spin1m') { tr.millionWins++; profile.unlock('spin_million_win'); } }
    if (place <= 3 && prize > 0) { profile.stats.sngCashes++; profile.unlock('sng_itm'); profile.event('sngCash'); }
    if (place === 4) profile.unlock('h_bubble');
    if (place === 1 && lowStack < 300) profile.unlock('h_comeback_sng');
    if (place === 1) { profile.stats.sngWins++; profile.unlock('sng_win'); if (profile.stats.sngWins >= 5) profile.unlock('sng_5'); profile.addXp(50); }
    else profile.addXp(place <= 3 ? 20 : 5);
    profile.checkBankroll(); profile.save();
    settled = { place, prize };
    sound.play(place === 1 ? (tier.spin && prize >= tier.buyIn * 10 ? 'megawin' : 'bigwin') : prize > 0 ? 'win' : 'bust');
    return settled;
  };
  const mode = {
    kind: 'sng', venue: tier.venue || 'sng-0', tableName: tier.name, leaveLabel: 'Forfeit tournament',
    // Save & quit: only between hands, one save slot, used up on resume (so it can't be used to replay hands)
    extraPause: g => (tier.ref ? [{ label: 'Save & quit tournament', hint: 'Come back later from Tournaments. Works between hands', action: () => {
      const snap = g.conn.table && g.conn.table.snapshot();
      if (!snap) { toast('Finish this hand first', 'You can save between hands', T.gold); sound.play('error'); return; }
      const replaced = !!profile.savedTourney;
      profile.savedTourney = { ref: tier.ref, handsPerLevel, snap, kos, lowStack: lowStack === Infinity ? 0 : lowStack, lastChips, koHand, savedAt: Date.now() };
      profile.save(); savedQuit = true;
      toast('Tournament saved', replaced ? 'Resume it from Tournaments · your older save was forfeited' : 'Resume it any time from Tournaments', T.green);
      g.closePause(); g.exit(false);
    } }] : []),
    hud: tier.bountyGame ? `BOUNTY $${fmt(tier.bounty)} per knockout · 1st $${fmt(prizeFor(1))} · 2nd $${fmt(prizeFor(2))} · 3rd $${fmt(prizeFor(3))}` : tier.spin ? `JACKPOT $${fmt(tier.prize)} · winner takes all` : `Prize pool · 1st $${fmt(prizeFor(1))} · 2nd $${fmt(prizeFor(2))}${prizeFor(3) ? ` · 3rd $${fmt(prizeFor(3))}` : ''}`,
    onView(v) {
      const me = v.you >= 0 && v.seats[v.you];
      if (me && v.status === 'hand_done') lowStack = Math.min(lowStack, me.chips);
      // a knockout: at the end of a hand an opponent who had chips has none, and you won chips
      if (tier.bountyGame && me && v.status === 'hand_done' && v.handNo !== koHand) {
        koHand = v.handNo;
        const now = v.seats.map(s => (s ? s.chips : 0));
        if (lastChips && now[v.you] > lastChips[v.you]) {
          // only players you knocked out: you won a pot they were in (not just any side pot)
          const pots = (v.result && v.result.pots) || [];
          const out = now.filter((c, i) => i !== v.you && c === 0 && lastChips[i] > 0 && pots.some(p => !p.uncalled && (p.eligible || []).includes(i) && p.winners.includes(v.you))).length;
          if (out) {
            const pay = tier.bounty * out; kos += out; profile.bankroll += pay; profile.earned(pay); profile.event('bountyKO', out);
            const tr = tourney(); tr.bounties += out; tr.bountyCash += pay; profile.save();
            toast(out > 1 ? `DOUBLE KNOCKOUT!` : 'KNOCKOUT!', `+$${fmt(pay)} bounty · ${kos} this tournament`, T.gold); sound.play('cashout', { minGap: 0 });
            if (kos >= 3) profile.unlock('bounty_3');
          }
        }
        lastChips = now;
      }
      if (v.finished) settle(v.finished.place);
    },
    drawFinish(cv, L, v) {
      const s = settled || settle(v.finished.place);
      if (s.place === 1) confetti(cv, v.finished.at);
      const w = Math.min(cv.w - 4, 50), h = 9;
      const { x, y } = centerBox(cv, w, h, s.place === 1 ? 'CHAMPION!' : 'TOURNAMENT OVER', s.place === 1 ? T.gold : s.prize ? T.green : T.red);
      cv.center(y + 2, `You finished ${ordinal(s.place)} of ${v.finished.of}`, T.white, BOX_BG, true, x + w / 2);
      cv.center(y + 3, s.prize ? `Prize: $${fmt(s.prize)}` : 'Out of the money', s.prize ? T.gold : T.gray, BOX_BG, true, x + w / 2);
      cv.center(y + 4, `Bankroll: $${fmt(profile.bankroll)}`, T.gray, BOX_BG, false, x + w / 2);
      let bx = x + 5;
      bx += button(cv, bx, y + 6, 'Enter', 'Main menu', T.gold, true, BOX_BG);
      button(cv, bx, y + 6, 'R', 'Play again', T.green, tier.buyIn <= profile.bankroll, BOX_BG);
    },
    finishKey(k, g) {
      if (k === 'enter' || k === 'escape') g.exit(true);
      else if ((k === 'r' || k === 'R') && profile.bankroll >= tier.buyIn) { g.exited = true; g.conn.close(); g.tracker.endSession(); if (tier.spin) startSpin(SPIN_TIERS.find(x => x.id === tier.spinTier) || SPIN_TIERS[0]); else startSng(tierFromRef(tier.ref) || tier, handsPerLevel); }
    },
    onLeave(me, g, forced) {
      if (savedQuit) return sngMenu();
      if (!settled && !(g.view && g.view.finished)) toast('Tournament forfeited', tier.buyIn ? `Buy-in of $${fmt(tier.buyIn)} lost` : 'Better luck next time', T.red);
      if (!forced || settled) mainMenu(); else mainMenu();
    },
  };
  setScreen(new GameScreen(conn, mode));
}

const PUBLIC_NAMES = { OPEN: 'Beginner Table', MIDS: 'Main Event', HIGH: 'High Rollers' };
function startOnline(url, room, { listed = false } = {}) {
  const conn = new OnlineConnection(url, { name: cfg.name || 'Player', room, settings: { startingChips: cfg.startingChips, smallBlind: cfg.smallBlind, listed } });
  const pub = PUBLIC_NAMES[room];
  if (pub || listed) sound.setTrack('neon');
  setScreen(new GameScreen(conn, { kind: 'online', venue: pub ? 'public' : 'private', tableName: pub || (listed ? `${cfg.name || 'Player'}'s table` : null), leaveLabel: 'Leave table', onLeave: () => { if (lanServer) { lanServer.close(); lanServer = null; } mainMenu(); } }));
}

let lanServer = null;
function lanIPs() { return Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address); }
async function hostLan() {
  try {
    if (!lanServer) lanServer = await require('./net/server').startServer({ port: 7777, quiet: true });
  } catch (e) {
    setScreen(new Message('Could not host', [`Port 7777 is busy (${e.code || e.message}).`, 'Is another game already hosting on this computer?'], onlineMenu));
    return;
  }
  const ips = lanIPs();
  setScreen(new Message('Hosting on your network', [
    'Your table is live on this computer!', '',
    'Friends on the same Wi-Fi run:',
    [`  ${SHARE_CMD} lan ${ips[0] || 'YOUR-IP'}`, T.cyan, true],
    ips.length > 1 ? `  (other addresses: ${ips.slice(1).join(', ')})` : '', '',
    'Then they enter the room code shown on your table.',
  ], () => startOnline('ws://localhost:7777', null)));
}

function joinPrompt(url, back) {
  setScreen(new Prompt('Enter the room code', '', code => startOnline(url, code.toUpperCase()), back, { upper: true, max: 6, spaces: false, title: 'Join a table' }));
}


// ── Public games lobby: live list of open tables (from the server's /api/tables) ──
const httpOf = url => String(url).replace(/^ws(s?):\/\//, 'http$1://').replace(/\/+$/, '');
class PublicLobby {
  constructor() { this.sel = 0; this.tables = null; this.online = 0; this.err = null; this.at = 0; this.busy = false; this.url = config.serverUrl(cfg, cliServer); this.refresh(); }
  refresh() {
    if (this.busy || typeof fetch !== 'function') { if (typeof fetch !== 'function') this.err = 'Needs Node 18+ for the live list'; return; }
    this.busy = true; this.at = Date.now();
    fetch(httpOf(this.url) + '/api/tables', { signal: AbortSignal.timeout(4000) }).then(r => r.json()).then(j => {
      this.tables = j.tables || []; this.online = j.online || 0; this.err = null;
    }).catch(() => { this.err = "Can't reach the game server right now"; }).finally(() => { this.busy = false; screen.invalidate(); });
  }
  rows() { return [...(this.tables || []), { create: true }, { back: true }]; }
  draw(cv) {
    backdrop(cv);
    if (Date.now() - this.at > 4000) this.refresh(); // live: the list updates every few seconds
    const pulse = Math.sin(Date.now() / 300) > 0;
    cv.center(1, 'P U B L I C   G A M E S', T.gold, null, true);
    cv.center(2, this.err ? this.err : this.tables ? `${pulse ? '●' : '○'} ${this.online} ${this.online === 1 ? 'player' : 'players'} online right now · tables update live` : 'Finding tables…', this.err ? AC.bad : [150, 220, 170]);
    const rows = this.rows(), w = Math.min(cv.w - 4, 76), x = Math.round(cv.w / 2 - w / 2);
    let y = 4;
    const cardH = 3, maxCards = Math.max(2, Math.floor((cv.h - y - 6) / (cardH + 1)));
    const off = clamp(this.sel - maxCards + 1, 0, Math.max(0, rows.length - maxCards));
    rows.slice(off, off + maxCards).forEach((t, k) => {
      const i = k + off, on = i === this.sel, bg = on ? AC.hi : AC.panel;
      cv.fill(x, y, w, cardH, bg);
      if (on) for (let yy = y; yy < y + cardH; yy++) cv.text(x, yy, '▌', T.gold, bg, true);
      if (t.create) {
        cv.text(x + 3, y + 1, '+  Open your own public table', on ? T.gold : T.white, bg, true);
        cv.text(x + w - 30, y + 1, 'anyone online can join it', [150, 160, 185], bg);
      } else if (t.back) {
        cv.text(x + 3, y + 1, '←  Back', on ? T.gold : [190, 195, 210], bg, true);
      } else {
        const icon = t.kind === 'bj' ? '♠21' : t.fixed ? '♣' : '★';
        const live = t.players > 0;
        cv.text(x + 3, y, `${icon}  ${t.name}`, on ? T.gold : T.white, bg, true);
        const stakes = t.kind === 'bj' ? `$${fmt(t.chips)} table chips` : `blinds ${fmt(t.sb)}/${fmt(t.bb)} · $${fmt(t.chips)} stack`;
        cv.text(x + w - stakes.length - 2, y, stakes, T.gold, bg);
        cv.text(x + 3, y + 1, t.blurb || '', [150, 160, 185], bg);
        const who = live ? (t.names && t.names.length ? `${t.names.join(', ')}` : `${t.players} playing`) : 'Empty: bots are keeping the seats warm';
        cv.text(x + 3, y + 2, (live ? (pulse ? '● ' : '○ ') : '· ') + who.slice(0, w - 26), live ? AC.ok : [120, 125, 140], bg, live);
        const seats = `${t.seats}/${t.max} seats`;
        cv.text(x + w - seats.length - 2, y + 2, seats, [170, 180, 200], bg);
      }
      screen.addHot(x, y, w, null, () => { if (this.sel === i) this.key('enter'); else { this.sel = i; click(); } });
      y += cardH + 1;
    });
    cv.center(cv.h - 3, 'Table chips only: your career bankroll is never at risk', [130, 140, 160]);
    cv.center(cv.h - 1, '↑↓ choose · Enter sit down · R refresh · Esc back', T.dim);
  }
  key(k) {
    const rows = this.rows();
    if (k === 'up') { this.sel = (this.sel - 1 + rows.length) % rows.length; click(); }
    else if (k === 'down') { this.sel = (this.sel + 1) % rows.length; click(); }
    else if (k === 'r' || k === 'R') { this.at = 0; this.refresh(); }
    else if (k === 'escape' || k === 'q') onlineMenu();
    else if (k === 'enter' || k === 'space') {
      const t = rows[this.sel]; select();
      if (t.back) onlineMenu();
      else if (t.create) startOnline(this.url, null, { listed: true });
      else if (t.kind === 'bj') startBJOnline(t.code);
      else startOnline(this.url, t.code);
    }
  }
}

function onlineMenu() {
  const url = config.serverUrl(cfg, cliServer);
  setScreen(new Menu('PLAY ONLINE', [
    { label: '● Public games', right: 'live', hint: '3 always-open poker tables, public blackjack and player tables · no code needed', action: () => setScreen(new PublicLobby()) },
    { label: 'Quick join (Beginner Table)', hint: 'Sit down with anyone who is online right now', action: () => startOnline(url, 'OPEN') },
    { label: 'Create a private table', hint: 'Get a room code to share with friends', action: () => startOnline(url, null) },
    { label: 'Join with a room code', hint: 'Your friend sees the code on their table', action: () => joinPrompt(url, onlineMenu) },
    { label: 'Blackjack with friends', hint: 'Public or private blackjack tables', action: () => bjOnlineMenu() },
    ...(process.env.HOLDEM_REMOTE ? [] : [
      { label: 'Host on my Wi-Fi (LAN)', hint: 'No internet needed: friends on your network connect to you', action: hostLan },
      { label: 'Join a LAN game by IP', hint: "Use the address shown on the host's screen", action: () => setScreen(new Prompt('Host IP address (e.g. 192.168.1.20)', '', ip => joinPrompt(config.serverUrl(cfg, ip), onlineMenu), onlineMenu, { title: 'LAN game', spaces: false })) },
    ]),
    { label: 'Back', action: mainMenu },
  ], { back: mainMenu, width: 52, footer: process.env.HOLDEM_REMOTE ? 'Share the room code: friends join the same way you did' : `server: ${url}` }));
}

// Supporter Pack: redeem a code from the website (cosmetics only, never chips)
function supporterScreen() {
  if (profile.supporter) {
    return setScreen(new Message('★ Supporter', ['You are a Mini Poker Supporter. Thank you!', '', 'Your 4 felts and 4 card backs are in', 'Profile → Unlockables, and a ★ shows next', 'to your name on the leaderboards.'], profileMenu, { color: T.gold }));
  }
  setScreen(new Prompt('Enter your Supporter code (MP-XXXX-XXXX-XXXX)', '', code => redeemCode(code), profileMenu, { upper: true, max: 17, spaces: false, title: 'Supporter Pack', hint: 'Get one at mini-poker.up.railway.app' }));
}
function redeemCode(code) {
  if (typeof fetch !== 'function') return setScreen(new Message('Supporter Pack', ['Redeeming needs a newer Node.js (18+).'], profileMenu));
  setScreen(new Message('Supporter Pack', ['Checking your code…'], profileMenu));
  fetch(httpBase() + '/redeem', { method: 'POST', body: JSON.stringify({ id: myId(), code }), signal: AbortSignal.timeout(8000) })
    .then(r => r.json()).then(r => {
      if (!r.ok) { sound.play('error'); return setScreen(new Message("Code didn't work", [r.error || 'Unknown error', '', 'Check the code and try again.'], supporterScreen, { color: T.red })); }
      profile.supporter = true; profile.save(); submitScore(true);
      sound.play('megawin', { minGap: 0 });
      toast('★ SUPPORTER UNLOCKED', '4 felts + 4 card backs · Profile → Unlockables', T.gold);
      setScreen(new Message('★ Thank you!', ["You're now a Mini Poker Supporter.", '', 'Equip your new felts & card backs in', 'Profile → Unlockables.'], profileMenu, { color: T.gold }));
    }).catch(() => setScreen(new Message('Offline?', ["Couldn't reach the server. Try again in a moment."], profileMenu, { color: T.red })));
}
// Card Studio: get a one-time code to log in on the website and design your player card
// ── crews: players who wear the same tag. Join, start or leave one right here ──
let myCrewTag = '';
const crewPost = body => fetch(httpBase() + '/api/crew', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ id: myId() }, body)), signal: AbortSignal.timeout(8000) }).then(r => r.json());
// every crew needs its invite code: ask for it, then try again with it
function crewCodePrompt(tag, color, back) {
  setScreen(new Prompt(`Invite code for [${tag}]:`, '', v => setCrew(tag, color, back, { code: v }), back,
    { title: `⚷ Join crew [${tag}]`, upper: true, spaces: false, max: 6, hint: 'Ask someone in the crew for the 6-letter code' }));
}
function setCrew(tag, color, back, opts = {}) {
  setScreen(new Message('Crew', ['One moment…'], back));
  crewPost({ tag, tagColor: color, code: opts.code, private: opts.private === true })
    .then(r => {
      if (!r.ok && r.private && !opts.code) return crewCodePrompt(tag, color, back);
      if (!r.ok) return setScreen(new Message('Crew', [r.error || "Couldn't change your crew.", '', r.private ? 'Check the code with the captain and try again.' : 'Try again in a moment.'], back, { color: T.red }));
      const cr = r.crew || {};
      if (cr.captain && cr.code && !opts.code) { myCrewTag = r.tag; submitScore(true); return setScreen(new Message(`★ Crew [${r.tag}] · ${cr.private ? '⊘ private' : '◎ public'}`, [`You started the crew [${r.tag}].`, '', `Invite code: ${cr.code}`, '', 'Players need this code to join.', cr.private ? 'Only you can see it.' : 'Every member can see it and share it.', 'Find it again any time in Profile → Crew.'], back, { color: T.gold })); }
      myCrewTag = r.tag; sound.play(r.tag ? 'achievement' : 'select', { minGap: 0 });
      submitScore(true);
      setScreen(new Message(r.tag ? `★ Crew [${r.tag}]` : 'Crew', r.tag
        ? [`You're in crew [${r.tag}]!`, '', 'Your tag now shows next to your name on every leaderboard,', 'and your chips count toward the crew on the Crews board.', '', cr.code ? `Invite code: ${cr.code} (friends need it to join)` : 'Ask your captain for the invite code to bring friends.']
        : ['You left your crew.', '', 'Join or start another any time from Profile → Crew.'], back, { color: T.gold }));
    }).catch(() => setScreen(new Message('Offline?', ["Couldn't reach the server. Try again in a moment."], back, { color: T.red })));
}
function crewMenu() {
  if (typeof fetch !== 'function') return setScreen(new Message('Crew', ['Crews need a newer Node.js (18+).'], profileMenu));
  if (cfg.online === false) return setScreen(new Message('Crew', ['Crews live on the leaderboard server.', '', 'Turn on Settings → Online features to join one.'], profileMenu));
  setScreen(new Message('Crew', ['Loading crews…'], profileMenu));
  fetchBoard().then(d => {
    myCrewTag = (d && d.myTag) || '';
    const crews = (d && d.crews) || [];
    const pickPrivacy = tag => setScreen(new Menu(`NEW CREW [${tag}]`, [
      { label: '◎ Public crew', hint: 'Joining needs the invite code; every member can see and share it', action: () => setCrew(tag, null, crewMenu) },
      { label: '⊘ Private crew', hint: 'Joining needs the invite code; only you (the captain) can see it', action: () => setCrew(tag, null, crewMenu, { private: true }) },
      { label: 'Back', action: crewMenu },
    ], { back: crewMenu, width: 56, footer: 'You can switch between public and private later' }));
    const create = () => setScreen(new Prompt('Your crew tag (2 to 4 letters or numbers):', '', v => pickPrivacy(v.toUpperCase().replace(/[^A-Z0-9]/g, '')), crewMenu,
      { title: 'Start a crew', upper: true, spaces: false, max: profile.supporter ? 5 : 4, hint: 'Pick a tag, then choose public or private' }));
    const info = (d && d.myCrewInfo) || null;
    const captainAct = action => crewPost({ action }).then(r => {
      if (!r.ok) return setScreen(new Message('Crew', [r.error || "Couldn't change that."], crewMenu, { color: T.red }));
      setScreen(new Message(`Crew [${r.tag}]`, [r.private ? 'Your crew is private (⊘): only you see the code.' : 'Your crew is public (◎): every member sees the code.', '', `Invite code: ${r.code}`, '', 'Players need it to join. A new code stops the old one working.'], crewMenu, { color: T.gold }));
    }).catch(() => setScreen(new Message('Offline?', ["Couldn't reach the server. Try again in a moment."], crewMenu, { color: T.red })));
    const captainItems = info && info.captain ? [
      info.private
        ? { label: '◎ Make crew public', right: `code ${info.code || '?'}`, hint: 'Every member will see the invite code and can share it', action: () => captainAct('public') }
        : { label: '⊘ Make crew private', right: `code ${info.code || '?'}`, hint: 'Only you will see the invite code', action: () => captainAct('private') },
      { label: 'New invite code', hint: 'The old code stops working', action: () => captainAct('newcode') },
    ] : [];
    const joinCode = () => setScreen(new Prompt('Crew tag to join:', '', v => { const t = v.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (t) crewCodePrompt(t, null, crewMenu); }, crewMenu,
      { title: 'Join with a code', upper: true, spaces: false, max: 5, hint: 'Then type the invite code the captain gave you' }));
    const items = [
      ...captainItems,
      ...crews.filter(g => g.tag !== myCrewTag).slice(0, 8).map(g => ({ label: `${g.private ? '⊘' : '◎'} Join [${g.tag}]`, right: `${g.members} member${g.members === 1 ? '' : 's'} · $${fmt(g.bankroll)}`, hint: `Needs its invite code · top player: ${g.captain} · average level ${g.avgLevel}`, action: () => crewCodePrompt(g.tag, g.tagColor, crewMenu) })),
      { label: '⚷ Join with an invite code', hint: 'Type a crew tag, then the code a member gave you', action: joinCode },
      { label: myCrewTag ? 'Start a different crew' : 'Start a new crew', hint: 'Pick a tag: friends who type the same tag join you', action: create },
      ...(myCrewTag ? [{ label: `Leave [${myCrewTag}]`, hint: 'Take your tag off. Your chips leave the crew total', action: () => setCrew('', null, crewMenu) }] : []),
      { label: 'Crew perks', right: () => (profile.crew ? `+${Math.round(profile.crewXp() * 100)}% XP` : 'join to get them'), hint: () => crewPerks(), action: () => setScreen(new Message('Crew perks', ['While you are in a crew:', '', '  +5% XP on everything, +1% for each extra member (up to +10%)', '  A free lucky spin and super spin every day (crews of 2 or more)', '  Achievements: Band Together, Squad Goals', '  The Crew Colors chip set (Profile → Unlockables → Chips)', '', 'Perks are XP and spins, never straight chips.'], crewMenu, { color: T.cyan })) },
      { label: 'Crews leaderboard', hint: 'Every crew, ranked by the chips of all its members', action: () => { const s = new LeaderboardScreen(crewMenu); s.tab = LB_TABS.findIndex(t => t[0] === 'crews'); setScreen(s); } },
      { label: 'Back', action: profileMenu },
    ];
    const mine = d && d.myCrew;
    setScreen(new Menu(myCrewTag ? `CREW [${myCrewTag}]${info ? (info.private ? ' ⊘' : ' ◎') : ''}${mine ? ` · #${mine.rank}` : ''}${info && info.captain ? ' · captain' : ''}` : 'CREWS', items, { back: profileMenu, width: 60,
      footer: myCrewTag && mine ? `[${myCrewTag}]: ${mine.crew.members} member${mine.crew.members === 1 ? '' : 's'} · $${fmt(mine.crew.bankroll)} together` : crews.length ? 'Join a crew below, or start your own' : 'No crews yet: start the first one!' }));
  }).catch(() => setScreen(new Message('Offline?', ["Couldn't reach the leaderboard. Try again in a moment."], profileMenu, { color: T.red })));
}

function cardStudio() {
  const site = httpBase().replace(/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/, 'https://mini-poker.up.railway.app');
  if (typeof fetch !== 'function') return setScreen(new Message('Card Studio', ['The Card Studio needs a newer Node.js (18+).'], profileMenu));
  setScreen(new Message('Card Studio', ['Getting your login code…'], profileMenu));
  submitScore(true); // so the website knows your latest unlocks
  fetch(httpBase() + '/api/link/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: myId(), name: cfg.name || 'Player' }), signal: AbortSignal.timeout(8000) })
    .then(r => r.json()).then(r => {
      if (!r.ok) return setScreen(new Message('Card Studio', [r.error || "Couldn't get a code.", '', 'Try again in a moment.'], profileMenu, { color: T.red }));
      sound.play('notify');
      setScreen(new Message('★ Card Studio', [
        'Design your player card: a clan tag, colors, an emblem,', 'and the felts & card backs you have unlocked.', '',
        'Go to   ' + site + '/studio', '', 'and enter this code:', '',
        '            ' + r.code.split('').join(' '), '',
        'The code works once, for the next 10 minutes.', 'Your tag then shows on every leaderboard.',
      ], () => { syncSupporter(); profileMenu(); }, { color: T.gold }));
    }).catch(() => setScreen(new Message('Offline?', ["Couldn't reach the server. Try again in a moment."], profileMenu, { color: T.red })));
}
// restore Supporter status after a reinstall (the server remembers it by player id)
function syncSupporter() {
  if (typeof fetch !== 'function' || profile.supporter) return;
  bgFetch(httpBase() + '/supporter?id=' + encodeURIComponent(myId()), { signal: AbortSignal.timeout(5000) })
    .then(r => r.json()).then(d => { if (d && d.supporter && !profile.supporter) { profile.supporter = true; profile.save(); toast('★ Supporter restored', 'Your exclusive cosmetics are back', T.gold); } }).catch(() => {});
}

function runDaily() {
  for (const [title, text] of profile.dailyCheck()) { toast(title, text, T.green); sound.play('win', { gain: 0.6 }); }
}

class Intro {
  constructor(next) { this.next = next; this.at = Date.now(); this.done = false; setTimeout(() => this.finish(), T.animations ? 1900 : 0); setTimeout(() => sound.play('shuffle', { gain: 0.7 }), 150); }
  finish() { if (this.done) return; this.done = true; this.next(); }
  draw(cv) {
    backdrop(cv);
    const t = (Date.now() - this.at) / 1000;
    const ty = Math.max(1, Math.floor(cv.h / 2 - 7));
    if (t > 0.25) drawTitle(cv, ty);
    const cards = [14, 13, 12, 11, 10].map(r => ({ r, s: 0 })); // one suit: it's a royal flush, not just a straight
    cards.forEach((c, i) => {
      const k = Math.min(1, Math.max(0, (t - 0.35 - i * 0.12) / 0.35));
      if (k <= 0) return;
      const e = 1 - Math.pow(1 - k, 3);
      const x = Math.round(cv.w / 2 - 3 + (i - 2) * 8 * e), y = Math.round(ty + 7 + (1 - e) * 6);
      drawCard(cv, x, y, k < 0.7 ? null : c, 'lg', { glow: k >= 1 && t > 1.3 });
    });
    if (t > 1.2) cv.center(ty + 14, 'R O Y A L   F L U S H', mix(T.gold, [255, 255, 255], 0.3 + 0.3 * Math.sin(t * 6)), null, true);
  }
  key() { this.finish(); }
  click() { this.finish(); }
}

// ───────────────────────────── Poker Academy ─────────────────────────────
const ACAD = require('./academy');
let academy = null;
const AC = { panel: [18, 22, 40], hi: [40, 46, 84], ok: [80, 220, 120], bad: [255, 95, 95], fire: [255, 150, 60], ice: [140, 210, 255] };
function wrapText(str, w) {
  const out = [];
  for (const para of String(str).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) { if ((line + ' ' + word).trim().length > w) { if (line) out.push(line); line = word; } else line = (line + ' ' + word).trim(); }
    out.push(line);
  }
  return out;
}
function streakText() { const n = academy.liveStreak(); return n ? `✦ ${n}-day streak` : '✦ start a streak'; }
function academyHeader(cv, y) {
  const a = academy, s = a.s, w = Math.min(cv.w - 2, 96), x = Math.round(cv.w / 2 - w / 2);
  cv.center(y, 'P O K E R   A C A D E M Y', T.gold, null, true);
  const st = a.liveStreak(), today = s.history.length && s.history[s.history.length - 1];
  const prevDay = s.history.length > 1 ? s.history[s.history.length - 2][1] : 800;
  const delta = today && today[0] === new Date().toLocaleDateString('en-CA') ? a.rating - prevDay : 0;
  cv.fill(x, y + 2, w, 3, AC.panel);
  const third = Math.floor(w / 3);
  cv.text(x + 2, y + 2, st ? `✦ ${st} day streak` : '✦ no streak yet', st ? AC.fire : T.gray, AC.panel, true);
  cv.text(x + 2, y + 3, s.freezes ? `❄ ${s.freezes} streak freeze${s.freezes > 1 ? 's' : ''}` : `best ${s.best} days`, s.freezes ? AC.ice : T.dim, AC.panel);
  const rl = `Rating ${a.rating}${a.provisional ? '?' : ''}`;
  cv.text(x + third + 1, y + 2, rl, T.white, AC.panel, true);
  const dv = a.division();
  cv.text(x + third + 2 + rl.length, y + 2, a.provisional ? 'provisional' : dv.name, a.provisional ? T.gray : T.gold, AC.panel, true);
  cv.text(x + third + 1, y + 3, delta ? `${delta > 0 ? '▲ +' : '▼ '}${delta} today · peak ${Math.round(s.peak)}` : `peak ${Math.round(s.peak)}`, delta > 0 ? AC.ok : delta < 0 ? AC.bad : T.dim, AC.panel);
  if (!a.provisional) { const bw = Math.max(6, third - 4), f = Math.round(dv.frac * bw); cv.text(x + third + 1, y + 4, '━'.repeat(f), T.gold, AC.panel); cv.text(x + third + 1 + f, y + 4, '━'.repeat(bw - f), [60, 60, 80], AC.panel); const lbl = ` ${dv.next - a.rating} to ${dv.nextName}`; if (third > lbl.length + 8) cv.text(x + third + 1 + bw - lbl.length, y + 4, lbl, T.dim, AC.panel); }
  else cv.text(x + third + 1, y + 4, `${Math.max(0, Math.ceil((s.rd - ACAD.PROVISIONAL_RD) / 12))} more answers to get placed`, T.dim, AC.panel);
  const gx = x + third * 2 + 1, gw = w - third * 2 - 3;
  cv.text(gx, y + 2, s.day.hit ? 'Daily goal ✓' : `Daily goal ${s.day.axp}/${s.goal} XP`, s.day.hit ? AC.ok : T.white, AC.panel, true);
  bar(cv, gx, y + 3, Math.max(6, gw), s.day.axp / s.goal, T.orange, T.gold);
  return y + 6;
}

class AcademyHome {
  constructor() { this.sel = 0; this.tutorialId = null; }
  items() {
    const a = academy, s = a.s, next = a.nextLesson(), hotd = a.hotdDone(), fy = a.forYou(), mist = a.realQuestions(99).length;
    const it = [];
    if (next) it.push({ label: `${s.lessons[LESSONS0().id] ? "Continue" : "Start"}: ${next.title}`, color: T.white, right: `Unit ${next.unit + 1}`, hint: `${ACAD.UNITS[next.unit].name} · ${ACAD.SKILLS[next.skill].name}`, go: () => startLesson(next) });
    for (const l of fy) if (l !== next) it.push({ label: `★ For you: ${l.title}`, right: ACAD.SKILLS[l.skill].name, hint: 'Your play shows a leak here, so this lesson was moved up for you', color: T.gold, go: () => startLesson(l) });
    it.push({ label: 'Daily workout', right: s.day.q >= 8 ? `${s.day.q} answered today` : '8 questions', hint: 'Adaptive: targets your weakest skills at your rating, plus spots from your own hands', go: () => startQuiz({ title: 'Daily workout', questions: academy.workout(8), kind: 'workout' }) });
    it.push({ label: 'Hand of the day', right: hotd ? (hotd.ok ? '✓ solved' : '✗ missed') : 'new · +$2,500', hint: 'One tough spot, the same for every player today', go: () => { if (hotd) { toast('Hand of the day', 'Come back tomorrow for a new one', T.cyan); return; } startQuiz({ title: 'Hand of the day', questions: [academy.handOfTheDay()], kind: 'hotd' }); } });
    if (mist) it.push({ label: 'Hands from your games', right: `${mist} to review`, hint: 'Real decisions the coach flagged while you played. Can you find the better play?', go: () => startQuiz({ title: 'Your hands', questions: academy.realQuestions(8), kind: 'real' }) });
    if (s.review.length) it.push({ label: 'Review mistakes', right: `${s.review.length}`, hint: 'Questions you missed come back until you get them right', go: () => startQuiz({ title: 'Mistake review', questions: academy.reviewQuestions(), kind: 'review' }) });
    it.push({ label: '♟ Skill report', right: `${a.accuracy() != null ? a.accuracy() + '% accuracy' : 'new'}`, hint: 'How your rating is earned: every graded decision, your accuracy, and where you leak', go: () => { const back = () => academyMenu(); setScreen(new SkillReport(back)); } });
    it.push({ label: 'Course map', right: `${Object.keys(s.lessons).length}/${LESSONS0.all.length} lessons`, hint: '9 units, from hand rankings to tournaments and the mental game', go: () => setScreen(new CourseMap()) });
    it.push({ label: 'Practice a skill', right: 'unlimited', hint: 'Endless drills for one skill', go: () => setScreen(new SkillPicker()) });
    {
      const hidden = CAREER_TABLES.filter(t => t.secret), found = hidden.filter(secretOpen).length;
      const next = hidden.filter(t => !secretOpen(t) && t.secret.rating).sort((x, y) => x.secret.rating - y.secret.rating)[0];
      it.push({ label: 'Hidden casinos', right: `${found}/${hidden.length} found`, hint: next ? `Next one opens at a ${next.secret.rating} skill rating (you: ${a.rating}${a.provisional ? '?' : ''})` : 'You found every skill casino!', go: careerMenu });
    }
    it.push({ label: 'Poker words', right: ACAD.GLOSSARY.length + ' words', hint: 'Button, river, outs… every poker word in plain English', go: () => setScreen(new GlossaryScreen(this)) });
    it.push({ label: 'Your play style', right: a.style().label, hint: 'What the coach has learned from watching your hands', go: () => setScreen(new StyleScreen()) });
    it.push({ label: 'Daily goal', right: `${s.goal} XP`, hint: '←/→ to change. Casual 10 · Regular 30 · Serious 50 · Insane 100', adj: d => { const v = [10, 30, 50, 100]; s.goal = v[clamp(v.indexOf(s.goal) + d, 0, 3)] || 30; academy.save(); }, go: () => this.items().find(i => i.adj).adj(1) });
    it.push({ label: 'Back', go: mainMenu });
    return it;
  }
  draw(cv) {
    backdrop(cv);
    let y = academyHeader(cv, cv.h < 30 ? 0 : 1);
    const st = academy.style(), leak = academy.leakList()[0];
    cv.center(y, `Style: ${st.label}${st.hands >= 20 ? ` · ${st.hands} hands analysed` : ''}`, [170, 200, 255]);
    y++;
    if (leak) { cv.center(y, `Leak: ${leak.text} (${Math.round(leak.rate * 100)}% of the time) · your course adapts to fix it`.slice(0, cv.w - 2), AC.bad); }
    y += 2;
    const items = this.items(); this.sel = clamp(this.sel, 0, items.length - 1);
    const wide = cv.w >= 100, w = Math.min(wide ? 56 : cv.w - 4, 60), x = wide ? Math.round(cv.w / 2 - 48) : Math.round(cv.w / 2 - w / 2);
    const step = cv.h - y > items.length * 2 + 3 ? 2 : 1;
    items.forEach((it, i) => {
      const on = i === this.sel, bg = on ? AC.hi : null;
      if (on) { cv.fill(x, y, w, 1, bg); cv.text(x + 1, y, '▶', T.gold, bg, true); }
      cv.text(x + 3, y, it.label.slice(0, w - 20), it.color || (on ? T.white : [175, 180, 195]), bg, on);
      if (it.right) cv.text(x + w - it.right.length - 1, y, it.right, on ? T.gold : T.goldDim, bg, on);
      screen.addHot(x, y, w, null, () => { this.sel = i; this.key('enter'); });
      y += step;
    });
    if (wide) skillPanel(cv, x + w + 4, academyHeader.top || (cv.h < 30 ? 9 : 10), Math.min(34, cv.w - (x + w + 6)));
    const it = items[this.sel];
    if (it && it.hint) cv.center(cv.h - 2, it.hint.slice(0, cv.w - 2), T.gray);
    cv.center(cv.h - 1, '↑↓ choose · Enter start · Esc back', T.dim);
  }
  key(k) {
    const items = this.items();
    if (k === 'up' || k === 'k') { this.sel = (this.sel + items.length - 1) % items.length; click(); }
    else if (k === 'down' || k === 'j' || k === 'tab') { this.sel = (this.sel + 1) % items.length; click(); }
    else if ((k === 'left' || k === 'right') && items[this.sel].adj) { items[this.sel].adj(k === 'left' ? -1 : 1); click(); }
    else if (k === 'enter' || k === 'space') { select(); items[this.sel].go(); }
    else if (k === 'escape' || k === 'q') { click(); mainMenu(); }
  }
}
function LESSONS0() { return ACAD.LESSONS[0]; }
LESSONS0.all = ACAD.LESSONS;

function skillPanel(cv, x, y, w) {
  if (w < 24) return;
  const s = academy.s, wk = academy.weakness();
  const tight = cv.h - y < 23;
  cv.text(x, y, 'SKILLS', T.gold, null, true); y += tight ? 1 : 2;
  for (const [id, sk] of Object.entries(ACAD.SKILLS)) {
    const k = s.skills[id], r = k && k.n ? Math.round(k.r) : null, weak = wk[id] > 0.45 && k && k.n >= 3;
    const nw = tight ? w - 13 : w - 6;
    cv.text(x, y, `${sk.icon} ${sk.name}`.slice(0, nw), weak ? AC.bad : [190, 195, 210]);
    cv.text(x + w - 5, y, r ? String(r).padStart(4) : '  · ', r ? (weak ? AC.bad : T.white) : T.dim, null, true);
    if (tight) bar(cv, x + w - 12, y, 6, r ? (r - 400) / 1600 : 0, T.cyan, T.green);
    else bar(cv, x, y + 1, w - 6, r ? (r - 400) / 1600 : 0, T.cyan, T.green);
    y += tight ? 1 : 2;
  }
}

function startLesson(l) {
  const lv = academy.levelOf(l);
  // first time: the full lesson. Replays: straight to (harder) questions, Duolingo style
  startQuiz({ title: lv ? `${l.title} · Level ${Math.min(lv + 1, ACAD.MAX_LEVEL)}` : l.title, teach: lv ? null : l.teach, questions: academy.lessonQuestions(l), kind: 'lesson', lesson: l });
}
function startQuiz(session) { if (!session.questions.length && !session.teach) { toast('Academy', 'Nothing to review right now', T.cyan); return; } setScreen(new QuizScreen(session)); }

class GlossaryScreen {
  constructor(back) { this.back = back; this.top = 0; }
  draw(cv) {
    backdrop(cv);
    cv.center(1, 'P O K E R   W O R D S', T.gold, null, true);
    cv.center(2, 'Every poker word, in plain English', T.gray);
    const w = Math.min(cv.w - 4, 96), x = Math.round(cv.w / 2 - w / 2), lines = [];
    for (const [word, , meaning] of ACAD.GLOSSARY) {
      lines.push([word, true]);
      for (const l of wrapText(meaning, w - 4)) lines.push(['  ' + l, false]);
    }
    const rows = cv.h - 6;
    this.top = Math.max(0, Math.min(this.top, lines.length - rows));
    lines.slice(this.top, this.top + rows).forEach(([t, head], j) => cv.text(x, 4 + j, t, head ? T.gold : [195, 200, 215], null, head));
    if (lines.length > rows) bar(cv, x, cv.h - 2, w, (this.top + rows) / lines.length, T.cyan, T.cyan);
    cv.center(cv.h - 1, '↑↓ / PgUp PgDn scroll · Esc back', T.dim);
  }
  key(k) {
    if (k === 'up' || k === 'k') this.top--; else if (k === 'down' || k === 'j') this.top++;
    else if (k === 'pageup') this.top -= 10; else if (k === 'pagedown' || k === 'space') this.top += 10;
    else if (k === 'escape' || k === 'enter' || k === 'w' || k === 'q') { click(); setScreen(this.back); }
  }
  wheel(d) { this.top += d * 3; }
}
class QuizScreen {
  constructor(sess) {
    Object.assign(this, { sess, page: sess.teach ? 0 : -1, i: 0, sel: 0, picked: null, ok: 0, combo: 0, bestCombo: 0, rating0: academy.rating, axp: 0, done: null, at: Date.now(), goal0: academy.s.day.hit });
    sound.play('shuffle', { gain: 0.5 });
  }
  get q() { return this.sess.questions[this.i]; }
  draw(cv) {
    backdrop(cv);
    const S = this.sess, w = Math.min(cv.w - 4, 84), x = Math.round(cv.w / 2 - w / 2);
    const n = S.questions.length;
    // top bar: title + progress
    cv.text(x, 1, S.title, T.gold, null, true);
    if (this.page < 0 && !this.done) {
      bar(cv, x + S.title.length + 2, 1, Math.max(8, w - S.title.length - 16), this.i / Math.max(1, n), T.cyan, T.green);
      const c = this.combo >= 2 ? `✦${this.combo} combo` : `${this.i + 1}/${n}`;
      cv.text(x + w - c.length, 1, c, this.combo >= 2 ? AC.fire : T.gray, null, true);
    }
    if (this.done) return this.drawDone(cv, x, w);
    if (this.page >= 0) {
      const lines = S.teach[this.page];
      const h = lines.length + 6, by = Math.max(3, Math.round(cv.h / 2 - h / 2));
      const { x: bx } = centerBox(cv, w, h, `Lesson · ${this.page + 1}/${S.teach.length}`);
      lines.forEach((l, j) => cv.text(bx + 4, by + 2 + j, l.slice(0, w - 8), j === 0 ? T.white : [195, 200, 215], BOX_BG, j === 0));
      cv.center(by + h - 2, this.page + 1 < S.teach.length ? 'Enter: next' : `Enter: start ${n} questions`, T.gold, BOX_BG, true);
      cv.center(cv.h - 1, 'Enter continue · Esc leave', T.dim);
      return;
    }
    const q = this.q;
    let y = 3;
    for (const l of q.prompt) for (const ll of wrapText(l, w)) { cv.center(y++, ll, T.white, null, true); }
    // plain-English meaning of any poker words in the question
    const words = ACAD.glossaryFor(q.prompt, 1);
    if (words.length) { const t = `${words[0][0].split(' (')[0]}: ${words[0][2]}`; cv.center(y, t.length > cv.w - 4 ? t.slice(0, cv.w - 5) + '…' : t, [130, 175, 230]); }
    y++;
    // Scenario questions are shown on a real poker table, drawn by the same code as the game
    const rowW = q.choices.reduce((a, c) => a + c.length + 7, 0);
    const across = rowW <= w;
    const reserve = (across ? 1 : q.choices.length) + 7;
    const th = cv.h - y - reserve;
    let tabled = false;
    if (q.scene && th >= 18) {
      if (!q._view) q._view = ACAD.sceneView(q, cfg.name || 'You');
      if (q._view) {
        const tw = Math.min(cv.w, 120), tx = Math.round(cv.w / 2 - tw / 2);
        const tcv = require('./ui/table').render(q._view, { clockSkew: 0, boardReveal: [], dealStart: 0, handHints: false, showOdds: false, help: ' ', _known: q._known || (q._known = new Set()) }, tw, th);
        for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) { const k = yy * tw + xx; cv.set(tx + xx, y + yy, tcv.ch[k], tcv.fg[k], tcv.bg[k], !!tcv.bold[k]); }
        y += th + 1; tabled = true;
      }
    }
    // blackjack questions get a blackjack table: dealer at the top, you at the bottom
    if (!tabled && q.cards && (q.cards.dealer || q.cards.seen) && th >= 14) { y = this.drawBjTable(cv, y, th, q.cards); tabled = true; }
    if (!tabled && q.cards) y = this.drawCards(cv, y, q.cards) + 1;
    if (across) {
      // one row of buttons, like the action buttons at the table
      let bx = Math.round(cv.w / 2 - rowW / 2);
      q.choices.forEach((c, j) => {
        const on = j === this.sel && this.picked == null, lbl = ` ${j + 1}  ${c} `;
        let bg = on ? AC.hi : AC.panel, fg = on ? T.white : [200, 205, 220];
        if (this.picked != null) { if (j === q.answer) { bg = [24, 70, 40]; fg = AC.ok; } else if (j === this.picked) { bg = [80, 24, 30]; fg = AC.bad; } else fg = T.dim; }
        cv.text(bx, y, lbl + (this.picked != null && j === q.answer ? '✓ ' : this.picked === j && j !== q.answer ? '✗ ' : '  '), fg, bg, true);
        if (this.picked == null) screen.addHot(bx, y, lbl.length + 2, null, () => { this.sel = j; this.key('enter'); });
        bx += lbl.length + 7;
      });
      y += 2;
    }
    // choices
    const cw = Math.min(w, 46), cx = Math.round(cv.w / 2 - cw / 2);
    if (!across) q.choices.forEach((c, j) => {
      const on = j === this.sel && this.picked == null;
      let bg = on ? AC.hi : AC.panel, fg = on ? T.white : [200, 205, 220];
      if (this.picked != null) { if (j === q.answer) { bg = [24, 70, 40]; fg = AC.ok; } else if (j === this.picked) { bg = [80, 24, 30]; fg = AC.bad; } else fg = T.dim; }
      cv.fill(cx, y, cw, 1, bg);
      cv.text(cx + 1, y, `${j + 1}`, T.goldDim, bg, true);
      cv.text(cx + 4, y, c.slice(0, cw - 6), fg, bg, true);
      if (this.picked != null && j === q.answer) cv.text(cx + cw - 2, y, '✓', AC.ok, bg, true);
      if (this.picked === j && j !== q.answer) cv.text(cx + cw - 2, y, '✗', AC.bad, bg, true);
      if (this.picked == null) screen.addHot(cx, y, cw, null, () => { this.sel = j; this.key('enter'); });
      y += cv.h >= 34 && !tabled ? 2 : 1;
    });
    if (this.picked != null) {
      const right = this.picked === q.answer;
      if (!across) y++;
      const d = this.lastDelta || 0;
      void d; cv.center(y++, `${right ? pickPraise(this.combo) : 'Not quite.'}${this.lastAxp ? `   +${this.lastAxp} XP` : ''}`, right ? AC.ok : AC.bad, null, true);
      for (const l of wrapText(q.explain, w - 4).slice(0, Math.max(1, cv.h - y - 2))) cv.center(y++, l, [190, 195, 210]);
      cv.center(cv.h - 1, 'Enter continue', T.gold, null, true);
    } else {
      cv.center(Math.min(y + (across ? 0 : 1), cv.h - 2), `Practice: earns XP and trains this skill · your skill rating only moves at the tables`, [150, 160, 185]);
      cv.center(cv.h - 1, `1-${q.choices.length} or ${across ? '←→' : '↑↓'} + Enter to answer · W poker words · Esc leave`, T.dim);
    }
  }
  drawBjTable(cv, y, th, c) {
    const { Canvas } = require('./ui/screen');
    const tw = Math.min(cv.w, 110), tx = Math.round(cv.w / 2 - tw / 2);
    const tcv = new Canvas(tw, th);
    T.useVenue('blackjack', cfg);
    require('./casino/base').CasinoScreen.prototype.drawFelt.call({}, tcv, th);
    const ink = mix(T.feltCenter, T.gold, 0.55), ink2 = mix(T.feltCenter, [255, 255, 255], 0.35);
    tcv.center(1, 'BLACKJACK PAYS 3 TO 2', ink, null, true);
    tcv.center(2, 'Dealer stands on all 17s', ink2);
    const row = (label, cards, cy, size, color) => {
      const step = size === 'lg' ? 8 : 6, w = cards.length * step - 1;
      const x0 = Math.round(tw / 2 - w / 2);
      tcv.center(cy, label, color, null, true);
      cards.forEach((k, j) => drawCard(tcv, x0 + j * step, cy + 1, k, size));
    };
    const big = th >= 24;
    // the dealer's second card stays face down, like at a real table
    if (c.dealer) row('Dealer', c.dealer.length === 1 ? [c.dealer[0], null] : c.dealer, 4, big ? 'lg' : 'md', T.white);
    if (c.seen) row('Cards dealt since the shuffle', c.seen.slice(0, Math.floor((tw - 10) / 6)), Math.round(th / 2) - 3, 'md', ink2);
    if (c.hole) row('You', c.hole, th - (big ? 8 : 6), big ? 'lg' : 'md', T.cyan);
    T.useVenue(null, cfg);
    for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) { const k = yy * tw + xx; cv.set(tx + xx, y + yy, tcv.ch[k], tcv.fg[k], tcv.bg[k], !!tcv.bold[k]); }
    return y + th + 1;
  }
  drawCards(cv, y, c) {
    const card = (cx, cy, cards) => cards.forEach((k, j) => drawCard(cv, cx + j * 6, cy, k, 'md'));
    const groups = [];
    if (c.dealer) groups.push(['Dealer', c.dealer]);
    if (c.hole) groups.push(['You', c.hole]);
    if (c.villain) groups.push(['Villain', c.villain]);
    if (c.seen) groups.push(['Cards dealt', c.seen]);
    if (c.board && c.board.length) groups.push(['Board', c.board]);
    const widths = groups.map(g => g[1].length * 6 - 1);
    const total = widths.reduce((a, b) => a + b, 0) + (groups.length - 1) * 5;
    let x = Math.round(cv.w / 2 - total / 2);
    groups.forEach(([label, cards], gi) => {
      cv.text(x, y, label, label === 'You' ? T.cyan : label === 'Villain' ? AC.bad : T.gray, null, true);
      card(x, y + 1, cards);
      x += widths[gi] + 5;
    });
    return y + 5;
  }
  drawDone(cv, x, w) {
    const D = this.done, lines = [];
    lines.push([`${D.ok}/${D.n} correct${D.bestCombo >= 3 ? ` · best combo ✦${D.bestCombo}` : ''}`, T.white, true]);
    if (D.stars != null) lines.push([`${'★'.repeat(D.stars)}${'☆'.repeat(3 - D.stars)}  ${['Keep practising', 'Lesson passed', 'Great job', 'Perfect!'][D.stars]}`, T.gold, true]);
    void D.r0; lines.push([`Skill rating ${academy.rating}${academy.provisional ? '?' : ''} · ${academy.provisional ? 'play hands to get placed' : academy.division().name} (changes only at the tables)`, [170, 180, 205]]);
    lines.push([`+${D.axp} Academy XP · today ${academy.s.day.axp}/${academy.s.goal}${academy.s.day.hit ? ' ✓' : ''}`, [190, 200, 220]]);
    if (D.levelUp) lines.push([D.level >= ACAD.MAX_LEVEL ? '♛ LEGENDARY! This lesson is fully mastered' : `▲ Level up! Now level ${D.level} of ${ACAD.MAX_LEVEL}`, AC.fire, true]);
    else if (this.sess.kind === 'lesson' && D.stars < 2 && D.level) lines.push(['Get 2+ stars to level this lesson up', [170, 180, 200]]);
    if (D.chips) lines.push([`Reward: +$${fmt(D.chips)} chips${D.xp ? ` · +${D.xp} XP` : ''}`, T.gold, true]);
    if (D.goal) lines.push([`Daily goal reached! ${streakText()} · +$${fmt(D.goal.chips)}`, AC.fire, true]);
    const h = lines.length + 6, by = Math.round(cv.h / 2 - h / 2);
    if (D.goal || D.stars === 3) confetti(cv, this.done.at);
    const { x: bx } = centerBox(cv, Math.min(w, 64), h, this.sess.kind === 'lesson' ? 'Lesson complete' : 'Session complete', D.goal ? AC.fire : T.gold);
    lines.forEach(([t, c, b], j) => cv.text(bx + 4, by + 2 + j, t.slice(0, 58), c, BOX_BG, b));
    cv.center(by + h - 2, 'Enter: back to the Academy · R: go again', T.gold, BOX_BG, true);
  }
  finish() {
    const S = this.sess, n = S.questions.length;
    const D = { ok: this.ok, n, bestCombo: this.bestCombo, r0: this.rating0, r1: academy.rating, axp: this.axp, at: Date.now() };
    const goalBefore = this.goal0;
    if (S.kind === 'lesson') { const r = academy.finishLesson(S.lesson, this.ok, n); Object.assign(D, { stars: r.stars, chips: r.chips, xp: r.xp, level: r.level, levelUp: r.levelUp }); }
    if (S.kind === 'hotd') { const ok = this.ok === 1; academy.finishHotd(ok); if (ok) D.chips = 2500; }
    if (!goalBefore && academy.s.day.hit) D.goal = { chips: 1000 + Math.min(30, academy.s.streak) * 250 };
    D.r1 = academy.rating; D.axp = this.axp + (S.kind === 'lesson' ? 10 : 0);
    if (academy.rating >= 1500 && !academy.provisional) profile.unlock('acad_shark');
    checkSecretCasinos();
    this.done = D;
    sound.play(D.goal || D.stars === 3 ? 'jackpot' : this.ok >= n * 0.6 ? 'bigwin' : 'cashout');
    submitScore(true);
  }
  key(k) {
    if (this.done) {
      if (k === 'r' && this.sess.kind !== 'hotd') { const S = this.sess; if (S.kind === 'lesson') return startLesson(S.lesson); return startQuiz(Object.assign({}, S, { questions: S.kind === 'workout' ? academy.workout(8) : S.kind === 'practice' ? academy.practice(S.skill) : S.kind === 'real' ? academy.realQuestions(8) : academy.reviewQuestions() })); }
      if (k === 'enter' || k === 'escape' || k === 'space') { click(); setScreen(new AcademyHome()); }
      return;
    }
    if (k === 'escape') { click(); setScreen(new AcademyHome()); return; }
    if (k === 'w') { click(); setScreen(new GlossaryScreen(this)); return; }
    if (this.page >= 0) { if (k === 'enter' || k === 'space' || k === 'right') { select(); this.page++; if (this.page >= this.sess.teach.length) { this.page = -1; if (!this.sess.questions.length) this.finish(); } } else if (k === 'left' && this.page > 0) this.page--; return; }
    const q = this.q;
    if (this.picked != null) {
      if (k === 'enter' || k === 'space') { this.i++; this.picked = null; this.sel = 0; if (this.i >= this.sess.questions.length) this.finish(); else sound.play('deal', { gain: 0.5 }); }
      return;
    }
    if (k === 'up' || k === 'k' || k === 'left') { this.sel = (this.sel + q.choices.length - 1) % q.choices.length; click(); }
    else if (k === 'down' || k === 'j' || k === 'tab' || k === 'right') { this.sel = (this.sel + 1) % q.choices.length; click(); }
    else if (/^[1-9]$/.test(k) && +k <= q.choices.length) { this.sel = +k - 1; this.pick(); }
    else if (k === 'enter' || k === 'space') this.pick();
  }
  pick() {
    const q = this.q, right = this.sel === q.answer;
    this.picked = this.sel;
    const r = academy.answer(q, right, { review: !!q.review, weight: q.hotd ? 1.5 : 1 });
    if (q.real) academy.markReviewed(q.real);
    this.lastDelta = r.delta; this.lastAxp = r.axp; this.axp += r.axp;
    if (right) { this.ok++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo); sound.play(this.combo >= 5 ? 'bigwin' : 'win', { gain: 0.7 }); }
    else { this.combo = 0; sound.play('error'); }
  }
}
const PRAISE = ['Correct!', 'Nice!', 'Sharp!', 'On fire!', 'Unstoppable!', 'Poker brain!'];
function pickPraise(c) { return PRAISE[Math.min(PRAISE.length - 1, Math.max(0, c - 1))]; }

class CourseMap {
  constructor() { this.sel = Math.max(0, ACAD.LESSONS.indexOf(academy.nextLesson())); }
  draw(cv) {
    backdrop(cv);
    cv.center(1, 'C O U R S E   M A P', T.gold, null, true);
    const rows = [];
    ACAD.UNITS.forEach((u, ui) => { rows.push({ head: `Unit ${ui + 1} · ${u.name}` }); u.lessons.forEach(l => rows.push({ l })); });
    const w = Math.min(cv.w - 4, 64), x = Math.round(cv.w / 2 - w / 2);
    const selRow = rows.findIndex(r => r.l === ACAD.LESSONS[this.sel]);
    const maxRows = cv.h - 5, off = clamp(selRow - maxRows + 3, 0, Math.max(0, rows.length - maxRows));
    let y = 3;
    const fy = academy.forYou();
    for (const r of rows.slice(off, off + maxRows)) {
      if (r.head) { cv.text(x, y, r.head, T.gold, null, true); y++; continue; }
      const l = r.l, st = academy.s.lessons[l.id], open = academy.unlocked(l), on = ACAD.LESSONS[this.sel] === l, bg = on ? AC.hi : null;
      if (on) cv.fill(x, y, w, 1, bg);
      cv.text(x + 2, y, st ? '●' : open ? '○' : '·', st ? AC.ok : open ? T.white : T.dim, bg, true);
      cv.text(x + 4, y, l.title + (fy.includes(l) ? '  ★ for you' : ''), open ? (on ? T.white : [190, 195, 210]) : T.dim, bg, on);
      const lv = academy.levelOf(l);
      const right = st ? `${lv >= ACAD.MAX_LEVEL ? '♛ MAX' : 'Lv ' + lv}  ${'★'.repeat(st.stars)}${'☆'.repeat(3 - st.stars)}` : open ? ACAD.SKILLS[l.skill].name : 'locked';
      cv.text(x + w - right.length - 1, y, right, st ? T.gold : T.dim, bg);
      const idx = ACAD.LESSONS.indexOf(l);
      screen.addHot(x, y, w, null, () => { this.sel = idx; this.key('enter'); });
      y++;
    }
    cv.center(cv.h - 1, '↑↓ choose · Enter play · replay to level up (harder each level, up to ♛) · Esc back', T.dim);
  }
  key(k) {
    const n = ACAD.LESSONS.length;
    if (k === 'up' || k === 'k') { this.sel = (this.sel + n - 1) % n; click(); }
    else if (k === 'down' || k === 'j') { this.sel = (this.sel + 1) % n; click(); }
    else if (k === 'enter' || k === 'space') { const l = ACAD.LESSONS[this.sel]; if (!academy.unlocked(l)) { sound.play('error'); toast('Locked', 'Finish the lesson before it first', T.red); return; } select(); startLesson(l); }
    else if (k === 'escape' || k === 'q') { click(); setScreen(new AcademyHome()); }
  }
}

class SkillPicker {
  constructor() { this.sel = 0; }
  draw(cv) {
    backdrop(cv);
    const ids = Object.keys(ACAD.SKILLS), wk = academy.weakness();
    const w = Math.min(cv.w - 4, 56), h = ids.length + 5;
    const { x, y } = centerBox(cv, w, h, 'Practice a skill');
    ids.forEach((id, i) => {
      const on = i === this.sel, bg = on ? AC.hi : BOX_BG, k = academy.s.skills[id];
      if (on) cv.fill(x + 2, y + 2 + i, w - 4, 1, bg);
      cv.text(x + 3, y + 2 + i, `${ACAD.SKILLS[id].icon} ${ACAD.SKILLS[id].name}`, on ? T.white : [190, 195, 210], bg, on);
      const right = (k && k.n >= 3 && wk[id] > 0.45 ? 'needs work · ' : '') + (k && k.n ? Math.round(k.r) : 'new');
      cv.text(x + w - 3 - right.length, y + 2 + i, right, /needs/.test(right) ? AC.bad : T.goldDim, bg);
      screen.addHot(x + 2, y + 2 + i, w - 4, null, () => { this.sel = i; this.key('enter'); });
    });
    cv.center(cv.h - 1, '↑↓ choose · Enter practise · Esc back', T.dim);
  }
  key(k) {
    const ids = Object.keys(ACAD.SKILLS);
    if (k === 'up' || k === 'k') { this.sel = (this.sel + ids.length - 1) % ids.length; click(); }
    else if (k === 'down' || k === 'j') { this.sel = (this.sel + 1) % ids.length; click(); }
    else if (k === 'enter' || k === 'space') { const id = ids[this.sel]; select(); startQuiz({ title: `Practice · ${ACAD.SKILLS[id].name}`, questions: academy.practice(id), kind: 'practice', skill: id }); }
    else if (k === 'escape' || k === 'q') { click(); setScreen(new AcademyHome()); }
  }
}

class StyleScreen {
  draw(cv) {
    backdrop(cv);
    const st = academy.style(), s = academy.s, leaks = academy.leakList();
    const lines = [[st.label, T.gold, true], [st.desc, [190, 195, 210]], ['']];
    if (st.hands >= 20) lines.push([`VPIP ${Math.round(st.vpip * 100)}%  (hands you put chips in; winners: 18–28%)`, T.white], [`PFR  ${Math.round(st.pfr * 100)}%  (hands you raised preflop; close to VPIP is good)`, T.white], [`Aggression ${st.af.toFixed(1)}  (bets+raises ÷ calls after the flop; aim for 2+)`, T.white], ['']);
    lines.push([`Decisions graded: ${s.decisions.good} good · ${s.decisions.bad} mistakes`, [170, 200, 255]]);
    if (leaks.length) { lines.push(['', null], ['Leaks the coach found:', AC.bad, true]); for (const l of leaks) lines.push([`• ${l.text} (${Math.round(l.rate * 100)}% of ${l.n} spots) → ${l.fix}`, [230, 180, 180]]); }
    else if (st.hands >= 20) lines.push(['', null], ['No big leaks right now. Nice!', AC.ok, true]);
    lines.push(['', null], ['Play cash games or tournaments: the coach grades your real decisions,', T.dim], ['and your rating moves with them.', T.dim]);
    const w = Math.min(cv.w - 4, 80), h = lines.length + 4;
    const { x, y } = centerBox(cv, w, h, 'Your play style');
    lines.forEach(([t, c, b], j) => cv.text(x + 3, y + 2 + j, String(t).slice(0, w - 6), c || T.white, BOX_BG, b));
    cv.center(cv.h - 1, 'any key to go back', T.dim);
  }
  key() { click(); setScreen(new AcademyHome()); }
}

class LevelPicker {
  constructor() { this.sel = 1; }
  draw(cv) {
    backdrop(cv);
    const L = ACAD.LEVELS, w = Math.min(cv.w - 4, 66), h = L.length * 3 + 7;
    const { x, y } = centerBox(cv, w, h, 'Welcome to the Academy');
    cv.text(x + 3, y + 2, 'How well do you know poker? This sets your starting rating.', T.white, BOX_BG, true);
    L.forEach(([r, name, desc], i) => {
      const on = i === this.sel, yy = y + 4 + i * 3, bg = on ? AC.hi : AC.panel;
      cv.fill(x + 3, yy, w - 6, 2, bg);
      cv.text(x + 5, yy, name, on ? T.gold : T.white, bg, true);
      cv.text(x + w - 9, yy, String(r).padStart(4), on ? T.gold : T.goldDim, bg, true);
      cv.text(x + 5, yy + 1, desc.slice(0, w - 12), [180, 185, 200], bg);
      screen.addHot(x + 3, yy, w - 6, null, () => { this.sel = i; this.key('enter'); });
      screen.addHot(x + 3, yy + 1, w - 6, null, () => { this.sel = i; this.key('enter'); });
    });
    cv.text(x + 3, y + h - 2, 'Like chess.com: it moves fast at first and settles as you play.', T.dim, BOX_BG);
    cv.center(cv.h - 1, '↑↓ choose · Enter confirm', T.dim);
  }
  key(k) {
    const n = ACAD.LEVELS.length;
    if (k === 'up' || k === 'k') { this.sel = (this.sel + n - 1) % n; click(); }
    else if (k === 'down' || k === 'j') { this.sel = (this.sel + 1) % n; click(); }
    else if (/^[1-4]$/.test(k)) { this.sel = +k - 1; this.key('enter'); }
    else if (k === 'enter' || k === 'space') { select(); academy.setLevel(ACAD.LEVELS[this.sel][0]); setScreen(new AcademyHome()); }
    else if (k === 'escape') { click(); mainMenu(); }
  }
}
function academyMenu() { sound.menuTrack(menuSong()); setScreen(academy.needsLevel() ? new LevelPicker() : new AcademyHome()); }
let lastCoachTip = 0, lastGrade = null, sessionRating = null;
function initAcademy() {
  academy = new ACAD.Academy(profile);
  academy.listeners.push(e => {
    if (e.type === 'goal') { toast('Daily goal reached!', `${streakText()} · +$${fmt(e.chips)}`, AC.fire); }
    if (e.type === 'freeze') toast('Streak saved', `A streak freeze covered ${e.used} missed day${e.used > 1 ? 's' : ''}`, AC.ice);
    if (e.type === 'freezeEarned') toast('Streak freeze earned', 'It protects your streak if you miss a day', AC.ice);
    if (e.type === 'decision') { lastGrade = Object.assign({ at: Date.now() }, e); if (sessionRating == null) sessionRating = academy.rating - Math.round(e.delta || 0); checkSecretCasinos(); }
    if (e.type === 'rank') { toast(e.placed ? `PLACED: ${e.name}` : e.newTitle ? `NEW RANK: ${e.title.toUpperCase()}!` : `RANK UP! ${e.name}`, e.placed ? 'Your skill rating is settled. Climb the divisions!' : `Skill ${academy.rating} · next: ${academy.division().nextName} at ${academy.division().next}`, e.newTitle ? T.gold : T.cyan); setTimeout(() => sound.play(e.newTitle ? 'levelup' : 'achievement', { minGap: 0 }), 300); }
    if (e.type === 'hot') { toast(`ON FIRE · ${e.run} good decisions in a row`, `+${e.run >= 20 ? 10 : 5} Academy XP · keep it going`, AC.fire); sound.play('select', { minGap: 0 }); }
    if (e.type === 'decision' && e.label === 'Mega blunder') { toast(`MEGA BLUNDER  ${ACAD.signed(Math.round(e.delta))} rating`, e.why.slice(0, 70), [255, 60, 200]); sound.play('bust', { minGap: 0 }); lastCoachTip = Date.now(); }
    if (e.type === 'decision' && e.verdict === 'bad' && e.label !== 'Mega blunder' && e.game !== 'blackjack' && cfg.coachTips !== false && Date.now() - lastCoachTip > 8000) { lastCoachTip = Date.now(); toast('Coach', e.why.slice(0, 60), T.cyan); }
  });
}

function pokerMenu() {
  sound.menuTrack(menuSong());
  setScreen(new Menu('POKER', [
    { label: 'Cash games', right: () => `$${fmt(profile.bankroll)}`, hint: "Career: The Basement up to the Billionaire's Yacht. Your bankroll is saved", action: careerMenu },
    { label: 'Tournaments', right: () => `${profile.stats.sngWins} won`, hint: 'Sit & Go, Spin & Go jackpots and the free Turbo Freeroll', action: sngMenu },
    { label: '◆ Coach table', right: 'learn by playing', hint: () => { const C = require('./coach'); const lv = academy ? C.LEVEL_NAME[C.levelOf(academy.rating)] : 'Beginner'; const st = academy && academy.style(); return `Free chips. A coach tells you the best move and why, tuned to you (${lv}${st && st.hands >= 20 ? ' · ' + st.label : ''}). Y = full explanation`; }, action: startCoached },
    { label: 'Practice table', right: 'free chips', hint: () => `Nothing at stake: learn or test ideas · ${cfg.bots} bots · blinds ${cfg.smallBlind}/${cfg.smallBlind * 2}`, action: startQuick },
    { label: 'Guest Book', right: () => { const { GUESTS } = require('./game/bot'); return `★ ${(profile.stats.guestBook || []).filter(n => GUESTS.some(g => g.name === n)).length}/${GUESTS.length}`; }, hint: 'Joke versions of famous people (★) sometimes sit in. Knock them out to collect them', action: guestBookScreen },
    { label: 'How to play poker', hint: 'Controls & hand rankings', action: () => setScreen(new Help(pokerMenu)) },
    { label: 'Back', action: mainMenu },
  ], { back: mainMenu, width: 52, footer: 'Cash games use your saved bankroll · Practice never does' }));
}

// The rank ladder: every tier, where you are on it, and how far to the next division.
class RanksScreen {
  constructor(back) { this.back = back; }
  draw(cv) {
    backdrop(cv);
    const w = Math.min(cv.w - 2, 66), h = Math.min(cv.h - 2, RANK_TIERS.length + 12);
    const { x, y } = centerBox(cv, w, h, '◆ Ranks');
    const lv = profile.level, r = profile.rank, cx = x + Math.floor(w / 2);
    cv.center(y + 2, `You: ◆ ${r.name} · level ${fmt(lv)} of ${fmt(MAX_LEVEL)}`, r.color, BOX_BG, true, cx);
    cv.center(y + 3, r.nextAt ? `${fmt(r.nextAt - lv)} level${r.nextAt - lv === 1 ? '' : 's'} to ${rankFor(r.nextAt).name}` : 'The top of the ladder. Nothing above you.', T.gray, BOX_BG, false, cx);
    RANK_TIERS.forEach((t, i) => {
      const yy = y + 5 + i, mine = i === r.tier, done = i < r.tier, to = RANK_TIERS[i + 1] ? RANK_TIERS[i + 1].from - 1 : MAX_LEVEL;
      const bar = 16, fill = mine ? Math.round(bar * Math.min(1, (lv - t.from + 1) / (to - t.from + 1))) : done ? bar : 0;
      cv.text(x + 4, yy, mine ? '▶' : ' ', t.color, BOX_BG, true);
      cv.text(x + 6, yy, '◆ ' + t.name, done || mine ? t.color : T.dim, BOX_BG, mine);
      cv.text(x + 22, yy, t.from === MAX_LEVEL ? `Lv ${fmt(t.from)}` : `Lv ${t.from}-${to}`, done || mine ? T.white : T.dim, BOX_BG);
      cv.text(x + 38, yy, '█'.repeat(fill) + '░'.repeat(bar - fill), done || mine ? t.color : T.faint || T.dim, BOX_BG);
    });
    cv.center(y + h - 5, 'Divisions go III → II → I inside each tier.', T.gray, BOX_BG, false, cx);
    cv.center(y + h - 4, 'New division: +1 super spin · New tier: +1 MEGA spin', T.gray, BOX_BG, false, cx);
    cv.center(y + h - 3, 'Your rank shows on every leaderboard.', T.gray, BOX_BG, false, cx);
    cv.center(cv.h - 1, 'any key to go back', T.dim);
  }
  key() { this.back(); }
}

function profileMenu() {
  setScreen(new Menu('PROFILE', [
    { label: 'Leaderboards', right: () => (myRank ? `#${fmt(myRank.rank)} of ${fmt(myRank.players)}` : 'worldwide'), hint: () => (myRank && myRank.ahead ? `Next to catch: ${myRank.ahead.name}, $${fmt(Math.max(1, myRank.ahead.value - myRank.mine))} ahead of you on the Richest board` : myRank && myRank.rank === 1 ? 'You are the richest player in the world. Stay there!' : 'Everyone who plays, worldwide: richest, highest level, biggest wins'), action: () => setScreen(new LeaderboardScreen(profileMenu)) },
    { label: 'Stats', hint: 'Your career at a glance', action: () => setScreen(new StatsScreen(profileMenu)) },
    { label: '◆ Ranks', right: () => profile.rank.name, hint: () => (profile.rank.nextAt ? `${profile.rank.nextAt - profile.level} levels to ${rankFor(profile.rank.nextAt).name} · 1,000 levels, ten ranks` : 'Mythic: the top of the ladder'), action: () => setScreen(new RanksScreen(profileMenu)) },
    { label: 'Achievements', right: () => `${profile.unlockedCount()}/${ACHIEVEMENTS.length}`, hint: () => { const c = profile.closestAchievement(); return c ? `Closest: ${c.a.name} · ${c.p[0].toLocaleString('en-US')}/${c.p[1].toLocaleString('en-US')} (${Math.floor(c.f * 100)}%)` : 'Including hidden ones…'; }, action: () => { const s = new StatsScreen(profileMenu); s.tab = 1; setScreen(s); } },
    { label: 'Daily challenges', right: () => `${profile.ensureChallenges().list.filter(c => c.done).length}/${profile.ensureChallenges().list.length}`, hint: 'New challenges every day', action: () => setScreen(new ChallengesScreen(profileMenu)) },
    { label: 'Lucky wheel', right: () => (profile.spinReady() ? `★ ${profile.spinsLeft()} spin${profile.spinsLeft() === 1 ? '' : 's'}` : 'spun today'), hint: 'A free spin every day, plus one each time you level up: up to $10,000, or the ★$50,000★ jackpot', action: () => setScreen(new LuckyWheelScreen(profileMenu)) },
    { label: 'Super wheel', right: () => (profile.superSpins > 0 ? `★ ${profile.superSpins} super spin${profile.superSpins === 1 ? '' : 's'}` : 'no spins'), hint: `Ten times the lucky wheel's prizes: up to $100,000, or the ★$500,000★ jackpot. One super spin every ${SUPER_EVERY} levels`, action: () => setScreen(new LuckyWheelScreen(profileMenu, 'super')) },
    { label: 'Crew', right: () => (myCrewTag ? `[${myCrewTag}]` : 'join one'), hint: 'A crew is everyone wearing the same tag: your chips add up on the Crews leaderboard. Join one or start your own', action: crewMenu },
    { label: 'Card Studio', right: () => 'web', hint: () => 'Design your leaderboard card & tag at mini-poker.up.railway.app/studio', action: cardStudio },
    { label: 'Supporter Pack', right: () => (profile.supporter ? '★ active' : 'redeem code'), hint: () => (profile.supporter ? 'Thank you! Your exclusive felts & backs are in Unlockables' : 'Cosmetic-only perks · mini-poker.up.railway.app/store'), action: supporterScreen },
    { label: '✦ Prestige', right: () => (profile.prestige >= PRESTIGE_MAX ? `✦${profile.prestige} max` : profile.canPrestige() ? '★ ready!' : `✦${profile.prestige} · Lv ${PRESTIGE_LEVEL} needed`), hint: () => (profile.prestige >= PRESTIGE_MAX ? 'You have prestiged as far as it goes. Legend.' : `At level ${PRESTIGE_LEVEL}, start again from level 1 for a ✦ star, ${Math.round(PRESTIGE_XP * 100)}% more XP each time, and mega + super spins. Chips, achievements and unlocks stay.`), action: prestigeScreen },
    { label: 'Unlockables', right: () => `${profile.ownedUnlocks().length + profile.ownedChipSets().length}/${UNLOCKS.length + CHIP_SETS.length}`, hint: 'Felts, card backs and chip sets you earn from levels, ranks, prestige and achievements', action: () => setScreen(new LockerScreen(profileMenu)) },
    { label: 'Back', action: mainMenu },
  ], { back: mainMenu, width: 52 }));
}

function prestigeScreen() {
  const next = profile.prestige + 1, r = prestigeReward(next);
  if (!profile.canPrestige()) {
    const lp = profile.levelProgress();
    setScreen(new Message('✦ Prestige', profile.prestige >= PRESTIGE_MAX
      ? [`You are at prestige ${profile.prestige}, the highest there is.`, '', 'Nothing left to climb. Enjoy the view.']
      : [`Prestige unlocks at level ${PRESTIGE_LEVEL}. You are level ${lp.level}.`, '', `Prestiging sends you back to level 1 with a ✦ star by your name.`, `You keep all your chips, achievements and unlocks,`, `earn ${Math.round(PRESTIGE_XP * 100)}% more XP per star, and every level pays its chips and spins again.`, '', `Prestige ${next} pays: +${r.megaSpins} MEGA spins, +${r.superSpins} super spins`, `and the exclusive ${T.CHIPSETS[r.chipSet].label} chip set.`], profileMenu));
    return;
  }
  setScreen(new Menu(`✦ PRESTIGE ${next}?`, [
    { label: `Yes: back to level 1 as ✦${next}`, hint: `Keep chips, achievements and unlocks · +${r.megaSpins} MEGA, +${r.superSpins} super spins, the ${T.CHIPSETS[r.chipSet].label} chip set · ${Math.round(next * PRESTIGE_XP * 100)}% more XP from now on`, action: () => { profile.doPrestige(); submitScore(true); profileMenu(); } },
    { label: `Not yet (stay at level ${profile.level})`, action: profileMenu },
  ], { back: profileMenu, width: 60 }));
}

function continueLast() {
  const L = cfg.last;
  if (!L) return false;
  if (L.kind === 'career') { const t = CAREER_TABLES.find(x => x.id === L.id); if (t && secretOpen(t) && profile.bankroll >= t.buyIn) { startCareer(t); return true; } }
  if (L.kind === 'quick') { startQuick(); return true; }
  if (L.kind === 'coach') { startCoached(); return true; }
  if (L.kind === 'casino') {
    const [venue, mid] = L.id.split(':');
    if (venue === 'slots' && mid) { const { MACHINES } = require('./casino/machines'); const m = MACHINES.find(x => x.id === mid); if (m) { if (m.kind === 'classic') startCasinoGame(SlotsScreen, 'slots', 'slot machine'); else startCasinoGame(VideoSlotScreen, 'slots', 'slot machine', { machine: m }); return true; } }
    if (venue === 'blackjack') { startBlackjack(); return true; }
    const g = CASINO_GAMES.find(x => x.id === venue);
    if (g) { g.go(); return true; }
  }
  return false;
}

function mainMenu() {
  sound.menuTrack(menuSong());
  runDaily();
  submitScore();
  const items = [];
  if (cfg.last) items.push({ label: `»  Continue: ${cfg.last.label}`, hint: 'Jump back into what you played last', action: () => { if (!continueLast()) careerMenu(); } });
  items.push(
    { label: '♠  Poker', right: () => `$${fmt(profile.bankroll)}`, hint: 'Cash games, tournaments and a free practice table', action: pokerMenu },
    { label: '✎  Academy', right: () => `${academy.liveStreak() ? '✦' + academy.liveStreak() + ' · ' : ''}${academy.s.day.hit ? 'goal ✓' : academy.s.day.axp + '/' + academy.s.goal + ' XP'}`, hint: () => `Daily poker lessons, drills and streaks · your skill rating: ${academy.rating}${academy.provisional ? '? (provisional)' : ` (${academy.title})`}`, action: academyMenu },
    { label: '♦  Casino', right: () => `${CASINO_GAMES.length} games`, hint: 'Blackjack, roulette, slots, crash, derby, sic bo, tower and more', action: casinoMenu },
    { label: profile.spinReady() || profile.superSpins > 0 || profile.megaSpins > 0 ? '✦  Wheel spins  ← spin now!' : '✦  Wheel spins', right: () => `${profile.spinsLeft()} spin${profile.spinsLeft() === 1 ? '' : 's'}${profile.superSpins ? ` · ${profile.superSpins} super` : ''}${profile.megaSpins ? ` · ${profile.megaSpins} mega` : ''}`, hint: 'Spin for chips, extra spins, XP and cosmetics you can only win on the wheel', action: wheelMenu },
    { label: '♣  Play online', right: 'public · friends', hint: 'Public tables with players from everywhere, or a private table with friends', action: onlineMenu },
    { label: '★  Leaderboards & profile', right: () => (myRank ? `#${fmt(myRank.rank)} · Lv ${profile.level}` : `Lv ${profile.level}`), hint: 'Leaderboards, stats, achievements, daily challenges, lucky wheel, unlockables', action: profileMenu },
    { label: '⚙  Settings', hint: 'Name, speed, sound, animations, mouse', action: () => setScreen(new Settings(mainMenu)) },
    { label: '   Quit', action: quit },
  );
  setScreen(new Menu(null, items, { back: quit, wordOfDay: true, footer: () => (sponsorInfo ? `Presented by ${sponsorInfo.name}${sponsorInfo.tagline ? ' · ' + sponsorInfo.tagline : ''}` : 'Support mini poker · ko-fi.com/clujkeebs') }));
}

// Both wheels in one place, straight from the main menu
// Spin all: every spin on every wheel in one go, then a summary
// Spin all: the three wheels spin together, each total counts up, then the prize lands.
const SPINALL_ROLL = 2600;
class SpinAllScreen {
  constructor(back, r) { this.back = back; this.r = r; this.t0 = Date.now(); this.live = true; this.ticked = 0; this.skip = !T.animations; this.seed = Math.random() * 1e6; }
  age() { return this.skip ? SPINALL_ROLL + 5000 : Date.now() - this.t0; }
  draw(cv) {
    backdrop(cv);
    const r = this.r, w = Math.min(cv.w - 2, 60), h = 16, age = this.age(), done = age >= SPINALL_ROLL;
    const total = r.lucky + r.super + r.mega;
    const { x, y } = centerBox(cv, w, h, '✦ Spin all ✦');
    const cx = x + Math.floor(w / 2);
    if (!total) { this.live = false; cv.center(y + 6, 'No spins to use right now', T.gray, BOX_BG, true, cx); cv.center(y + 8, 'Come back tomorrow for the free daily spin, or level up', T.dim, BOX_BG, false, cx); cv.center(cv.h - 1, 'any key to go back', T.dim); return; }
    const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
    // a tick sound that slows as the wheels slow down
    if (!done && !this.skip) { const n = Math.floor(Math.pow(age / SPINALL_ROLL, 0.6) * 18); if (n > this.ticked) { this.ticked = n; sound.play('tick', { minGap: 0, gain: 0.5 }); } }
    if (done && !this.landed) { this.landed = true; if (!this.skip) sound.play(r.triples ? 'jackpot' : 'bigwin', { minGap: 0 }); }
    cv.center(y + 2, `${total} spin${total === 1 ? '' : 's'}`, T.dim, BOX_BG, false, cx);
    // three spinning wheels: each stops a little after the one before
    const WHEEL = ['◐', '◓', '◑', '◒'], rows = [['Lucky wheel', r.lucky, T.green], ['Super wheel', r.super, T.purple], ['Mega wheel', r.mega, T.gold]];
    rows.forEach(([n, k, c], i) => {
      const stopAt = SPINALL_ROLL * (0.55 + i * 0.18), stopped = age >= stopAt || !k;
      const yy = y + 4 + i;
      const spin = stopped ? (k ? '●' : '·') : WHEEL[Math.floor(age / (40 + 120 * (age / stopAt))) % 4];
      cv.text(x + 5, yy, spin, k ? c : T.dim, BOX_BG, true);
      cv.text(x + 7, yy, n, k ? c : T.dim, BOX_BG, true);
      const shown = stopped ? k : Math.round(k * ease(age / stopAt));
      cv.text(x + w - 12, yy, `×${shown}`, k ? T.white : T.dim, BOX_BG);
      if (stopped && k && age - stopAt < 300) cv.text(x + w - 16, yy, '✦', c, BOX_BG, true);
    });
    // the prize counts up, then flashes
    const chips = done ? r.chips : Math.round(r.chips * ease(age / SPINALL_ROLL));
    const glow = mix(T.gold, [255, 255, 255], T.still ? 0.5 : (Math.sin(Date.now() / 150) + 1) / 2);
    const txt = '$' + fmt(chips), gw = [...txt].reduce((a, ch) => a + (BIG[ch] ? BIG[ch][0].length + 1 : 0), -1);
    const bounce = done && age - SPINALL_ROLL < 400 ? 1 : 0;
    if (gw <= w - 4) bigWord(cv, cx, y + 8 - bounce, txt, done ? glow : T.white, BOX_BG);
    else cv.center(y + 9, ` ${txt} `, [10, 10, 10], done ? glow : T.white, true, cx);
    if (done) {
      cv.center(y + 13, ' YOU WON! ', [10, 10, 10], glow, true, cx);
      const extra = [r.xp ? `+${fmt(r.xp)} XP` : '', r.triples ? `${r.triples} mega triple${r.triples === 1 ? '' : 's'}!` : '', r.items.length ? `new: ${r.items.map(u => u.startsWith('felt') ? '★ Jackpot felt' : '✦ Lucky Star back').join(', ')}` : ''].filter(Boolean).join(' · ');
      if (extra) cv.center(y + 14, extra.slice(0, w - 4), T.cyan, BOX_BG, false, cx);
      // confetti burst around the box for the first 1.5s after landing
      if (!this.skip && age - SPINALL_ROLL < 1500) sparkles(cv, cx, y + h / 2, age - SPINALL_ROLL, this.seed, 36, 22, [T.gold, T.cyan, T.green, [255, 90, 200]]);
      else this.live = false;
    }
    cv.center(cv.h - 1, done ? 'any key to go back' : 'any key to skip', T.dim);
  }
  key() {
    if (this.age() < SPINALL_ROLL) { this.skip = true; this.landed = true; this.live = false; sound.play(this.r.triples ? 'jackpot' : 'bigwin', { minGap: 0 }); return; }
    if (this.age() > SPINALL_ROLL + 300) this.back();
  }
}
function spinAll() {
  const r = profile.spinAll();
  if (!(r.lucky + r.super + r.mega)) sound.play('error');
  setScreen(new SpinAllScreen(wheelMenu, r));
}

function wheelMenu() {
  setScreen(new Menu('WHEEL SPINS', [
    { label: '✦ Spin all', right: () => { const n = profile.spinsLeft() + profile.superSpins + profile.megaSpins; return n ? `${n} spin${n === 1 ? '' : 's'}` : 'none'; }, hint: 'Use every spin on every wheel at once and see what you won', action: spinAll },
    { label: 'Lucky wheel', right: () => (profile.spinReady() ? `★ ${profile.spinsLeft()} spin${profile.spinsLeft() === 1 ? '' : 's'}` : 'spun today'), hint: 'A free spin every day, +1 each level up · chips, +1 spin, +250 XP, the ✦ Lucky Star card back, or ★$50K★', action: () => setScreen(new LuckyWheelScreen(wheelMenu)) },
    { label: 'Super wheel', right: () => (profile.superSpins > 0 ? `★ ${profile.superSpins} super spin${profile.superSpins === 1 ? '' : 's'}` : 'no spins'), hint: `10x prizes · +1 super spin, +2,500 XP, the ★ Jackpot felt, or ★$500K★ · one super spin every ${SUPER_EVERY} levels`, action: () => setScreen(new LuckyWheelScreen(wheelMenu, 'super')) },
    { label: 'Mega wheel', right: () => (profile.megaSpins > 0 ? `◆ ${profile.megaSpins} mega spin${profile.megaSpins === 1 ? '' : 's'}` : 'no spins'), hint: `Three reels like a slot machine, each pays $50K to $500K · three of a kind doubles it · one mega spin every ${MEGA_EVERY} levels`, action: () => setScreen(new MegaWheelScreen(wheelMenu)) },
    { label: '$  Buy spins', right: () => `from $${fmt(profile.spinPrice('lucky'))}`, hint: 'Pricey on purpose: each costs far more than it pays on average, and the price doubles with every one you buy today', action: spinShopMenu },
    { label: 'Back', action: mainMenu },
  ], { back: mainMenu, width: 62, footer: () => `Bankroll $${fmt(profile.bankroll)}` }));
}

// Spin shop: wheel spins for chips. Expensive, the price doubles each buy, 5 of each a day.
function spinShopMenu() {
  const NAMES = { lucky: 'Lucky spin', super: 'Super spin', mega: 'Mega spin' };
  const P = require('./profile');
  const item = kind => ({
    label: NAMES[kind],
    right: () => (profile.boughtToday(kind) >= P.SPIN_SHOP_DAILY ? 'sold out today' : `$${fmt(profile.spinPrice(kind))}  ·  ${P.SPIN_SHOP_DAILY - profile.boughtToday(kind)} left`),
    hint: kind === 'mega' ? 'Three reels, each $50K to $500K. Averages about $345K a spin' : kind === 'super' ? 'Ten times the lucky wheel. Averages about $50K a spin' : 'The daily wheel. Averages about $5K a spin',
    action: () => {
      const r = profile.buySpin(kind);
      if (!r.ok) { sound.play('error'); toast('Spin shop', r.error === 'Not enough chips' ? `Not enough chips: costs $${fmt(r.price)}` : r.error, T.red); return; }
      sound.play('chip'); toast('Spin shop', `+1 ${NAMES[kind].toLowerCase()} for $${fmt(r.price)}${r.left ? ` · next one $${fmt(r.next)}` : ' · that was the last one today'}`);
    },
  });
  setScreen(new Menu('SPIN SHOP', [item('lucky'), item('super'), item('mega'),
    { label: 'Spin them now', action: wheelMenu }, { label: 'Back', action: wheelMenu }],
  { back: wheelMenu, width: 64, footer: () => `Bankroll $${fmt(profile.bankroll)}  ·  prices reset at midnight` }));
}

function askName(next) {
  setScreen(new Prompt('What should the table call you?', cfg.name, v => {
    cfg.name = v.replace(/[^\w .'\-]/g, '').slice(0, 14) || 'Player';
    config.save(cfg);
    next();
  }, () => (cfg.name ? next() : quit()), { title: cfg.name ? 'Change your name' : 'Welcome to the table', max: 14, hint: 'Letters, numbers, spaces' }));
}

function quit() {
  if (lanServer) lanServer.close();
  // walking away mid-round loses that round's bet (casino), like at a real table.
  // Career table chips are tracked per action (see startCareer), so they stay.
  if (profile && profile.inPlay > 0 && !(current instanceof GameScreen && current.mode && current.mode.kind === 'career')) profile.inPlay = 0;
  if (profile) profile.save();
  try { config.save(cfg); require('./cloud').pushInBackground(); } catch {}
  screen.leave();
  console.log('\n  Thanks for playing Mini Poker! ♠♥♦♣\n');
  process.exit(0);
}

// ───────────────────────────── main loop ─────────────────────────────
function run(argv) {
  const args = argv.slice();
  const flag = name => { const i = args.indexOf(name); if (i >= 0) { const v = args[i + 1]; args.splice(i, 2); return v; } return null; };
  const nameFlag = flag('--name');
  cliServer = flag('--server');
  if (nameFlag) { cfg.name = nameFlag.slice(0, 14); config.save(cfg); }
  const cmd = (args[0] || '').toLowerCase();

  const REMOTE = !!process.env.HOLDEM_REMOTE;
  if (REMOTE) { if (!process.env.HOLDEM_WEB) cfg.sound = false; const nm = process.env.HOLDEM_SSH_NAME || process.env.HOLDEM_SSH_USER; if (!cfg.name && nm && !/^(play|guest|root|poker)$/i.test(nm)) cfg.name = nm.slice(0, 14); }
  if (!REMOTE && (!process.stdout.isTTY || !process.stdin.isTTY)) {
    console.error('Mini Poker needs an interactive terminal. Run it directly in Terminal / iTerm / Windows Terminal.');
    process.exit(1);
  }
  profile = new Profile();
  applyChipSet();
  initAcademy();
  fetchSponsor();
  // equipped looks must still be owned (e.g. after a career reset); remember what's already unlocked
  const owns = profile.ownedUnlocks();
  if (cfg.myFelt && !owns.includes('felt:' + cfg.myFelt)) cfg.myFelt = '';
  if (cfg.myBack && !owns.includes('back:' + cfg.myBack)) cfg.myBack = '';
  if (!cfg.seenUnlocks) { cfg.seenUnlocks = owns; config.save(cfg); }
  T.useVenue('menu', cfg);
  sound.init(cfg);
  profile.onUnlock(e => {
    if (e.type === 'achievement') { toast(e.ach.hidden ? 'SECRET ACHIEVEMENT FOUND!' : 'ACHIEVEMENT UNLOCKED', `${e.ach.name}: ${e.ach.desc} (+${e.ach.xp} XP)`, e.ach.hidden ? T.purple : T.gold); sound.play('achievement', { minGap: 0 }); }
    else if (e.type === 'gift') {
      const parts = [e.amount ? `+$${fmt(e.amount)}` : '', e.spins ? `+${e.spins} wheel spin${e.spins === 1 ? '' : 's'}` : '', e.superSpins ? `+${e.superSpins} super spin${e.superSpins === 1 ? '' : 's'}` : '', e.megaSpins ? `+${e.megaSpins} MEGA spin${e.megaSpins === 1 ? '' : 's'}` : ''].filter(Boolean);
      if (e.scratch && e.amount) startScratchGift(e);
      else if (e.big) startBigGift(e);
      else { toast('GIFT FROM THE HOUSE', `${parts.join(' · ')} · ${e.note}`, T.green); sound.play('win', { minGap: 0 }); }
    }
    else if (e.type === 'prestige') { setTimeout(checkNewUnlocks, 3500); if (T.animations !== false) showFx({ type: 'level', level: 1, prestige: e.prestige }); toast(`✦ PRESTIGE ${e.prestige}! Back to level 1`, `+${e.reward.megaSpins} MEGA spin${e.reward.megaSpins === 1 ? '' : 's'} · +${e.reward.superSpins} super spins · ${T.CHIPSETS[e.reward.chipSet].label} chips · ${e.prestige * 10}% more XP`, [255, 120, 220]); setTimeout(() => sound.play('levelup', { minGap: 0 }), 600); }
    else if (e.type === 'rank') { if (T.animations !== false) showFx({ type: 'level', level: profile.level, rankUp: e.rank }); toast(`RANK UP! ◆ ${e.rank.name}`, `${e.megaSpins ? `+${e.megaSpins} MEGA spin${e.megaSpins === 1 ? '' : 's'}` : ''}${e.megaSpins && e.superSpins ? ' · ' : ''}${e.superSpins ? `+${e.superSpins} super spin${e.superSpins === 1 ? '' : 's'}` : ''} · Profile → Ranks to see the ladder`, e.rank.color); }
    else if (e.type === 'level') { if (T.animations !== false) showFx({ type: 'level', level: e.level, title: e.title }); toast(`LEVEL UP! Lv ${e.level}`, `You are now a ${e.title} · +$${fmt(e.reward || 0)} · +${e.spins || 1} wheel spin${e.superSpins ? ` · +${e.superSpins} SUPER spin` : ''}${e.megaSpins ? ` · +${e.megaSpins} MEGA spin` : ''}`, T.cyan); setTimeout(() => sound.play('levelup', { minGap: 0 }), 600); }
    if (e.type === 'achievement' || e.type === 'level') setTimeout(checkNewUnlocks, 1800);
    if (e.type === 'near') { toast('ALMOST THERE', `${e.ach.name}: ${fmt(e.cur)}/${fmt(e.goal)} · ${e.ach.desc}`, T.cyan); sound.play('select', { minGap: 0 }); }
    if (e.type === 'challenge') { toast('DAILY CHALLENGE COMPLETE', `${e.c.desc} · +$${fmt(e.c.reward)}`, T.green); sound.play('achievement', { minGap: 0 }); }
  });
  // achievements you already earned but never got (added later, or from a synced save) pop up and pay now
  setTimeout(() => { if (profile.checkAll()) profile.save(); }, 2500);
  if (profile.curveJump) { const j = profile.curveJump; setTimeout(() => { toast(`LEVELS ARE EASIER NOW: Lv ${j.from} → Lv ${j.to}`, `Your XP is worth more levels · +${j.to - j.from} wheel spins · titles now go up to Immortal at level 100`, T.cyan); sound.play('levelup', { minGap: 0 }); }, 1500); }
  screen.setMouse(cfg.mouse !== false);
  screen.enter();
  process.on('uncaughtException', e => { screen.leave(); if (profile) profile.save(); console.error(e); process.exit(1); });
  process.on('SIGTERM', quit);
  process.on('SIGHUP', quit);
  // autosave: every hand (career) plus a periodic safety net
  setInterval(() => { try { profile.save(); config.save(cfg); } catch {} }, 20000).unref();
  // linked to a web account: upload changes every 5 minutes too (quit uploads as well)
  if (!REMOTE) setInterval(() => { if (cfg.online !== false && Date.now() >= netDownUntil) require('./cloud').push().catch(() => {}); }, 5 * 60000).unref();
  process.stdout.on('resize', () => screen.invalidate());
  process.stdin.on('data', buf => {
    for (const k of parseKeys(buf)) {
      if (k === 'ctrl-c') return quit();
      if (k.startsWith('click:')) {
        const [x, y] = k.slice(6).split(',').map(Number);
        const h = screen.hitTest(x, y);
        if (scratchGift) { scratchKey(); continue; }
        if (!h) { if (current && current.click) current.click(x, y); continue; }
        if (h.action) h.action(); else if (h.key && current) current.key(h.key);
        continue;
      }
      if (bigGift) { if (Date.now() - bigGift.at > BIG_ROLL + 600) bigGift = null; continue; }
      if (scratchKey()) continue;
      if (fxKey()) continue;
      if (tutorial.active()) { tutorial.key(k); continue; }
      if (current) current.key(k);
    }
    lastInput = Date.now();
  });
  let lastInput = Date.now(), lastDraw = 0;
  setInterval(() => {
    if (!current) return;
    const now = Date.now();
    const busy = current.live || toasts.length || bigGift || scratchGift || fx || fxQueue.length || now - lastInput < 2500;
    if (!busy && now - lastDraw < (process.env.HOLDEM_REMOTE ? 500 : 200)) return;
    lastDraw = now;
    const { w, h } = screen.size();
    const cv = new Canvas(w, h, T.bg);
    screen.beginFrame();
    current.draw(cv);
    tutorial.draw(cv);
    screen.endFrame();
    drawToasts(cv);
    drawFx(cv);
    drawBigGift(cv);
    drawScratchGift(cv);
    screen.draw(cv);
  }, 50);

  profile.giftOwner = myId();
  setTimeout(() => { profile.claimGifts(); fetchGifts(); syncSupporter(); }, 1200);
  setInterval(fetchGifts, 60000).unref(); // gifts sent while you sit in a menu still arrive
  if (profile.restored) setTimeout(() => toast('Welcome back', `$${fmt(profile.restored)} from your last table was returned to your bankroll`, T.green), 500);

  const go = () => {
    if (cmd === 'solo' || cmd === 'quick') startQuick();
    else if (cmd === 'blackjack' || cmd === 'bj' || cmd === '21') startBlackjack();
    else if (cmd === 'career') careerMenu();
    else if (cmd === 'sng' || cmd === 'tournament') sngMenu();
    else if (cmd === 'join' && args[1]) startOnline(config.serverUrl(cfg, cliServer), args[1].toUpperCase());
    else if (cmd === 'join') joinPrompt(config.serverUrl(cfg, cliServer), mainMenu);
    else if (cmd === 'host' || cmd === 'create') startOnline(config.serverUrl(cfg, cliServer), null);
    else if (cmd === 'lan' && args[1]) {
      const url = config.serverUrl(cfg, args[1]);
      if (args[2]) startOnline(url, args[2].toUpperCase()); else joinPrompt(url, mainMenu);
    } else if (cmd === 'lan') hostLan();
    else mainMenu();
  };
  const start = () => (!cfg.name ? askName(go) : go());
  if (!cmd || cmd === 'poker') setScreen(new Intro(start)); else start();
}

module.exports = { run, _test: { current: () => current, spinShopMenu, wheelMenu, applyChipSet, RanksScreen, startScratchGift, scratchKey, drawScratchGift, scratchState: () => scratchGift, shortMoney, showFx, drawFx, fxKey, fxState: () => fx, drawCosmetic, crewMenu, setCrew, toast, drawToasts, profileMenu, prestigeScreen, drawBigGift, setBigGift: g => { bigGift = g; }, ReplayScreen, exportHistory, openReplay, handHistory: () => sessionHands, LockerScreen, LuckyWheelScreen, MegaWheelScreen, SpinAllScreen, spinAll, CrashScreen, CasinoLobby, LeaderboardScreen, pokerMenu, mainMenu, current: () => current, Menu, GameScreen, Prompt, Settings, Help, StatsScreen, setCfg: c => { cfg = c; tutorial.init(c, () => {}); }, setProfile: p => { profile = p; initAcademy(); }, LevelPicker, academyMenu, AcademyHome, QuizScreen, CourseMap, JukeboxScreen, SkillReport, academy: () => academy, sngMenu, startSpin, TourneyRecord, SPIN_TIERS, tierFromRef, resumeSng, startSng, startLesson, startCoached, careerMenu, GlossaryScreen, PublicLobby } };
