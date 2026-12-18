'use strict';
// Vault Cases: buy a case, a strip of prizes rolls past the marker and slows to a stop on what you won.
// Every prize is chips worth a multiple of the case price. Payback is about 88.5% on every case, so
// cases always cost chips over time. A Legendary pull also unlocks a hidden achievement and the
// Vault chip set (looks only).
const T = require('../ui/theme');
const { mix, addHot } = require('../ui/screen');
const { CasinoScreen, button, fmt, payout } = require('./base');
const sound = require('../sound');

// rarity tiers: chance (out of 1000) and what they pay, as a multiple of the case price
const TIERS = [
  { key: 'common', name: 'Common', odds: 600, mult: 0.25, color: [150, 156, 170] },
  { key: 'uncommon', name: 'Uncommon', odds: 250, mult: 0.7, color: [80, 150, 255] },
  { key: 'rare', name: 'Rare', odds: 100, mult: 1.8, color: [170, 100, 255] },
  { key: 'epic', name: 'Epic', odds: 40, mult: 4.5, color: [255, 90, 190] },
  { key: 'legendary', name: 'Legendary', odds: 10, mult: 20, color: [255, 200, 60] },
];
const CASES = [
  { key: 'bronze', name: 'Bronze Case', price: 10000, color: [205, 127, 50], items: ['Brass Token', 'Copper Dice', 'Lucky Penny', 'Tin Crown', 'Bronze Idol'] },
  { key: 'silver', name: 'Silver Case', price: 100000, color: [200, 205, 215], items: ['Silver Chip', 'Moon Coin', 'Glass Ace', 'Frost Ring', 'Silver Fox'] },
  { key: 'gold', name: 'Gold Case', price: 1000000, color: [242, 193, 78], items: ['Gold Bar', 'Sun Medal', 'Royal Seal', 'Golden Owl', 'Crown Jewel'] },
  { key: 'diamond', name: 'Diamond Case', price: 10000000, color: [120, 230, 255], items: ['Ice Shard', 'Star Prism', 'Comet Gem', 'Nova Heart', 'Infinity Stone'] },
];
const RTP = TIERS.reduce((a, t) => a + (t.odds / 1000) * t.mult, 0);
function rollTier(rand = Math.random) {
  let r = Math.floor(rand() * 1000);
  for (let i = 0; i < TIERS.length; i++) { r -= TIERS[i].odds; if (r < 0) return i; }
  return 0;
}
const CELL = 14, STRIP = 48, WIN_AT = 40;

