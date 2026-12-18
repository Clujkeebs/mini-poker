'use strict';
// Shared plumbing for single-player casino games (baccarat, roulette, video poker):
// felt + rail, bottom panel, bet sizing, bankroll handling, pause menu, stats.
const T = require('../ui/theme');
const { mix, shade, clamp, addHot } = require('../ui/screen');
const { button, fmt } = require('../ui/table');
const sound = require('../sound');
const tutorial = require('../ui/tutorial');

// House limit: the most you can have riding on one round in any casino game.
const TABLE_MAX = 10000;
const BET_STEPS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000, 25000000, 50000000, 100000000];
// high rollers get a higher table limit: 1% of their bankroll, between $10K and $10M
// Table limit grows with you: up to a tenth of your bankroll (at least $10,000), capped at $100M.
const limitFor = bank => Math.max(TABLE_MAX, Math.min(100000000, BET_STEPS.filter(s => s <= bank / 10).pop() || 0));
// same chip colours as the poker tables (ui/table.js)
const CHIP_DENOMS = require('../ui/table').CHIPS;
// bet × multiplier, rounded down to whole chips. The epsilon stops float error from shaving a chip
// off exact results (25 × 1.16 = 28.999999999999996 in floating point).
const payout = (bet, m) => Math.floor(bet * m + 1e-6);
// Which casino games you've played (Grand Tour) and how many different ones today (daily challenge).
const TOUR = ['bj', 'rou', 'bac', 'tcp', 'war', 'vp', 'sicbo', 'wheel', 'derby', 'slot', 'crash', 'plinko', 'dice', 'mines', 'hilo', 'keno', 'tower', 'scratch'];
function trackGame(p, game) {
  const s = p.stats;
  s.gamesPlayed = s.gamesPlayed || {};
  s.gamesPlayed[game] = 1;
  if (TOUR.every(g => s.gamesPlayed[g])) p.unlock('casino_tour');
  const today = new Date().toLocaleDateString('en-CA');
  if (!s.gamesToday || s.gamesToday.date !== today) s.gamesToday = { date: today, list: [] };
  if (!s.gamesToday.list.includes(game)) { s.gamesToday.list.push(game); p.event('newGameToday'); }
}
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

// how big a win is, by what it paid back for each chip staked
const winTier = m => (m >= 50 ? 'EPIC WIN' : m >= 15 ? 'MEGA WIN' : m >= 5 ? 'BIG WIN' : null);

function chipStack(cv, cx, baseY, amount, maxRows = 4) {
  const chips = [];
  let a = amount;
  for (const [v, col, stripe] of CHIP_DENOMS) while (a >= v && chips.length < 30) { chips.push([col, stripe]); a -= v; }
  const shown = chips.slice(0, maxRows).reverse();
  shown.forEach(([col, stripe], k) => {
    // edge spots like a real clay chip; the top chip is lit a little brighter
    const top = k === shown.length - 1;
    for (let i = 0; i < 5; i++) cv.set(cx - 2 + i, baseY - k, i % 2 ? '▐' : '▌', mix(stripe, col, 0.15), shade(col, top ? 1.05 : 0.8 + k * 0.05));
  });
}

