'use strict';
// Video slot screen (Dragon's Hoard, Neon Nights …) + the slot lobby.
const T = require('../ui/theme');
const { mix, shade, clamp, addHot } = require('../ui/screen');
const { SlotMachine } = require('./slotengine');
const { MACHINES } = require('./machines');
const { CasinoScreen, button, fmt } = require('./base');
const sound = require('../sound');

const BETS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000];
const JACKPOT_SEED = 25000;

function jackpot(profile) {
  if (!profile.stats.jackpot || profile.stats.jackpot < JACKPOT_SEED) profile.stats.jackpot = JACKPOT_SEED;
  return profile.stats.jackpot;
}

class VideoSlotScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'slot', title: o.machine.name }, o));
    this.m = o.machine; this.sm = new SlotMachine(this.m.def); this.ownBigWin = true; // has its own big-win show
    this.tutorialId = 'videoslot';
    this.lineBet = 1;
    while (this.lineBet * 20 * 20 > o.profile.bankroll && this.lineBet > 1) this.lineBet = BETS[BETS.indexOf(this.lineBet) - 1];
    if (o.profile.bankroll >= 2000) this.lineBet = 5;
    this.stops = this.sm.strips.map((s, i) => i * 7);
    this.state = 'idle';
    this.auto = 0; this.turbo = false;
    this.freeLeft = 0; this.freeWin = 0; this.freeMode = false;
    this.lastWin = 0;
    this.bounce = [0, 0, 0, 0, 0]; this.stopAt = [0, 0, 0, 0, 0]; this.res = null;
    this.helpHint = 'Space spin · ←→ bet · A auto · T turbo · ? pays';
  }
  get lines() { return this.sm.lines.length; }
  get total() { return this.lineBet * this.lines; }
  helpLines() {
    const d = this.m.def, a = this.m.art;
    const row = k => `${a[k].name.padEnd(8)} 3× ${String(d.pays[k][3]).padStart(4)}   4× ${String(d.pays[k][4]).padStart(5)}   5× ${String(d.pays[k][5]).padStart(6)}`;
    return [`${this.m.name} · ${this.m.tag}`, this.m.blurb, 'Line pays (× line bet), left to right on adjacent reels:',
      row('W'), row('C'), row('G'), row('O'), row('A'), row('T'),
      `BONUS anywhere: 3 = ${d.freeSpins[3]} free spins (+${d.scatterPays[3]}× bet), 4 = ${d.freeSpins[4]}, 5 = ${d.freeSpins[5]}`,
      `Progressive jackpot grows with every spin. Hit 5 WILDs on a line to win it!`,
      'Space spin · ←→ line bet · A autospin (25) · T turbo reels'];
  }
  spin() {
    if (this.state !== 'idle') return;
    const free = this.freeLeft > 0;
    if (!free) {
      if (!this.take(this.total)) { this.auto = 0; return this.flash('Not enough chips for that bet'); }
      this.profile.stats.jackpot = jackpot(this.profile) + Math.round(this.total * 0.01);
    } else this.freeLeft--;
    this.freeMode = free;
    const stops = this.sm.strips.map(st => Math.floor(Math.random() * st.length));
    this.res = this.sm.evaluate(stops, { free });
    // jackpot: 5 wilds on any line
    this.jackpotHit = this.res.wins.some(w => w.sym === this.m.def.wild && w.count === 5);
    const sp = this.turbo ? 0.45 : 1;
    const now = Date.now();
    this.spinStart = now;
    this.target = stops;
    this.stopAt = [0, 1, 2, 3, 4].map(r => now + (650 + r * 230) * sp * Math.max(0.6, this.speed));
    // anticipation: two BONUS symbols on the first reels slow the rest down
    let sc = 0;
    for (let r = 0; r < 5; r++) {
      if (sc >= 2) for (let k = r; k < 5; k++) this.stopAt[k] += 650 * sp;
      sc += this.sm.grid(stops)[r].filter(s => s === this.m.def.scatter).length;
    }
    this.bounce = [0, 0, 0, 0, 0];
    this.state = 'spinning';
    sound.play('spin', { gain: 0.65 });
  }
  update() {
    const now = Date.now();
    if (this.state === 'spinning') {
      let stopped = 0;
      for (let r = 0; r < 5; r++) {
        if (now >= this.stopAt[r]) {
          if (this.stops[r] !== this.target[r]) { this.stops[r] = this.target[r]; this.bounce[r] = now; sound.play('reelstop', { gain: 0.6, minGap: 20 }); }
          stopped++;
        } else this.stops[r] = (this.target[r] + Math.floor((this.stopAt[r] - now) / 55)) % this.sm.strips[r].length;
      }
      if (stopped === 5) this.finishSpin();
    } else if (this.state === 'present' && now > this.presentUntil) {
      this.state = 'idle';
      this.next();
    } else if (this.state === 'bigwin' && now > this.bigUntil) {
      this.state = 'present'; this.presentUntil = now + 1200;
    }
  }
  finishSpin() {
    const r = this.res, now = Date.now();
    let win = Math.round(r.total * this.lineBet);
    if (this.jackpotHit) { win += jackpot(this.profile); this.profile.stats.jackpot = JACKPOT_SEED; this.profile.unlock('h_jackpot'); }
    const staked = this.freeMode ? 0 : this.total;
    if (this.freeMode) this.freeWin += win;
    this.settle(staked, win); // free spins stake nothing; settling keeps the stats and session in step
    this.lastWin = win;
    this.profile.stats.slotBiggest = Math.max(this.profile.stats.slotBiggest || 0, win);
    if (r.scatter.spins) {
      this.freeLeft += r.scatter.spins;
      this.bonusBanner = { spins: r.scatter.spins, at: now };
      sound.play('bigwin');
      this.profile.unlock('h_freespins');
    }
    this.lineIdx = 0; this.presentAt = now;
    const x = win / this.total;
    if (win && x >= 15) { this.state = 'bigwin'; this.big = { amount: win, at: now, tier: x >= 100 ? 'EPIC WIN' : x >= 40 ? 'MEGA WIN' : 'BIG WIN' }; this.bigUntil = now + 3200; sound.play('bigwin'); }
    else { this.state = 'present'; this.presentUntil = now + (r.wins.length ? Math.min(2600, 700 * r.wins.length) : 250) * (this.turbo ? 0.5 : 1); }
  }
  // Leaving plays out the spin in motion and any free spins still owed, so they aren't forfeited.
  finishNow() {
    super.finishNow();
    for (let guard = 0; this.freeLeft > 0 && guard < 500; guard++) { this.state = 'idle'; this.spin(); super.finishNow(); }
  }
  next() {
    if (this.freeLeft > 0) return setTimeout(() => { if (this.live) this.spin(); }, 500);
    if (this.freeMode && this.freeLeft === 0 && this.freeWin) { this.flash(`Free spins paid $${fmt(this.freeWin)}!`); this.freeWin = 0; this.freeMode = false; }
    if (this.auto > 0) { this.auto--; setTimeout(() => { if (!this.menu) this.spin(); }, 250); }
  }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) { this.auto = 0; return; }
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'bigwin') { this.bigUntil = 0; return; }
    if (K === 't') { this.turbo = !this.turbo; this.flash(this.turbo ? 'Turbo reels on' : 'Turbo reels off'); return; }
    if (K === 'a') { this.auto = this.auto ? 0 : 25; if (this.auto && this.state === 'idle') this.spin(); return; }
    if (this.state !== 'idle' || this.freeLeft) return;
    if (K === 'left' || K === 'right') {
      let i = BETS.indexOf(this.lineBet); i = clamp(i + (K === 'left' ? -1 : 1), 0, BETS.length - 1);
      while (i > 0 && BETS[i] * (this.total / this.lineBet) > this.tableMax) i--;
      this.lineBet = BETS[i]; sound.play('chip', { gain: 0.5 });
    } else if (K === 'space' || K === 'enter' || K === 's') this.spin();
  }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const ph = 6, tH = H - ph;
    const [c1, c2] = this.m.colors.cab, acc = this.m.colors.accent;
    const SC = require('./slotscenes'), sc = SC.scene(this.m.id), t = now / 1000;
    // the machine's own world: busier during free spins and big wins
    const hype = this.state === 'bigwin' ? 1 : this.freeLeft > 0 || this.freeMode ? 0.6 : this.state === 'spinning' ? 0.25 : 0;
    if (!SC.drawScene(cv, this.m, W, tH, t, { free: this.freeLeft > 0 || this.freeMode, hype }))
      for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) cv.set(x, y, ' ', null, mix(c1, c2, Math.abs(x - W / 2) / (W / 2) * 0.5 + y / tH * 0.5));
    const big = W >= 96 && H >= 32;
    const cw = big ? 14 : 9, ch = big ? 5 : 3;
    const gw = cw * 5 + 6, gh = ch * 3;
    const gx = Math.round(W / 2 - gw / 2), gy = Math.max(3, Math.round((tH - gh) / 2) + (big ? 1 : 0));
    // header: title + progressive jackpot
    const title = this.m.name.toUpperCase().split('').join(' ');
    cv.center(gy - 3, ` ${title} `, mix(acc, [255, 255, 255], 0.4 + 0.3 * Math.sin(now / 300)), sc ? [12, 8, 16] : null, true);
    if (sc && gy >= 5) cv.center(gy - 4, `· ${sc.name} ·`, shade(acc, 0.9), null);
    const jp = `JACKPOT $${fmt(jackpot(this.profile))}`;
    cv.center(gy - 2, ` ${jp} `, [10, 10, 10], mix(T.gold, [255, 255, 255], 0.2 + 0.2 * Math.sin(now / 170)), true);
    // frame with chasing lights
    if (sc) {
      // the machine's own frame, on a dark cabinet edge so the reels pop off the scene
      const tf = T.still ? 0 : t, edge = [10, 8, 14];
      cv.fill(gx - 2, gy - 1, gw + 4, gh + 2, null);
      for (let i = -2; i <= gw + 1; i++) { const [a, ca] = sc.frame(i + 2, tf), [b, cb] = sc.frame(i + 5, tf); cv.set(gx + i, gy - 1, a, ca, edge); cv.set(gx + i, gy + gh, b, cb, edge); }
      for (let j = 0; j < gh; j++) { const [a, ca] = sc.frame(j, tf); for (const xx of [gx - 2, gx + gw + 1]) cv.set(xx, gy + j, a, ca, edge); cv.set(gx - 1, gy + j, ' ', null, edge); cv.set(gx + gw, gy + j, ' ', null, edge); }
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) cv.set(gx + i, gy + j, ' ', null, edge);
    } else {
      for (let i = -1; i <= gw; i++) {
        const on = !T.still && (Math.floor(now / 110) + i) % 5 === 0;
        const col = on ? mix(acc, [255, 255, 255], 0.6) : shade(acc, 0.45);
        cv.set(gx + i, gy - 1, '●', col, null); cv.set(gx + i, gy + gh, '●', col, null);
      }
      for (let j = 0; j < gh; j++) { const on = !T.still && (Math.floor(now / 110) + j) % 5 === 0; cv.set(gx - 1, gy + j, '●', on ? acc : shade(acc, 0.45), null); cv.set(gx + gw, gy + j, '●', on ? acc : shade(acc, 0.45), null); }
    }
    // reels
    const grid = this.sm.grid(this.stops);
    const r = this.res && this.state !== 'spinning' ? this.res : null;
    const winCells = new Set();
    let curLine = null;
    if (r && r.wins.length && (this.state === 'present' || this.state === 'bigwin')) {
      const idx = Math.floor((now - this.presentAt) / 700) % r.wins.length;
      curLine = r.wins[idx];
      const ln = this.sm.lines[curLine.line];
      for (let k = 0; k < curLine.count; k++) winCells.add(k + ',' + ln[k]);
    }
    const expanded = r ? new Set(r.expanded) : new Set();
    for (let c = 0; c < 5; c++) {
      const spinning = this.state === 'spinning' && now < this.stopAt[c];
      const bnc = this.bounce[c] && now - this.bounce[c] < 110 ? 1 : 0;
      const anticip = this.state === 'spinning' && spinning && this.stopAt[c] - this.spinStart > (650 + c * 230 + 600) * (this.turbo ? 0.45 : 1);
      for (let row = 0; row < 3; row++) {
        const symKey = r && expanded.has(c) ? this.m.def.wild : grid[c][row];
        const s = this.m.art[symKey];
        const x = gx + 1 + c * (cw + 1), y = gy + row * ch + (row === 2 ? 0 : bnc);
        const hot = winCells.has(c + ',' + row);
        let bg = spinning ? shade(s.bg, 0.5) : s.bg;
        if (hot) bg = mix(bg, [255, 255, 255], 0.25 + 0.15 * Math.sin(now / 90));
        if (anticip) bg = mix(bg, T.gold, 0.25 + 0.2 * Math.sin(now / 80));
        if (r && winCells.size && !hot && this.state !== 'spinning') bg = shade(bg, 0.55);
        cv.fill(x, y, cw, ch, bg);
        const fg = spinning ? shade(s.fg, 0.6) : s.fg;
        const art = ch >= 5 ? ['', ...s.art, ''] : s.art;
        art.forEach((line, i) => { if (line && i < ch) cv.text(x + Math.floor((cw - line.length) / 2), y + i, line.slice(0, cw), fg, bg, i === Math.floor(art.length / 2)); });
        if (spinning) for (let j = 0; j < ch; j++) cv.set(x + cw - 1, y + j, '░', shade(bg, 1.4), bg);
        if (hot) { cv.set(x, y, '▛', T.gold, bg); cv.set(x + cw - 1, y, '▜', T.gold, bg); cv.set(x, y + ch - 1, '▙', T.gold, bg); cv.set(x + cw - 1, y + ch - 1, '▟', T.gold, bg); }
      }
    }
    for (let j = 0; j < gh; j++) addHot(gx, gy + j, gw, 'space');
    // line readout / bonus banner
    const infoY = gy + gh + 1;
    if (curLine && this.state === 'present') cv.center(infoY, ` Line ${curLine.line + 1}: ${curLine.count}× ${this.m.art[curLine.sym].name} pays $${fmt(Math.round(curLine.pays * this.lineBet * (r.mult || 1)))} `, [10, 10, 10], T.gold, true);
    else if (r && this.state === 'present' && this.lastWin === 0 && !r.scatter.spins) cv.center(infoY, 'no win · spin again!', shade(acc, 0.8));
    if (this.bonusBanner && now - this.bonusBanner.at < 2500) {
      const bw = 34, bx = Math.round(W / 2 - bw / 2), by = gy + Math.floor(gh / 2) - 1;
      cv.box(bx, by, bw, 3, T.gold, [60, 20, 90], 'double');
      cv.center(by + 1, `★ ${this.bonusBanner.spins} FREE SPINS! ★`, [255, 240, 150], [60, 20, 90], true, W / 2);
    }
    // big win overlay with count-up and coin rain
    if (this.state === 'bigwin' && this.big) {
      const t = Math.min(1, (now - this.big.at) / 2200);
      const rn = sc ? sc.rain : { ch: ['●', '◆'], col: [T.gold, [255, 240, 170]], vy: 1 };
      if (T.animations) for (let k = 0; k < 70; k++) {
        const cx = (k * 37.3 + Math.sin(k) * 9) % W;
        let cy = ((now - this.big.at) / 1000 * (8 + (k % 7) * 2) + k * 3.1) % tH;
        if (rn.vy < 0) cy = tH - 1 - cy;
        cv.set(cx + Math.sin(now / 300 + k) * 1.5, cy, rn.ch[k % rn.ch.length], rn.col[k % rn.col.length], null, true);
      }
      const bw = 36, bx = Math.round(W / 2 - bw / 2), by = Math.round(tH / 2) - 3;
      const pulse = T.still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 100);
      cv.box(bx, by, bw, 6, mix(T.gold, [255, 255, 255], pulse), [50, 30, 0], 'double');
      cv.center(by + 1, this.big.tier.split('').join(' '), mix(T.gold, [255, 255, 255], pulse), [50, 30, 0], true, W / 2);
      cv.center(by + 3, `$${fmt(Math.round(this.big.amount * (1 - Math.pow(1 - t, 3))))}`, T.white, [50, 30, 0], true, W / 2);
      cv.center(by + 4, 'any key to skip', [150, 130, 90], [50, 30, 0], false, W / 2);
    }
    // panel
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    if (this.freeLeft > 0 || (this.freeMode && this.state !== 'idle')) {
      cv.text(ax, tH + 1, `FREE SPINS: ${this.freeLeft} left · ×${this.m.def.freeMult}`, T.magenta, null, true);
      cv.text(ax, tH + 2, `bonus won so far $${fmt(this.freeWin)}`, T.gold, null, true);
    } else {
      cv.text(ax, tH + 1, `BET $${fmt(this.lineBet)} × ${this.lines} = $${fmt(this.total)}`, T.gold, null, true);
      let x = ax;
      x += button(cv, x, tH + 2, 'Space', this.state === 'spinning' ? 'Spinning…' : 'Spin', T.gold, this.state === 'idle');
      x += button(cv, x, tH + 2, 'A', this.auto ? `Auto ${this.auto}` : 'Auto', this.auto ? T.red : T.cyan);
      button(cv, x, tH + 2, 'T', this.turbo ? 'Turbo ✓' : 'Turbo', this.turbo ? T.orange : T.dim);
      cv.text(ax, tH + 3, '←→ bet · ? paytable', T.gray);
    }
    cv.text(2, tH + 3, this.lastWin ? `Last win $${fmt(this.lastWin)}` : 'Good luck!', this.lastWin ? T.gold : T.gray, null, true);
    cv.text(2, tH + 4, 'payback ≈ 97%', T.dim);
    this.drawOverlays(cv, tH);
  }
}