class CaseScreen extends CasinoScreen {
  constructor(o) {
    super(Object.assign({ game: 'cases', title: 'Vault Cases' }, o));
    this.ci = Math.max(0, Math.min(CASES.length - 1, this.cfg.caseIdx | 0));
    this.state = 'pick'; this.history = [];
    this.helpHint = '←→ pick a case · Space open · ? help';
  }
  get box() { return CASES[this.ci]; }
  pick(d) { if (this.state === 'rolling') return; this.ci = Math.max(0, Math.min(CASES.length - 1, this.ci + d)); this.cfg.caseIdx = this.ci; sound.play('click', { gain: 0.5 }); }
  stepBet(d) { this.pick(d); }
  open() {
    if (this.state === 'rolling') return;
    const c = this.box;
    if (!this.take(c.price)) return this.flash(c.price > this.profile.bankroll ? 'Not enough chips' : `Table max is $${fmt(this.tableMax)}: try a smaller case`);
    const win = rollTier();
    // the strip: random fillers, weighted like the real odds so it looks honest, with the prize at WIN_AT
    this.strip = Array.from({ length: STRIP }, (_, i) => (i === WIN_AT ? win : rollTier()));
    this.offset = Math.random() * 0.8 - 0.4; // land a little off-centre in the cell, like a real reel
    this.win = win; this.openAt = Date.now(); this.lastTick = -1; this.state = 'rolling';
    this.dur = 5200 * Math.max(0.35, Math.min(1.5, this.speed));
    sound.play('whoosh', { gain: 0.6 });
  }
  pos(now) { // cell index under the marker, easing out to WIN_AT
    const t = Math.min(1, (now - this.openAt) / this.dur), e = 1 - Math.pow(1 - t, 4);
    return e * (WIN_AT + this.offset);
  }
  update() {
    if (this.state !== 'rolling') return;
    const now = Date.now(), p = this.pos(now), cell = Math.floor(p + 0.5);
    if (cell !== this.lastTick) { this.lastTick = cell; sound.play('tick', { gain: 0.35, minGap: 25 }); }
    if (now - this.openAt >= this.dur) this.finish();
  }
  finish() {
    if (this.state !== 'rolling') return;
    const c = this.box, t = TIERS[this.win];
    this.state = 'done'; this.finishedAt = Date.now();
    this.net = this.settle(c.price, payout(c.price, t.mult));
    this.history.unshift(this.win); this.history.length = Math.min(this.history.length, 16);
    const s = this.profile.stats; s.casesOpened = (s.casesOpened || 0) + 1;
    if (t.key === 'legendary') this.profile.unlock('h_case_gold');
    if (t.key === 'epic' || t.key === 'legendary') sound.play('jackpot');
  }
  finishNow() { if (this.state === 'rolling') this.finish(); }
  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    if (this.showHelp) { this.showHelp = false; return; }
    if (this.baseKey(K)) return;
    if (K === '?') { this.showHelp = true; return; }
    if (this.state === 'rolling') { if (K === 'space' || K === 'enter') this.finish(); return; }
    if (this.justFinished(400)) return;
    if (K === 'left' || K === 'up') this.pick(-1); else if (K === 'right' || K === 'down') this.pick(1);
    else if (K >= '1' && K <= '4') { this.ci = Number(K) - 1; this.cfg.caseIdx = this.ci; }
    else if (K === 'space' || K === 'enter') this.open();
  }
  drawCell(cv, x, y, tier, c, lit) {
    const t = TIERS[tier], bg = lit ? mix(t.color, [0, 0, 0], 0.55) : mix(t.color, [0, 0, 0], 0.82);
    const w = CELL - 1;
    cv.box(x, y, w, 5, lit ? T.white : t.color, bg);
    const name = c.items[tier];
    cv.text(x + Math.max(1, Math.floor((w - name.length) / 2)), y + 1, name.slice(0, w - 2), T.white, bg, lit);
    const val = `$${fmt(Math.floor(c.price * t.mult))}`;
    cv.text(x + Math.max(1, Math.floor((w - val.length) / 2)), y + 2, val.slice(0, w - 2), mix(t.color, T.white, 0.3), bg, true);
    for (let i = 1; i < w - 1; i++) cv.set(x + i, y + 3, '▁', t.color, bg);
  }
  draw(cv) {
    const W = cv.w, H = cv.h, ph = 6, tH = H - ph, now = Date.now(), c = this.box;
    this.drawStage(cv, tH, 'burst', [[22, 14, 30], [6, 4, 10]], c.color);
    cv.center(1, 'V A U L T   C A S E S', this.ink(), null, true);
    // the case picker
    const tabs = CASES.map((x, i) => ` ${i + 1} ${x.name} $${fmt(x.price)} `);
    let tx = Math.round(W / 2 - tabs.reduce((a, s) => a + s.length + 1, 0) / 2);
    tabs.forEach((s, i) => {
      const on = i === this.ci; cv.text(tx, 3, s, on ? [10, 10, 10] : CASES[i].color, on ? CASES[i].color : null, on);
      addHot(tx, 3, s.length, null, () => { if (this.state !== 'rolling') { this.ci = i; this.cfg.caseIdx = i; } }); tx += s.length + 1;
    });
    // the strip
    const sy = Math.max(6, Math.round(tH / 2) - 3), mid = Math.floor(W / 2);
    if (this.strip) {
      const p = this.state === 'rolling' ? this.pos(now) : WIN_AT + this.offset;
      const first = Math.floor(p - mid / CELL) - 1, last = Math.ceil(p + mid / CELL) + 1;
      for (let i = Math.max(0, first); i <= Math.min(STRIP - 1, last); i++) {
        const x = Math.round(mid + (i - p) * CELL - CELL / 2);
        if (x + CELL < 0 || x >= W) continue;
        const lit = this.state === 'done' && i === WIN_AT && Math.floor((now - this.finishedAt) / 250) % 2 === 0;
        this.drawCell(cv, x, sy, this.strip[i], c, lit || (this.state === 'done' && i === WIN_AT && now - this.finishedAt > 1500));
      }
    } else {
      // a closed case
      const bw = 30, bx = mid - bw / 2;
      cv.box(bx, sy - 1, bw, 7, c.color, mix(c.color, [0, 0, 0], 0.8));
      cv.center(sy + 1, c.name.toUpperCase(), c.color, null, true);
      cv.center(sy + 3, '[ Space to open ]', T.white, null, true);
    }
    // the marker
    cv.set(mid, sy - 1, '▼', T.white, null, true); cv.set(mid, sy + 5, '▲', T.white, null, true);
    if (this.state === 'done') {
      const t = TIERS[this.win];
      cv.center(sy + 7, ` ${t.name.toUpperCase()} · ${c.items[this.win]} `, [10, 10, 10], t.color, true);
      cv.center(sy + 8, this.net > 0 ? `+$${fmt(this.net)}` : `-$${fmt(-this.net)}`, this.net > 0 ? T.green : T.red, null, true);
    }
    // odds table
    const pct = t => `${(t.odds / 10).toFixed(t.odds % 10 ? 1 : 0)}%`;
    let odds = TIERS.map(t => `■ ${t.name} ${pct(t)} ${t.mult}×`);
    if (odds.join('   ').length > W - 2) odds = TIERS.map(t => `■ ${pct(t)} ${t.mult}×`);
    let ox = Math.max(0, Math.round(W / 2 - odds.join('   ').length / 2));
    odds.forEach((s, i) => { cv.text(ox, tH - 3, s, TIERS[i].color); ox += s.length + 3; });
    let hx = Math.round(W / 2 - this.history.length); this.history.forEach(h => { cv.set(hx, tH - 2, '■', TIERS[h].color); hx += 2; });
    this.drawPanel(cv, tH, ph);
    const ax = Math.max(32, W - 46);
    cv.text(ax, tH + 1, `${c.name.toUpperCase()}  $${fmt(c.price)}`, c.color, null, true);
    button(cv, ax, tH + 2, 'Space', this.state === 'rolling' ? 'Skip' : 'Open', T.gold);
    cv.text(ax, tH + 3, '←→ or 1-4 pick a case · payback 88.5%', T.gray);
    this.drawOverlays(cv, tH);
  }
}

module.exports = { CaseScreen, TIERS, CASES, RTP, rollTier };