class CasinoScreen {
  constructor({ profile, cfg, onExit, toast, speed = 1, game, title }) {
    Object.assign(this, { profile, cfg, onExit, toast, speed, game, title });
    this.bet = Math.min(25, Math.max(5, profile.bankroll));
    this.session = { start: profile.bankroll, rounds: 0, history: [profile.bankroll] };
    this.menu = null; this.message = null; this.live = true;
    this.tutorialId = this.tutorialId || game;
    // Real-time games (crash) keep running while a menu or tutorial is open, so pausing can't be used to cheat the clock.
    this.tick = setInterval(() => { if (this.update && (this.realtime || (!this.menu && !tutorial.active()))) this.update(); }, 60);
  }
  // '?' and "How to play" open the step-by-step tutorial for this game.
  get showHelp() { return false; }
  set showHelp(v) { if (v) tutorial.open(this.tutorialId); }
  get tableMax() { return limitFor(this.profile.bankroll + (this.profile.inPlay || 0) + (this.roundStake || 0)); }
  maxBet() { return Math.min(this.tableMax, this.profile.bankroll); }
  stepBet(d) {
    let i = BET_STEPS.findIndex(s => s >= this.bet);
    if (i < 0) i = BET_STEPS.length - 1;
    i = clamp(i + d, 0, BET_STEPS.length - 1);
    while (i > 0 && BET_STEPS[i] > Math.max(5, this.maxBet())) i--;
    this.bet = BET_STEPS[i];
    sound.play('chip', { gain: 0.5, minGap: 30 });
  }
  // Play out anything already in motion (spins, rolls, draws) by fast-forwarding the clock.
  finishNow() {
    if (!this.update) return;
    const real = Date.now; let t = real();
    try { Date.now = () => (t += 5000); for (let i = 0; i < 400; i++) this.update(); } finally { Date.now = real; }
  }
  // would this much more fit (bankroll and table max) without taking it?
  canTake(n) { return !!this.live && n <= this.profile.bankroll && (this.roundStake || 0) + n <= this.tableMax; }
  take(n) {
    if (!this.live || n > this.profile.bankroll) return false;
    // everything staked since the last settle counts toward the table max
    if ((this.roundStake || 0) + n > this.tableMax) { this.overMax = Date.now(); return false; }
    this.roundStake = (this.roundStake || 0) + n;
    this.profile.bankroll -= n; this.profile.inPlay += n; this.profile.save(); return true;
  }
  // Settle a round: staked chips leave inPlay, payout returns to the bankroll.
  settle(staked, paid) {
    this.roundStake = Math.max(0, (this.roundStake || 0) - staked);
    const p = this.profile, s = p.stats;
    p.inPlay = Math.max(0, p.inPlay - staked);
    p.bankroll += paid;
    const net = paid - staked;
    s[this.game + 'Rounds'] = (s[this.game + 'Rounds'] || 0) + 1;
    s[this.game + 'Net'] = (s[this.game + 'Net'] || 0) + net;
    s.netWon += net;
    if (net > (s.casinoBiggest || 0)) s.casinoBiggest = net;
    if (net >= 25000) p.unlock('casino_25k');
    if (net >= 250000) p.unlock('casino_250k');
    s.casinoRounds = (s.casinoRounds || 0) + 1;
    if (s.casinoRounds >= 500) p.unlock('casino_500');
    if (s.casinoRounds >= 5000) p.unlock('casino_5000');
    trackGame(p, this.game);
    p.casinoXp(this.game, staked, net);
    p.checkBankroll(); p.save();
    this.session.rounds++;
    this.session.history.push(p.bankroll);
    (this.session.results || (this.session.results = [])).push(net);
    if (net > (this.session.best || 0)) this.session.best = net;
    p.event(this.game + 'Round');
    if (net > 0) p.event('casinoWin');
    // win streaks and the win burst (a rising +$ and, for big multipliers, a full-screen banner)
    const mult = staked > 0 ? paid / staked : 0;
    this.streak = net > 0 ? (this.streak || 0) + 1 : net < 0 ? 0 : (this.streak || 0);
    if (this.streak > (s.bestCasinoStreak || 0)) s.bestCasinoStreak = this.streak;
    if (net > 0) this.burst = { net, mult, at: Date.now(), tier: winTier(mult) };
    if (net > 0 && [3, 5, 10, 20].includes(this.streak)) this.streakAt = Date.now();
    if (net > 0) sound.play(net >= staked * 25 ? 'jackpot' : net >= staked * 3 ? 'bigwin' : (this.winSound || 'win'));
    else if (net < 0) sound.play('lose', { gain: 0.5 });
    else sound.play('check');
    return net;
  }
  // True right after a round ends: the key that ended it (Enter on a mine, Space a moment too late to
  // cash out) must not also start the next round and take another bet.
  justFinished(ms = 700) { return !!this.finishedAt && Date.now() - this.finishedAt < ms; }
  flash(msg) {
    if (/^Not enough chips/.test(msg) && this.overMax && Date.now() - this.overMax < 50) msg = `Table max is $${fmt(this.tableMax)} per round`;
    this.message = { msg, at: Date.now() }; if (/^Not enough|^Autoplay stopped/.test(msg)) sound.play('error'); }
  leave() {
    // A round whose result is already decided (ball rolling, dice in the air) is settled first,
    // so walking away can't be used to take back a losing bet.
    if (this.finishNow) { try { this.finishNow(); } catch (e) { /* never block leaving */ } }
    clearInterval(this.tick);
    this.live = false; // stops stray autospin / auto-roll timers from betting after we've gone
    this.profile.bankroll += this.profile.inPlay; // chips still on the layout go back
    this.profile.inPlay = 0;
    this.profile.stats.sessions++;
    this.profile.save();
    this.onExit(this.profile.bankroll - this.session.start, this.session.rounds, this.session.history);
  }
  baseKey(K) {
    if (this.menu) {
      const items = this.menuItems();
      if (K === 'up') this.menu.sel = (this.menu.sel + items.length - 1) % items.length;
      else if (K === 'down') this.menu.sel = (this.menu.sel + 1) % items.length;
      else if (K === 'enter' || K === 'space') items[this.menu.sel].action();
      else if (K === 'escape' || K === 'q') this.menu = null;
      return true;
    }
    if (K === 'escape' || K === 'q') { this.menu = { sel: 0 }; sound.play('select'); return true; }
    return false;
  }
  menuItems() {
    return [
      { label: 'Resume', action: () => { this.menu = null; } },
      { label: () => `Sound: ${this.cfg.sound ? this.cfg.volume + '%' : 'Off'}`, action: () => { this.cfg.sound = !this.cfg.sound; sound.init(this.cfg); } },
      { label: 'How to play', action: () => { this.menu = null; this.showHelp = true; } },
      { label: 'Leave table', action: () => this.leave(), danger: true },
    ];
  }
  // ── drawing helpers ──
  drawFelt(cv, tH, { shape = 'moon' } = {}) {
    const W = cv.w, cx = W / 2;
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) {
      let d;
      if (shape === 'moon') { const dx = (x + 0.5 - cx) / (W / 2 - 1), dy = (y + 0.5) / (tH - 0.5); d = Math.sqrt(dx * dx + dy * dy); }
      else { const dx = (x + 0.5 - cx) / (W / 2 - 1), dy = (y + 0.5 - tH / 2) / (tH / 2); d = Math.pow(Math.pow(Math.abs(dx), 2.6) + Math.pow(Math.abs(dy), 2.6), 1 / 2.6); }
      let c;
      if (d <= 0.965) {
        const dx = (x + 0.5 - cx) / (W / 2), dy = (y + 0.5) / tH - 0.45;
        c = mix(T.feltCenter, T.feltEdge, Math.pow(Math.min(1, Math.sqrt(dx * dx * 0.7 + dy * dy)), 1.6));
        const n = (hash(x, y) - 0.5) * 4;
        c = c.map(v => clamp(v + n, 0, 255));
      } else if (d <= 1.04) c = shade(mix(T.railLight, T.railDark, Math.abs((d - 0.965) / 0.075 - 0.4) * 1.6), 0.95);
      else c = mix([6, 7, 14], [16, 18, 32], 1 - y / tH);
      cv.set(x, y, ' ', null, c);
    }
  }
  // Instant games play on their own themed stage, not a card-table felt.
  // style: 'grid' (neon arcade floor), 'suits' (faint card-suit wallpaper), 'burst' (lottery-kiosk sunburst)
  drawStage(cv, tH, style, [top, bottom], accent) {
    const W = cv.w, now = Date.now(), cx = W / 2, cy = tH / 2;
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) {
      let c = mix(top, bottom, y / Math.max(1, tH - 1)), ch = ' ', fg = null;
      if (style === 'grid') {
        // perspective grid that recedes toward the middle of the screen
        // neon arcade floor: a glowing horizon and a dot grid that twinkles below it
        const horizon = Math.round(tH * 0.7);
        if (y === horizon) { ch = '─'; fg = mix(accent, [255, 255, 255], 0.2 + 0.15 * Math.sin(now / 400 + x / 6)); }
        else if (y > horizon) {
          const d = (y - horizon) / (tH - horizon);
          c = mix(c, accent, 0.05 + d * 0.08);
          if ((x - Math.round(cx)) % 6 === 0 && (y - horizon) % 2 === 0) { ch = '·'; fg = mix(c, accent, 0.4 + 0.3 * Math.sin(now / 500 + x / 4 + y)); }
        } else if (y > horizon - 3) c = mix(c, accent, 0.06 * (3 - (horizon - y)));
      } else if (style === 'suits') {
        if (x % 8 === 4 && y % 4 === 2) { ch = '♠♥♦♣'[((x >> 3) + (y >> 2)) % 4]; fg = mix(c, accent, 0.22); }
      } else if (style === 'burst') {
        const a = Math.atan2((y - cy) * 2, x - cx) + now / 4000;
        if (Math.floor((a / (Math.PI * 2)) * 24 + 24) % 2 === 0) c = mix(c, accent, 0.12);
      } else if (style === 'stars') {
        // a slow field of twinkling stars
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        if (y > 1 && h % 37 === 0) { ch = h % 3 ? '·' : '✦'; fg = mix(c, accent, 0.35 + 0.35 * Math.sin(now / 700 + (h % 100))); }
      }
      const vig = Math.min(1, Math.hypot((x - cx) / (W * 0.7), (y - cy) / (tH * 0.9)));
      cv.set(x, y, ch, fg, shade(c, 1 - vig * 0.45));
    }
    this._stageInk = mix(accent, [255, 255, 255], 0.35);
  }
  ink() { return this._stageInk || mix(T.feltCenter, T.gold, 0.55); }
  ink2() { return mix(T.feltCenter, [255, 255, 255], 0.35); }
  drawPanel(cv, y0, ph) {
    const W = cv.w, p = this.profile;
    for (let j = 0; j < ph; j++) for (let x = 0; x < W; x++) cv.set(x, y0 + j, ' ', null, mix([20, 24, 42], [10, 12, 22], j / ph));
    for (let x = 0; x < W; x++) cv.set(x, y0, '▁', [60, 66, 100], null);
    const ax = Math.max(32, W - 46);
    let title = this.title.toUpperCase(), bank = `Bankroll $${fmt(p.bankroll)}`;
    if (4 + title.length + bank.length >= ax) bank = `$${fmt(p.bankroll)}`;
    if (4 + title.length + bank.length >= ax) title = title.slice(0, Math.max(6, ax - bank.length - 6)) + '…';
    cv.text(2, y0 + 1, title, T.gold, null, true);
    cv.text(4 + title.length, y0 + 1, bank, T.white, null, true);
    const sess = p.bankroll + p.inPlay - this.session.start;
    const st = `Session ${sess >= 0 ? '+' : '−'}${fmt(Math.abs(sess))}`;
    cv.text(2, y0 + 2, st, sess >= 0 ? T.green : T.red, null, true);
    // recent results at a glance: ▲ win, ▼ loss, · push, plus the best win this session
    const res = (this.session.results || []).slice(-12);
    if (res.length && 4 + st.length + 16 < ax) {
      let x = 4 + st.length;
      for (const n of res) cv.set(x++, y0 + 2, n > 0 ? '▲' : n < 0 ? '▼' : '·', n > 0 ? T.green : n < 0 ? [200, 70, 80] : T.gray, null, true);
      if (this.session.best > 0 && x + 14 < ax) cv.text(x + 2, y0 + 2, `best +${fmt(this.session.best)}`, T.gold);
    }
    const help = 'Esc menu' + (this.helpHint ? ' · ' + this.helpHint : '');
    cv.text(W - help.length - 1, y0 + ph - 1, help, T.dim);
  }
  drawOverlays(cv, tH) {
    this.drawBurst(cv, tH);
    if (this.message && Date.now() - this.message.at < 2600) cv.center(Math.max(0, tH - 1), ` ${this.message.msg} `, T.white, [120, 30, 40], true);
    if (this.showHelp) this.drawHelp(cv);
    if (this.menu) this.drawMenu(cv);
  }
  drawBurst(cv, tH) {
    const now = Date.now(), W = cv.w, b = this.burst;
    // streak badge, top right; it flares when you hit 3, 5, 10 or 20 in a row
    if (this.streak >= 2) {
      const hot = this.streak >= 5, flare = this.streakAt && now - this.streakAt < 1500 && Math.floor(now / 150) % 2;
      const s = ` ${hot ? '▲▲' : '▲'} ${this.streak} WINS IN A ROW `;
      cv.text(W - s.length - 1, 0, s, [10, 10, 10], flare ? T.white : hot ? [255, 120, 40] : T.gold, true);
    }
    if (!b) return;
    const age = now - b.at, anim = T.animations;
    // the win floats up over the table
    if (age < 1400) {
      const y = Math.max(2, Math.round(tH * 0.3 - (anim ? (age / 1400) * 4 : 0)));
      cv.center(y, ` +$${fmt(b.net)} `, mix(T.green, T.white, age < 200 ? 0.6 : 0), null, true);
    }
    if (!b.tier || this.ownBigWin || age > 2800) return;
    // confetti for big wins
    if (anim) {
      const n = b.tier === 'EPIC WIN' ? 90 : b.tier === 'MEGA WIN' ? 60 : 35, seed = b.at % 9973;
      const cols = [T.gold, [255, 90, 120], [90, 200, 255], [140, 255, 140], [255, 255, 255]];
      for (let i = 0; i < n; i++) {
        const x = Math.floor(hash(i, seed) * W), sp = 0.6 + hash(i, seed + 1);
        const y = Math.floor(hash(i, seed + 2) * tH * 0.5 + (age / 70) * sp) % Math.max(1, tH);
        cv.set(x, y, '✦*·+'[i % 4], cols[i % cols.length], null, true);
      }
    }
    // the banner
    const label = `★  ${b.tier}  ★`, amt = `+$${fmt(b.net)}   ·   ${b.mult >= 100 ? Math.round(b.mult) : +b.mult.toFixed(1)}× your bet`;
    const w = Math.min(W - 2, Math.max(label.length, amt.length) + 10), x = Math.round(W / 2 - w / 2), y = Math.max(1, Math.round(tH / 2) - 2);
    const pulse = anim ? 0.5 + 0.5 * Math.sin(age / 90) : 1, bg = [24, 14, 4], edge = mix(T.gold, T.white, pulse * 0.6);
    cv.box(x, y, w, 5, edge, bg);
    cv.center(y + 1, label, mix(T.gold, T.white, pulse * 0.4), bg, true, x + w / 2);
    cv.center(y + 3, amt, T.green, bg, true, x + w / 2);
  }
  drawHelp(cv) {
    const lines = this.helpLines ? this.helpLines() : [];
    const w = Math.min(cv.w - 4, Math.max(40, ...lines.map(l => l.length + 6))), h = lines.length + 4;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.max(0, Math.round(cv.h / 2 - h / 2));
    const bg = [16, 18, 32];
    cv.box(x, y, w, h, T.gold, bg);
    cv.center(y, ` ${this.title} · how to play `, T.gold, bg, true, x + w / 2);
    lines.forEach((l, i) => cv.text(x + 3, y + 2 + i, l.slice(0, w - 6), i === 0 ? T.white : [190, 195, 210], bg, i === 0));
    addHot(0, 0, cv.w * cv.h, null, () => { this.showHelp = false; });
  }
  drawMenu(cv) {
    for (let j = 0; j < cv.h; j++) for (let i = 0; i < cv.w; i++) cv.set(i, j, null, null, shade(cv.getBg(i, j), 0.55));
    // swallow clicks on the game underneath while the menu is open
    for (let j = 0; j < cv.h; j++) addHot(0, j, cv.w, null, () => {});
    const items = this.menuItems();
    const w = 36, h = items.length + 4;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.round(cv.h / 2 - h / 2);
    const bg = [16, 18, 32];
    cv.box(x, y, w, h, T.gold, bg);
    cv.center(y, ` ${this.title.toUpperCase()} `, T.gold, bg, true, x + w / 2);
    items.forEach((it, i) => {
      const on = i === this.menu.sel, b = on ? [40, 46, 84] : bg;
      cv.fill(x + 2, y + 2 + i, w - 4, 1, b);
      if (on) cv.text(x + 2, y + 2 + i, '▶', T.gold, b, true);
      const label = typeof it.label === 'function' ? it.label() : it.label;
      cv.text(x + 4, y + 2 + i, label, it.danger ? T.red : on ? T.white : T.gray, b, on);
      addHot(x + 2, y + 2 + i, w - 4, null, () => { this.menu.sel = i; it.action(); });
    });
  }
}

module.exports = { winTier, TOUR, trackGame, CasinoScreen, chipStack, BET_STEPS, TABLE_MAX, limitFor, button, fmt, payout };
