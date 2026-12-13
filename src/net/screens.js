'use strict';
// Records real screens of the game for the website: the actual menu, casino lobby and
// casino games, drawn by the game's own code and played in real time with scripted
// key presses. Runs as a child process in a throwaway HOME with networking and sound
// switched off, so it never touches anyone's save or the live leaderboard.
//   node src/net/screens.js --gen   → writes $DATA_DIR/screens.json
const fs = require('fs');
const os = require('os');
const path = require('path');

const W = 104, H = 30;
const wait = ms => new Promise(r => setTimeout(r, ms));

async function record() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-shots-'));
  process.env.HOME = home; process.env.USERPROFILE = home;
  global.fetch = undefined; // no score submissions from the recorder
  require('../sound').init({ sound: false, music: false, volume: 0, musicVolume: 0 }); // silent, renders no WAVs
  const app = require('../app');
  const { Profile } = require('../profile');
  const config = require('../config');
  const { Canvas } = require('../ui/screen');
  const T = require('../ui/theme');
  const { encode } = require('./demo');
  const t = app._test;
  const cfg = config.load();
  Object.assign(cfg, { name: 'Ace', sound: false, music: false, tutorials: false, animations: true, speed: 'normal' });
  t.setCfg(cfg);
  const p = new Profile();
  p.bankroll = 248500; p.xp = 25 * 22 * 22; p.lastSpin = new Date().toLocaleDateString('en-CA');
  t.setProfile(p);
  T.animations = true;

  const pal = [], palIdx = new Map();
  const grab = scr => { const cv = new Canvas(W, H); scr.draw(cv); return encode(cv, pal, palIdx); };
  const out = { w: W, h: H, palette: pal, scenes: {} };
  let cur = null;
  const frames_push = (scr, rows, ms) => cur.push({ d: ms, rows });
  const scene = async (id, title, make, script) => {
    try {
      const scr = make();
      const frames = [];
      const snap = ms => frames.push({ d: ms, rows: grab(scr) });
      cur = frames;
      await script(scr, snap);
      if (frames.length) out.scenes[id] = { title, frames };
    } catch (e) { if (process.env.MINI_DEBUG) console.error(id, e); }
  };
  // play a timed sequence: [['key', k] | ['rec', ms, every]]
  const play = steps => async (scr, snap) => {
    for (const [op, a, b] of steps) {
      if (op === 'key') scr.key(a);
      else if (op === 'rec') { const every = b || 110; for (let ms = 0; ms < a; ms += every) { snap(every); await wait(every); } }
      else if (op === 'hold') { snap(a); await wait(50); }
    }
  };
  const casino = (Ctor, venue) => () => { T.useVenue(venue, cfg); return new Ctor({ profile: p, cfg, toast() {}, speed: 1, onExit() {} }); };

  await scene('menu', 'Main menu', () => { t.mainMenu(); return t.current(); }, play([['hold', 4000]]));
  await scene('casino', 'The casino floor', () => new t.CasinoLobby(), play([['hold', 3000], ['key', 'tab'], ['hold', 3000]]));
  const C = n => require('../casino/' + n);
  await scene('slots', 'Slots', casino(C('slots').SlotsScreen, 'slots'), play([['hold', 900], ['key', 'space'], ['rec', 3400], ['hold', 1800], ['key', 'space'], ['rec', 3400], ['hold', 1800]]));
  await scene('crash', 'Crash', casino(C('crash').CrashScreen, 'crash'), play([['hold', 900], ['key', 'space'], ['rec', 5200, 140], ['hold', 1800]]));
  await scene('plinko', 'Plinko', casino(C('plinko').PlinkoScreen, 'plinko'), play([['hold', 700], ['key', 'space'], ['rec', 600], ['key', 'space'], ['rec', 600], ['key', 'space'], ['rec', 3000], ['hold', 1500]]));
  await scene('blackjack', 'Blackjack', casino(require('../blackjack_screen').BlackjackScreen, 'blackjack'), play([['hold', 900], ['key', 'enter'], ['rec', 1800], ['hold', 1200], ['key', 's'], ['rec', 2600], ['hold', 2200]]));
  await scene('mines', 'Mines', casino(C('mines').MinesScreen, 'mines'), play([['hold', 800], ['key', 'space'], ['rec', 400], ['key', 'space'], ['rec', 700], ['key', 'right'], ['key', 'space'], ['rec', 700], ['key', 'down'], ['key', 'space'], ['rec', 700], ['hold', 1500]]));
  await scene('roulette', 'Roulette', casino(C('roulette').RouletteScreen, 'roulette'), play([['hold', 3000]]));
  await scene('videopoker', 'Video Poker', casino(C('videopoker').VideoPokerScreen, 'videopoker'), play([['hold', 800], ['key', 'space'], ['rec', 1200], ['hold', 2000]]));
  // the Academy, with a player a couple of weeks in
  await scene('academy', 'Poker Academy', () => {
    const a = t.academy(), A = require('../academy'), st = a.s;
    Object.assign(st, { rating: 1287, rd: 62, levelSet: true, lastRated: Date.now(), peak: 1302, rated: 140, streak: 12, best: 19, lastHit: new Date(Date.now() - 864e5).toLocaleDateString('en-CA'), freezes: 1, goal: 30 });
    st.day.axp = 18; st.history = [['x', 1269], [new Date().toLocaleDateString('en-CA'), 1287]];
    A.LESSONS.slice(0, 7).forEach((l, i) => { st.lessons[l.id] = { stars: [3, 3, 2, 3, 2, 1, 3][i], best: 1, done: Date.now(), plays: 1 }; });
    const sk = { rules: [1410, 40, 36], preflop: [1320, 30, 24], position: [1350, 22, 19], odds: [1105, 25, 14], outs: [1240, 20, 15], reading: [1190, 12, 8], sizing: [1250, 8, 6], aggression: [1300, 6, 5], tourney: [1170, 6, 4], mental: [1330, 4, 4] };
    for (const [k, [r, n, ok]] of Object.entries(sk)) st.skills[k] = { r, n, ok };
    Object.assign(st.style, { hands: 312, vpip: 75, pfr: 59, aggr: 120, calls: 58 });
    st.leaks.call = [40, 14];
    return new t.AcademyHome();
  }, async (scr, snap) => {
    for (let k = 0; k < 3; k++) { snap(110); await wait(110); }
    snap(3200); await wait(50);
    const A = require('../academy');
    const q = Object.assign(A.GEN.outs(A.rng(11)), { gen: 'outs', seed: 11 });
    const quiz = new t.QuizScreen({ title: 'Daily workout', questions: [q, q], kind: 'workout' });
    quiz.i = 0; quiz.combo = 3;
    const g = () => { const cv = new Canvas(W, H); quiz.draw(cv); return encode(cv, pal, palIdx); };
    for (let k = 0; k < 2; k++) { frames_push(scr, g(), 1600); }
    quiz.sel = q.answer; quiz.pick();
    frames_push(scr, g(), 4200);
  });
  try { fs.rmSync(home, { recursive: true, force: true }); } catch {}
  return out;
}

if (require.main === module && process.argv[2] === '--gen') {
  const { cacheFile } = require('./demo');
  record().then(data => {
    const f = cacheFile('screens.json');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    data.version = require('../../package.json').version; // a new release re-records
    fs.writeFileSync(f + '.tmp', JSON.stringify(data));
    fs.renameSync(f + '.tmp', f);
    process.exit(0);
  }).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { record };