// ── Slot lobby: pick a machine ──
class SlotLobby {
  constructor({ profile, onPick, onBack }) { Object.assign(this, { profile, onPick, onBack }); this.sel = 0; this.cols = 4; }
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now(), n = MACHINES.length;
    // dark slot hall with a slow neon shimmer
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const g = Math.sin(now / 1600 + x / 11) * Math.cos(now / 2100 + y / 6);
      cv.set(x, y, (x * 7 + y * 13) % 53 === 0 ? '·' : ' ', [90, 50, 110], mix([30, 6, 30], [6, 2, 10], y / H).map(v => clamp(v + g * 6, 0, 255)));
    }
    cv.center(0, '✦  S L O T S  ✦', mix(T.gold, [255, 255, 255], 0.3 + 0.3 * Math.sin(now / 260)), null, true);
    cv.center(1, ` ★ PROGRESSIVE JACKPOT $${fmt(jackpot(this.profile))} ★ `, [10, 10, 10], mix(T.gold, [255, 255, 255], 0.2 + 0.2 * Math.sin(now / 170)), true);
    const cols = W >= 110 ? 4 : W >= 80 ? 3 : 2, gap = 2, rows = Math.ceil(n / cols);
    const tw = Math.min(34, Math.floor((W - 4 - (cols - 1) * gap) / cols));
    const th = Math.max(4, Math.min(9, Math.floor((H - 6) / rows) - 1));
    const x0 = Math.round(W / 2 - (cols * tw + (cols - 1) * gap) / 2), y0 = 3;
    // keep the selected machine on screen when the grid is taller than the terminal
    const fit = Math.max(1, Math.floor((H - 5) / (th + 1)));
    const top = Math.max(0, Math.min(rows - fit, Math.floor(this.sel / cols) - fit + 1));
    MACHINES.forEach((m, i) => {
      const c = i % cols, r = Math.floor(i / cols) - top, x = x0 + c * (tw + gap), y = y0 + r * (th + 1);
      if (r < 0 || y + th > H - 2) return;
      const on = i === this.sel, [c1, c2] = m.colors.cab, acc = m.colors.accent;
      for (let j = 0; j < th; j++) cv.fill(x, y + j, tw, 1, mix(c1, c2, j / th));
      // marquee strip; bulbs chase on the selected machine
      const mq = mix(c1, acc, on ? 0.7 : 0.4);
      for (let xx = 0; xx < tw; xx++) cv.set(x + xx, y, on && (xx + Math.floor(now / 120)) % 3 === 0 ? '•' : ' ', [255, 240, 180], mq);
      cv.center(y, ` ${m.name} `, [255, 255, 255], mq, true, x + tw / 2);
      // mini reels
      const syms = m.art ? ['W', 'C', 'G'].map(k => m.art[k]) : [{ name: '7', fg: [255, 255, 255], bg: [210, 30, 50] }, { name: 'BAR', fg: [255, 255, 255], bg: [40, 40, 50] }, { name: '★', fg: [255, 240, 120], bg: [90, 40, 160] }];
      const cellw = Math.floor((tw - 4) / 3);
      syms.forEach((sy, k) => {
        const cx = x + 2 + k * cellw, blur = on && Math.floor(now / 90 + k * 3) % 5 === 0;
        const lbl = blur ? '···' : sy.name;
        cv.fill(cx, y + 2, cellw - 1, 1, sy.bg);
        cv.text(cx + Math.max(0, Math.floor((cellw - 1 - lbl.length) / 2)), y + 2, lbl.slice(0, cellw - 1), sy.fg, sy.bg, true);
      });
      if (th >= 5) cv.text(x + 2, y + 3, m.tag.slice(0, tw - 4), mix(acc, [255, 255, 255], 0.35), null);
      if (th >= 7) {
        const words = m.blurb.split(' '); let line = '', ly = y + 4;
        for (const wd of words) { if ((line + ' ' + wd).trim().length > tw - 4) { if (ly < y + th - 1) cv.text(x + 2, ly++, line.trim(), [190, 190, 205]); line = ''; } line += ' ' + wd; }
        if (ly < y + th - 1) cv.text(x + 2, ly, line.trim(), [190, 190, 205]);
      }
      if (on) {
        const fc = mix(acc, [255, 255, 255], 0.3 + 0.25 * Math.sin(now / 160));
        for (let j = 1; j < th; j++) { cv.set(x, y + j, '│', fc, null); cv.set(x + tw - 1, y + j, '│', fc, null); }
        cv.text(x + tw - 9, y + th - 1, ' PLAY ▶ ', [20, 10, 10], acc, true);
      }
      for (let j = 0; j < th; j++) addHot(x, y + j, tw, null, () => { this.sel = i; this.key('enter'); });
    });
    const m = MACHINES[this.sel];
    const scn = m && require('./slotscenes').scene(m.id);
    if (m && H >= 20) cv.center(H - 2, `${m.name} · ${m.tag}${scn ? ' · ' + scn.name : ''}`, mix(m.colors.accent, [255, 255, 255], 0.4), null, true);
    cv.center(H - 1, `${n} machines · arrows choose · Enter play · Esc back`, T.dim);
    this.cols = cols;
  }
  key(k) {
    const n = MACHINES.length, c = this.cols || 4;
    if (k === 'left') this.sel = (this.sel + n - 1) % n;
    else if (k === 'right' || k === 'tab') this.sel = (this.sel + 1) % n;
    else if (k === 'up') { if (this.sel - c >= 0) this.sel -= c; }
    else if (k === 'down') { if (this.sel + c < n) this.sel += c; }
    else if (k === 'enter' || k === 'space') this.onPick(MACHINES[this.sel]);
    else if (k === 'escape' || k === 'q') this.onBack();
  }
}

module.exports = { VideoSlotScreen, SlotLobby, jackpot };
